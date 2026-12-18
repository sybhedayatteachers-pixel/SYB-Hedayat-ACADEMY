// Self-test for the fee-plan check / discounted-student watch (no credentials).
// Run: node scripts/fee-plan-selftest.mjs
import assert from 'node:assert/strict';
import { getFeePlanCheck, planDaysFromRecord } from '../src/lib/constants.js';
import { getPagePendingIssues } from '../src/lib/syncEngine.js';
import { aiDataSnapshot } from '../src/lib/aiEngine.js';

const baseData = () => ({
  intake: [],
  students: [],
  demos: [],
  leads: [],
  teachers: [],
  sessions: [],
  slots: [],
  zoom: [],
  tasks: [],
  events: [],
  users: [],
  courses: [],
  studentLinks: [],
});

// --- plan days come from the plan text first, then the saved class days ---
assert.equal(planDaysFromRecord({ plan: '3 days a week' }), 3);
assert.equal(planDaysFromRecord({ days: 'Monday, Wednesday' }), 2);
assert.equal(planDaysFromRecord({ plan: '4 days a week', days: 'Monday' }), 4);
assert.equal(planDaysFromRecord({ days: '3' }), 3);
assert.equal(planDaysFromRecord({}), null);

// --- exact fee matches the standard plan ---
let check = getFeePlanCheck({ plan: '2 days a week', fee: '3000' });
assert.equal(check.status, 'exact');
assert.equal(check.standardFee, 3000);
assert.equal(check.gap, 0);

// --- small discount: 4-day plan (5,000) paying 4,000 = 20% off ---
check = getFeePlanCheck({ plan: '4 days a week', fee: '4000' });
assert.equal(check.status, 'discount');
assert.equal(check.gap, 1000);
assert.equal(check.gapPct, 20);

// --- big discount: 5-day plan (6,000) paying 3,000 = 50% off ---
check = getFeePlanCheck({ plan: '5 days a week', fee: '3000' });
assert.equal(check.status, 'heavy-discount');
assert.equal(check.gap, 3000);
assert.equal(check.gapPct, 50);

// --- paying above the plan fee ---
check = getFeePlanCheck({ plan: '2 days a week', fee: '5000' });
assert.equal(check.status, 'above');
assert.equal(check.gap, -2000);

// --- fees low but days high: 2-day plan, 5 class days, 3,000 fee ---
check = getFeePlanCheck({
  plan: '2 days a week',
  days: 'Monday, Tuesday, Wednesday, Thursday, Friday',
  fee: '3000',
});
assert.equal(check.compareDays, 5);
assert.equal(check.standardFee, 6000);
assert.equal(check.daysMismatch, 3);
assert.equal(check.status, 'heavy-discount');

// --- foreign currency: never compared without a saved rate ---
check = getFeePlanCheck({ plan: '3 days a week', fee: '30', currency: 'GBP' });
assert.equal(check.status, 'foreign');
assert.equal(check.gap, null);
check = getFeePlanCheck({ plan: '3 days a week', fee: '30', currency: 'GBP', fxRateToPKR: '340' });
assert.equal(check.feePkr, 10200);
assert.equal(check.status, 'above');

// --- no fee means no check ---
assert.equal(getFeePlanCheck({ plan: '3 days a week' }), null);

// --- Students page banner surfaces the discounted student ---
const data = baseData();
data.students = [
  {
    id: 'P1',
    name: 'Ayesha Khan',
    plan: '5 days a week',
    fee: '3000',
    payment: 'Paid',
    status: 'Enrolled',
    days: 'Monday, Tuesday',
  },
];
const issues = getPagePendingIssues(data, 'Students', '2026-12-18');
assert.ok(issues.some((issue) => issue.id === 'stu-fee-plan-gap'), 'fee plan banner issue');

// --- SYB Agent snapshot carries the watch list ---
const snapshot = aiDataSnapshot(data, {});
assert.equal(snapshot.feePlanWatch.discountedCount, 1);
assert.equal(snapshot.feePlanWatch.totalMonthlyGapPkr, 3000);
assert.equal(snapshot.students[0].feePlanCheck.status, 'heavy-discount');

console.log('ok - fee plan check, page banner and AI snapshot');
