// Unit tests for the attendance domain helpers (src/attendance/helpers.js).
// Run: node scripts/attendance-helpers-selftest.mjs
//
// The last block also checks the helpers against syncEngine's long-standing
// attendance functions with the same inputs, so the two can never drift apart.
import assert from 'node:assert/strict';
import {
  attendanceRate,
  canConfirm,
  combinedState,
  coverupReasonFor,
  formatTime12,
  gmtTimeLabel,
  isCoverupEligible,
  isDue,
  isPayable,
  normalizeTime,
  nowPktMinutes,
  pktTimeLabel,
  punctualityRate,
  shiftDate,
  startOfWeek,
  tallyDay,
  toMinutes,
  toSessionViewModel,
  todayISO,
  weekDatesOf,
  weekdayOf,
} from '../src/attendance/helpers.js';
import {
  isCoverupEligible as engineCoverupEligible,
  isSessionConducted as engineConducted,
  isSessionDue as engineDue,
} from '../src/lib/syncEngine.js';

let passed = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    passed += 1;
  } catch (error) {
    failures.push({ name, error });
  }
}

const session = (overrides = {}) => ({
  id: 'S1',
  student: 'ST1',
  name: 'Ayesha Hurrain',
  teacher: 'Sumaira',
  type: 'Class',
  date: '2026-12-22',
  time: '18:30',
  duration: 30,
  studentMark: '',
  teacherMark: '',
  reviewed: false,
  ...overrides,
});

const at = (refDate, nowMinutes) => ({ refDate, nowMinutes });

// ---------------------------------------------------------------------------
// Dates and times
// ---------------------------------------------------------------------------

test('toMinutes reads 12-hour and 24-hour times', () => {
  assert.equal(toMinutes('6:30 PM'), 1110);
  assert.equal(toMinutes('18:30'), 1110);
  assert.equal(toMinutes('6:30 AM'), 390);
  assert.equal(toMinutes('12:00 AM'), 0);
  assert.equal(toMinutes('12:30 PM'), 750);
  assert.equal(toMinutes('10:00 am'), 600);
  assert.equal(toMinutes(''), null);
  assert.equal(toMinutes('not a time'), null);
  assert.equal(toMinutes('25:00'), null);
});

test('normalizeTime stores 24h HH:MM', () => {
  assert.equal(normalizeTime('6:30 pm'), '18:30');
  assert.equal(normalizeTime('9:05'), '09:05');
  assert.equal(normalizeTime(''), '');
});

test('time labels show PKT and GMT', () => {
  assert.equal(formatTime12(390), '6:30 AM');
  assert.equal(formatTime12(1110), '6:30 PM');
  assert.equal(formatTime12(0), '12:00 AM');
  assert.equal(pktTimeLabel('18:30'), '6:30 PM PKT');
  assert.equal(gmtTimeLabel('18:30'), '1:30 PM GMT');
  assert.equal(gmtTimeLabel('03:00'), '10:00 PM GMT · prev day');
});

test('date helpers are timezone independent', () => {
  assert.equal(weekdayOf('2026-12-22'), 'Tuesday');
  assert.equal(shiftDate('2026-12-31', 1), '2027-01-01');
  assert.equal(startOfWeek('2026-12-22'), '2026-12-21');
  assert.deepEqual(weekDatesOf('2026-12-22'), [
    '2026-12-21',
    '2026-12-22',
    '2026-12-23',
    '2026-12-24',
    '2026-12-25',
    '2026-12-26',
    '2026-12-27',
  ]);
  assert.deepEqual(weekDatesOf('nope'), []);
});

test('today and the clock follow PKT, not the device timezone', () => {
  // 20:00 UTC is 01:00 on the next day in Pakistan (UTC+5).
  const instant = new Date('2026-12-22T20:00:00Z');
  assert.equal(todayISO(instant), '2026-12-23');
  assert.equal(nowPktMinutes(instant), 60);
});

// ---------------------------------------------------------------------------
// isDue
// ---------------------------------------------------------------------------

test('isDue: past is due, future never, today only after the start time', () => {
  assert.equal(isDue(session({ date: '2026-12-21' }), at('2026-12-22', 0)), true);
  assert.equal(isDue(session({ date: '2026-12-23' }), at('2026-12-22', 1439)), false);
  assert.equal(isDue(session({ time: '18:30' }), at('2026-12-22', 18 * 60 + 29)), false);
  assert.equal(isDue(session({ time: '18:30' }), at('2026-12-22', 18 * 60 + 30)), true);
  assert.equal(isDue(session({ time: '' }), at('2026-12-22', 0)), true);
  assert.equal(isDue(session({ date: '' }), at('2026-12-22', 0)), false);
});

// ---------------------------------------------------------------------------
// combinedState
// ---------------------------------------------------------------------------

test('combinedState follows the contract wording', () => {
  assert.equal(combinedState(session({ studentMark: 'Present', teacherMark: 'Present' })), 'Present');
  assert.equal(combinedState(session({ studentMark: 'Present', teacherMark: 'Absent' })), 'Present / Absent');
  assert.equal(combinedState(session({ studentMark: 'Present' })), 'Present · teacher pending');
  assert.equal(combinedState(session({ teacherMark: 'Present' })), 'Present · student pending');
  assert.equal(combinedState(session()), 'Pending');
});

test('combinedState never asks a demo for a teacher mark', () => {
  assert.equal(combinedState(session({ type: 'Demo', studentMark: 'Present' })), 'Present');
  assert.equal(combinedState(session({ type: 'Demo' })), 'Pending');
});

// ---------------------------------------------------------------------------
// isPayable
// ---------------------------------------------------------------------------

test('isPayable needs both Present, conducted and an arrived date', () => {
  const conducted = session({ date: '2026-12-21', studentMark: 'Present', teacherMark: 'Present', conducted: true });
  assert.equal(isPayable(conducted, '2026-12-22'), true);
  assert.equal(isPayable({ ...conducted, conducted: false }, '2026-12-22'), false);
  assert.equal(isPayable({ ...conducted, teacherMark: 'Absent' }, '2026-12-22'), false);
  assert.equal(isPayable({ ...conducted, studentMark: 'Excused' }, '2026-12-22'), false);
  assert.equal(isPayable({ ...conducted, type: 'Demo' }, '2026-12-22'), false);
  assert.equal(isPayable({ ...conducted, cancelled: true }, '2026-12-22'), false);
  assert.equal(isPayable({ ...conducted, date: '2026-12-23' }, '2026-12-22'), false);
});

test('isPayable: student present + teacher absent is not payable (and vice versa)', () => {
  const base = { date: '2026-12-21', conducted: true };
  assert.equal(isPayable({ ...base, studentMark: 'Present', teacherMark: 'Absent' }, '2026-12-22'), false);
  assert.equal(isPayable({ ...base, studentMark: 'Absent', teacherMark: 'Present' }, '2026-12-22'), false);
});

// ---------------------------------------------------------------------------
// isCoverupEligible
// ---------------------------------------------------------------------------

test('isCoverupEligible covers every not-conducted regular class', () => {
  const options = at('2026-12-22', 20 * 60);
  assert.equal(isCoverupEligible(session({ date: '2026-12-21' }), options), true);
  assert.equal(isCoverupEligible(session({ date: '2026-12-21', studentMark: 'Absent' }), options), true);
  assert.equal(isCoverupEligible(session({ date: '2026-12-21', teacherMark: 'Excused' }), options), true);
  assert.equal(isCoverupEligible(session({ date: '2026-12-23' }), options), false);
  assert.equal(
    isCoverupEligible(
      session({ date: '2026-12-21', studentMark: 'Present', teacherMark: 'Present', conducted: true }),
      options
    ),
    false
  );
  assert.equal(isCoverupEligible(session({ date: '2026-12-21', type: 'Demo' }), options), false);
  assert.equal(isCoverupEligible(session({ date: '2026-12-21', type: 'Coverup' }), options), false);
  assert.equal(isCoverupEligible(session({ date: '2026-12-21', template: true }), options), false);
  assert.equal(isCoverupEligible(session({ date: '2026-12-21', cancelled: true }), options), false);
});

test('coverupReasonFor names the reason', () => {
  assert.equal(coverupReasonFor(session({ studentMark: 'Absent' })), 'Student absent');
  assert.equal(coverupReasonFor(session({ teacherMark: 'Excused' })), 'Teacher excused');
  assert.equal(
    coverupReasonFor(session({ studentMark: 'Present', teacherMark: 'Present', conducted: false })),
    'Marked not conducted'
  );
  assert.equal(coverupReasonFor(session()), 'Class not held (unmarked)');
  assert.equal(
    coverupReasonFor(session({ studentMark: 'Present', teacherMark: 'Present', conducted: true })),
    ''
  );
});

// ---------------------------------------------------------------------------
// canConfirm
// ---------------------------------------------------------------------------

test('canConfirm needs a started class with every required mark', () => {
  const options = at('2026-12-22', 20 * 60);
  assert.equal(canConfirm(session({ studentMark: 'Present', teacherMark: 'Present' }), options), true);
  assert.equal(canConfirm(session({ studentMark: 'Present' }), options), false);
  assert.equal(canConfirm(session({ teacherMark: 'Present' }), options), false);
  assert.equal(canConfirm(session({ type: 'Demo', studentMark: 'Present' }), options), true);
  assert.equal(canConfirm(session({ date: '2026-12-23', studentMark: 'Present', teacherMark: 'Present' }), options), false);
  assert.equal(canConfirm(session({ date: '2026-12-23', reviewed: true }), options), true);
});

// ---------------------------------------------------------------------------
// Rates and tallies
// ---------------------------------------------------------------------------

test('attendanceRate: null without marks, otherwise Present / marked', () => {
  assert.equal(attendanceRate([]), null);
  assert.equal(attendanceRate([session(), session({ teacherMark: 'Present' })]), null);
  const rows = [
    session({ studentMark: 'Present' }),
    session({ studentMark: 'Present' }),
    session({ studentMark: 'Absent' }),
    session({ studentMark: 'Excused' }),
  ];
  assert.equal(attendanceRate(rows), 50);
});

test('attendanceRate ignores demos, cancelled and templates', () => {
  const rows = [
    session({ studentMark: 'Present' }),
    session({ studentMark: 'Absent' }),
    session({ studentMark: 'Present', type: 'Demo' }),
    session({ studentMark: 'Present', cancelled: true }),
    session({ studentMark: 'Present', template: true }),
  ];
  assert.equal(attendanceRate(rows), 50);
});

test('punctualityRate uses teacher marks only', () => {
  assert.equal(punctualityRate([]), null);
  const rows = [
    session({ teacherMark: 'Present' }),
    session({ teacherMark: 'Absent' }),
    session({ teacherMark: 'Present' }),
  ];
  assert.equal(punctualityRate(rows), 67);
});

test('tallyDay counts exact combined states and keeps half-marked pending', () => {
  const tally = tallyDay([
    session({ studentMark: 'Present', teacherMark: 'Present' }),
    session({ studentMark: 'Absent', teacherMark: 'Absent' }),
    session({ studentMark: 'Excused', teacherMark: 'Excused' }),
    session({ studentMark: 'Present' }),
    session({ type: 'Demo', studentMark: 'Present' }),
    session({ studentMark: 'Present', teacherMark: 'Present', cancelled: true }),
  ]);
  assert.deepEqual(tally, { total: 5, present: 2, absent: 1, excused: 1, pending: 1 });
});

// ---------------------------------------------------------------------------
// View model
// ---------------------------------------------------------------------------

test('toSessionViewModel maps the app row to the contract shape', () => {
  const row = session({
    id: 'S9',
    student: 'ST9',
    name: 'Hira Noor',
    teacher: 'Ayesha Tariq',
    time: '6:30 PM',
    duration: 45,
    studentMark: 'Present',
    teacherMark: 'Bogus',
    reviewed: 1,
  });
  const vm = toSessionViewModel(row);
  assert.equal(vm.id, 'S9');
  assert.equal(vm.studentId, 'ST9');
  assert.equal(vm.studentName, 'Hira Noor');
  assert.equal(vm.teacherName, 'Ayesha Tariq');
  assert.equal(vm.time, '18:30');
  assert.equal(vm.durationMinutes, 45);
  assert.equal(vm.studentMark, 'Present');
  assert.equal(vm.teacherMark, '');
  assert.equal(vm.reviewed, true);
  assert.equal(vm.source, row);
});

// ---------------------------------------------------------------------------
// Consistency with the app's long-standing attendance engine
// ---------------------------------------------------------------------------

test('isDue matches syncEngine isSessionDue', () => {
  const cases = [
    session({ date: '2026-12-21' }),
    session({ date: '2026-12-22', time: '10:00' }),
    session({ date: '2026-12-22', time: '23:00' }),
    session({ date: '2026-12-23' }),
    session({ date: '2026-12-22', time: '' }),
  ];
  for (const row of cases) {
    assert.equal(
      isDue(row, at('2026-12-22', 600)),
      engineDue(row, '2026-12-22', 600),
      JSON.stringify({ date: row.date, time: row.time })
    );
  }
});

test('isPayable matches syncEngine isSessionConducted on arrived classes', () => {
  const cases = [
    session({ date: '2026-12-21', studentMark: 'Present', teacherMark: 'Present', conducted: true }),
    session({ date: '2026-12-21', studentMark: 'Present', teacherMark: 'Present', conducted: false }),
    session({ date: '2026-12-21', studentMark: 'Present', teacherMark: 'Absent' }),
    session({ date: '2026-12-21', type: 'Demo', studentMark: 'Present', teacherMark: 'Present' }),
    session({ date: '2026-12-21', cancelled: true }),
  ];
  for (const row of cases) {
    assert.equal(isPayable(row, '2026-12-22'), engineConducted(row));
  }
});

test('isCoverupEligible matches syncEngine isCoverupEligible', () => {
  const cases = [
    session({ date: '2026-12-21' }),
    session({ date: '2026-12-21', studentMark: 'Absent' }),
    session({ date: '2026-12-23' }),
    session({ date: '2026-12-21', studentMark: 'Present', teacherMark: 'Present', conducted: true }),
    session({ date: '2026-12-21', type: 'Demo' }),
    session({ date: '2026-12-21', type: 'Coverup' }),
    session({ date: '2026-12-21', template: true }),
  ];
  for (const row of cases) {
    assert.equal(
      isCoverupEligible(row, at('2026-12-22', 600)),
      engineCoverupEligible(row, '2026-12-22'),
      JSON.stringify({ type: row.type, date: row.date, marks: [row.studentMark, row.teacherMark] })
    );
  }
});

// ---------------------------------------------------------------------------

if (failures.length) {
  console.error(`\nAttendance helpers: ${passed} passed, ${failures.length} failed\n`);
  for (const { name, error } of failures) {
    console.error(`✗ ${name}`);
    console.error(`  ${error.message}`);
  }
  process.exit(1);
}
console.log(`Attendance helpers: ${passed} checks passed ✓`);
