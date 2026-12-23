// Self-test for the fee-plan check / discounted-student watch (no credentials).
// Run: node scripts/fee-plan-selftest.mjs
import assert from 'node:assert/strict';
import {
  FOREIGN_FEE_PLANS,
  getFeePlanCheck,
  getFeePlansForCurrency,
  getPlanDaysInfo,
  planDaysFromRecord,
} from '../src/lib/constants.js';
import { leadPaymentText } from '../src/lib/leadMessages.js';
import { getPagePendingIssues, getPlanDaysMismatches } from '../src/lib/syncEngine.js';
import { aiDataSnapshot, describeAiAction, executeAiAction } from '../src/lib/aiEngine.js';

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

// --- foreign currency without saved tiers: compared only with a saved rate ---
check = getFeePlanCheck({ plan: '3 days a week', fee: '30', currency: 'USD' });
assert.equal(check.status, 'foreign');
assert.equal(check.gap, null);
check = getFeePlanCheck({ plan: '3 days a week', fee: '30', currency: 'USD', fxRateToPKR: '278' });
assert.equal(check.feePkr, 8340);
assert.equal(check.status, 'above');

// --- foreign tiers (UK pounds): compared in their own currency ---
assert.deepEqual(FOREIGN_FEE_PLANS.GBP.map((p) => p.daysPerWeek), [2, 3, 4, 5, 6]);
assert.equal(FOREIGN_FEE_PLANS.GBP[0].formatted, '£20/month');
assert.equal(getFeePlansForCurrency('GBP').length, 5);
assert.equal(getFeePlansForCurrency('PKR').length, 4);

check = getFeePlanCheck({ plan: '2 days a week', fee: '20', currency: 'GBP' });
assert.equal(check.status, 'exact');
assert.equal(check.standardFee, 20);
assert.equal(check.standardFeeFormatted, '£20');
assert.equal(check.foreignPlan, true);

// The screenshot case: £20.12 paid on the 2-day UK plan = £0.12 above.
check = getFeePlanCheck({ plan: '2 days a week', fee: '20.12', currency: 'GBP' });
assert.equal(check.status, 'above');
assert.equal(check.gapFormatted, '£0.12');
assert.equal(check.label, '£0.12 above plan');

check = getFeePlanCheck({ plan: '3 days a week', fee: '15', currency: 'GBP' });
assert.equal(check.status, 'heavy-discount');
assert.equal(check.gap, 15);
assert.equal(check.gapPct, 50);

check = getFeePlanCheck({ plan: '6 days a week', fee: '60', currency: 'GBP' });
assert.equal(check.status, 'exact');

// More class days than the plan: compare against the bigger UK tier.
check = getFeePlanCheck({
  plan: '2 days a week',
  days: 'Monday, Tuesday, Wednesday, Thursday, Friday',
  fee: '20',
  currency: 'GBP',
});
assert.equal(check.compareDays, 5);
assert.equal(check.standardFee, 50);
assert.equal(check.status, 'heavy-discount');

// --- lead payment text follows the country ---
const ukPayment = leadPaymentText('en', { country: 'United Kingdom' });
assert.ok(ukPayment.includes('£20/month'), 'UK lead gets £ plans');
assert.ok(ukPayment.includes('£60/month'), 'UK lead gets the 6-day £ plan');
assert.ok(!ukPayment.includes('3,000 PKR'), 'UK lead never gets PKR tiers');
assert.ok(leadPaymentText('en', { country: 'UK' }).includes('£20/month'), 'UK alias works');
assert.ok(leadPaymentText('en', { country: 'Pakistan' }).includes('3,000 PKR/month'));
assert.ok(leadPaymentText('en').includes('3,000 PKR/month'), 'no country = PKR plans');
assert.ok(leadPaymentText('roman', { country: 'United Kingdom' }).includes('£20 / mah'));

// --- no fee means no check ---
assert.equal(getFeePlanCheck({ plan: '3 days a week' }), null);

// --- a 1-hour class day counts as 2 plan days (30/30 min on one Tuesday) ---
let planInfo = getPlanDaysInfo({ plan: '2 days a week', days: 'Tuesday' });
assert.equal(planInfo.scheduledDays, 1);
assert.equal(planInfo.scheduledUnits, 1);
assert.equal(planInfo.missingDays, 1);

planInfo = getPlanDaysInfo({ plan: '2 day a week ( 1 day 1 hour class)', days: 'Tuesday' });
assert.equal(planInfo.unitsPerDay, 2);
assert.equal(planInfo.scheduledUnits, 2);
assert.equal(planInfo.missingDays, 0, 'a 1-hour day satisfies the 2-day plan');

// Two 30/30 slots on the same day are 2 classes even without hour text.
planInfo = getPlanDaysInfo(
  { plan: '2 days a week', days: 'Tuesday' },
  { slots: [{ weekday: 'Tuesday', duration: 30 }, { weekday: 'Tuesday', duration: 30 }] }
);
assert.equal(planInfo.scheduledUnits, 2);
assert.equal(planInfo.missingDays, 0);

// A genuinely missing day is still reported.
planInfo = getPlanDaysInfo(
  { plan: '4 days a week', days: 'Tuesday' },
  { slots: [{ weekday: 'Tuesday', duration: 30 }, { weekday: 'Tuesday', duration: 30 }] }
);
assert.equal(planInfo.scheduledUnits, 2);
assert.equal(planInfo.missingDays, 2);

// Moving the class day keeps the student's usual 1-hour load.
planInfo = getPlanDaysInfo(
  { plan: '2 days a week', days: 'Wednesday' },
  { slots: [{ weekday: 'Tuesday', duration: 30 }, { weekday: 'Tuesday', duration: 30 }] }
);
assert.equal(planInfo.scheduledUnits, 2);

// The fee check uses the same units: no day mismatch for the 1-hour 2-day plan.
check = getFeePlanCheck({ plan: '2 day a week ( 1 day 1 hour class)', days: 'Tuesday', fee: '3000' });
assert.equal(check.daysMismatch, 0);
assert.equal(check.compareDays, 2);
assert.equal(check.status, 'exact');

// More real classes than the plan is still flagged.
check = getFeePlanCheck({ plan: '2 days a week', days: 'Monday, Tuesday, Wednesday', fee: '3000' });
assert.equal(check.daysMismatch, 1);
assert.equal(check.compareDays, 3);

// The Issues list uses the student's slots and stops flagging 30/30 days.
const mismatchData = {
  ...baseData(),
  students: [{ id: 'P1', name: 'Ayesha Khan', status: 'Enrolled', plan: '2 days a week', days: 'Tuesday' }],
  slots: [
    { id: 'W1', studentId: 'P1', studentName: 'Ayesha Khan', weekday: 'Tuesday', time: '18:00', status: 'Active', duration: 30 },
    { id: 'W2', studentId: 'P1', studentName: 'Ayesha Khan', weekday: 'Tuesday', time: '18:30', status: 'Active', duration: 30 },
  ],
};
assert.equal(getPlanDaysMismatches(mismatchData).length, 0);
mismatchData.slots.pop();
assert.equal(getPlanDaysMismatches(mismatchData).length, 1);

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

// --- foreign students in the snapshot: £ compared in £, never added to PKR ---
const foreignData = baseData();
foreignData.students = [
  {
    id: 'P2',
    name: 'Zaid Ali',
    plan: '2 days a week',
    days: 'Monday, Tuesday',
    fee: '20.12',
    currency: 'GBP',
    payment: 'Paid',
    status: 'Enrolled',
  },
];
const foreignSnapshot = aiDataSnapshot(foreignData, {});
assert.equal(foreignSnapshot.feePlanWatch.students[0].currency, 'GBP');
assert.equal(foreignSnapshot.feePlanWatch.students[0].gapFormatted, '£0.12');
assert.equal(foreignSnapshot.feePlanWatch.foreignPlans[0].currency, 'GBP');
assert.equal(foreignSnapshot.feePlanWatch.totalMonthlyGapPkr, 0, '£ gaps are never added to PKR');
assert.equal(foreignSnapshot.feePlanWatch.gapTotalsByCurrency.PKR, undefined);
assert.ok(
  getPagePendingIssues(foreignData, 'Students', '2026-12-18').some((issue) => issue.id === 'stu-fee-plan-gap'),
  'foreign fee plan banner issue'
);

// --- SYB Agent prepare_lead_message follows the lead's country ---
const leadData = baseData();
leadData.leads = [{ id: 'L1', name: 'Hamza Khan', country: 'United Kingdom' }];
const leadExec = executeAiAction(
  {
    action: 'prepare_lead_message',
    leadId: 'L1',
    includeGreeting: false,
    includeCourses: false,
    includeDemoDetails: false,
    includePayment: true,
  },
  leadData
);
assert.equal(leadExec.ok, true, leadExec.summary);
assert.ok(leadExec.sideEffect.payload.text.includes('£20/month'));
assert.equal(leadExec.sideEffect.payload.currency, 'GBP');
const leadDesc = describeAiAction({ action: 'prepare_lead_message', leadId: 'L1' }, leadData).join(' ');
assert.match(leadDesc, /GBP/);

console.log('ok - fee plan check, foreign tiers, lead messages, page banner and AI snapshot');
