// Self-test for multi-currency fees/payments (no credentials needed).
// Run: node scripts/currency-selftest.mjs
import assert from 'node:assert/strict';
import {
  buildPaymentShareText,
  fmtMoney,
  fmtMoneyWithPkr,
  getRecordCurrency,
  parseMoneyAmount,
} from '../src/lib/constants.js';
import {
  confirmPaymentAndEnroll,
  getStudentMissingEnrollmentFields,
  moveToFollowUp,
  normalizePaymentFields,
  upsertRecord,
} from '../src/lib/syncEngine.js';
import {
  aiDataSnapshot,
  buildSystemPrompt,
  describeAiAction,
  executeAiAction,
} from '../src/lib/aiEngine.js';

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

function testParsingAndFormatting() {
  assert.deepEqual(parseMoneyAmount('£30'), { amount: '30', currency: 'GBP', numeric: 30 });
  assert.deepEqual(parseMoneyAmount('30 pounds'), { amount: '30', currency: 'GBP', numeric: 30 });
  assert.deepEqual(parseMoneyAmount('PKR 3,000'), { amount: '3000', currency: 'PKR', numeric: 3000 });
  assert.deepEqual(parseMoneyAmount('40 dollars'), { amount: '40', currency: 'USD', numeric: 40 });
  assert.deepEqual(parseMoneyAmount('5000'), { amount: '5000', currency: null, numeric: 5000 });

  assert.equal(fmtMoney(30, { currency: 'GBP' }), '£30');
  assert.equal(fmtMoney('3000', null), 'PKR 3,000');
  assert.equal(fmtMoneyWithPkr('30', { currency: 'GBP', fxRateToPKR: '340' }), '£30 (≈ PKR 10,200)');
  assert.equal(fmtMoneyWithPkr('30', { currency: 'GBP' }), '£30'); // no rate invented
  assert.equal(getRecordCurrency({ fee: '£30' }), 'GBP');
  assert.equal(getRecordCurrency({}), 'PKR');

  const share = buildPaymentShareText({ studentName: 'Raful Khan', plan: '4 days a week', fee: '30', currency: 'GBP' });
  assert.ok(share.includes('£30/month'), share);
  assert.ok(!share.includes('PKR 30'), share);
  console.log('ok - currency parsing and formatting');
}

function testNormalize() {
  const out = normalizePaymentFields({ fee: '£30', paymentAmount: '30 pounds', fxRateToPKR: '340' });
  assert.equal(out.fee, '30');
  assert.equal(out.paymentAmount, '30');
  assert.equal(out.currency, 'GBP');
  assert.equal(out.fxRateToPKR, '340');

  const pkr = normalizePaymentFields({ fee: 'PKR 3,000', paymentAmount: '3000', fxRateToPKR: '340' });
  assert.equal(pkr.fee, '3000');
  assert.equal(pkr.currency, 'PKR');
  assert.equal(pkr.fxRateToPKR, undefined); // rate dropped for PKR records
  console.log('ok - normalizePaymentFields strips typed currency into the currency field');
}

function testUpsertAndSync() {
  const res = upsertRecord(baseData(), 'students', {
    name: 'Raful Khan',
    status: 'Enrolled',
    payment: 'Paid',
    fee: '£30',
    paymentAmount: '30 pounds',
    fxRateToPKR: '340',
    plan: '4 days a week',
    email: 'raf@example.com',
  });
  assert.ok(res.ok, res.error);
  assert.equal(res.record.fee, '30');
  assert.equal(res.record.paymentAmount, '30');
  assert.equal(res.record.currency, 'GBP');
  assert.equal(res.record.fxRateToPKR, '340');

  const intakeRow = res.data.intake.find((i) => i.id === res.record.id) || res.data.intake[0];
  assert.equal(intakeRow.currency, 'GBP');
  assert.equal(intakeRow.fee, '30');

  const partial = getStudentMissingEnrollmentFields(
    { ...res.record, fee: '50', paymentAmount: '30' },
    res.data
  );
  assert.equal(partial.partialPayment.currency, 'GBP');
  assert.equal(partial.partialPayment.balance, 20);
  assert.equal(fmtMoneyWithPkr(partial.partialPayment.balance, res.record), '£20 (≈ PKR 6,800)');
  console.log('ok - upsert stores £30 as GBP (never PKR) and syncs intake');
  return res;
}

function testConfirmAndFollowUp() {
  // Foreign-currency confirm without a fee must NOT auto-fill a PKR plan fee.
  const created = upsertRecord(baseData(), 'students', {
    name: 'Sara Euro',
    status: 'Follow-up',
    payment: 'Pending',
    plan: '2 days a week',
    currency: 'EUR',
  });
  assert.ok(created.ok, created.error);
  const noFee = confirmPaymentAndEnroll(created.data, { studentId: created.record.id }, {
    payment: 'Paid',
    currency: 'EUR',
    plan: '2 days a week',
  });
  assert.equal(noFee.ok, false);
  assert.match(noFee.error, /\(EUR\)/);

  const confirmed = confirmPaymentAndEnroll(created.data, { studentId: created.record.id }, {
    payment: 'Paid',
    fee: '25',
    paymentAmount: '€25',
    currency: 'EUR',
    fxRateToPKR: '305',
    plan: '2 days a week',
  });
  assert.ok(confirmed.ok, confirmed.error);
  assert.equal(confirmed.student.currency, 'EUR');
  assert.equal(confirmed.student.fee, '25');
  assert.equal(confirmed.student.paymentAmount, '25');

  // moveToFollowUp keeps a foreign fee in its own currency and never
  // suggests the PKR tier as if it were euros.
  const moved = moveToFollowUp(baseData(), { name: 'Ahmed Dollar', plan: '3 days a week', currency: 'USD' });
  assert.ok(moved.ok, moved.error);
  assert.equal(moved.student.currency, 'USD');
  assert.equal(moved.student.fee || '', '');
  console.log('ok - confirm/follow-up paths respect currency and PKR-plan guard');
  return confirmed;
}

function testAiParity(studentRes) {
  const snapshot = aiDataSnapshot(studentRes.data, {});
  const stu = snapshot.students.find((s) => s.id === studentRes.record.id);
  assert.equal(stu.currency, 'GBP');
  assert.equal(stu.fee, '30');
  assert.equal(stu.feeFormatted, '£30 (≈ PKR 10,200)');

  const financeCtx = {
    canEdit: true,
    memberRole: 'Admin',
    memberPermissions: { finance: true, students: true, admissions: true },
  };
  const prompt = buildSystemPrompt(studentRes.data, financeCtx);
  assert.match(prompt, /MULTI-CURRENCY PAYMENTS RULE/);
  assert.match(prompt, /30 pound\/pounds\/£/);
  assert.match(prompt, /NEVER store a foreign amount as PKR/);

  const hiddenPrompt = buildSystemPrompt(studentRes.data, {
    canEdit: true,
    memberRole: 'Attendance',
    memberPermissions: { finance: false, students: false, admissions: true },
  });
  assert.match(hiddenPrompt, /MULTI-CURRENCY PAYMENT DETAILS HIDDEN/);

  const desc = describeAiAction(
    { action: 'confirm_payment_and_enroll', name: 'Raful Khan', payment: 'Paid', fee: '30', paymentAmount: '30', currency: 'GBP', fxRateToPKR: '340' },
    studentRes.data
  ).join(' ');
  assert.match(desc, /£30/);

  const exec = executeAiAction(
    {
      action: 'update_record',
      table: 'students',
      id: studentRes.record.id,
      patch: { paymentAmount: '45 pounds', fxRateToPKR: '345' },
    },
    studentRes.data
  );
  assert.ok(exec.ok, exec.summary);
  const updated = exec.data.students.find((s) => s.id === studentRes.record.id);
  assert.equal(updated.paymentAmount, '45');
  assert.equal(updated.currency, 'GBP');
  assert.equal(updated.fxRateToPKR, '345');
  console.log('ok - SYB Agent snapshot, prompt, describe and execute all handle GBP');
}

testParsingAndFormatting();
testNormalize();
const studentRes = testUpsertAndSync();
testConfirmAndFollowUp();
testAiParity(studentRes);
console.log('All multi-currency self-tests passed.');
