// Self-test for attendance guards: due date, confirmation lock, validation,
// coverup links, summaries and multi-admin merge protection.
// Run: node scripts/attendance-lock-selftest.mjs
import assert from 'node:assert/strict';
import { shiftDate, todayISO } from '../src/lib/constants.js';
import {
  activeCoverupForSession,
  cancelCoverupClass,
  getAllCoverupOverview,
  getDaySessions,
  getOverdueSessions,
  getPendingAttendance,
  getScheduleConflicts,
  getStudentAttendanceCalendar,
  getStudentCoverupLedger,
  getStudentSummary,
  getTeacherPayoutReport,
  isCoverupEligible,
  isSessionDue,
  isSessionPending,
  markAllPresentForDate,
  markSessionAttendance,
  normalizeTimeString,
  sanitizeSessionRows,
  scheduleCoverupClass,
  toggleSessionConducted,
  toggleSessionReviewed,
  upsertRecord,
} from '../src/lib/syncEngine.js';
import { executeAiAction } from '../src/lib/aiEngine.js';
import { mergeAcademyData } from '../src/lib/syncMerge.js';
import { canMemberAccessSession } from '../src/lib/permissions.js';

const TODAY = todayISO();
const PAST = shiftDate(TODAY, -1);
const FUTURE = shiftDate(TODAY, 7);
const weekdayOf = (date) =>
  new Date(`${date}T12:00:00`).toLocaleDateString('en', { weekday: 'long' });

const session = (overrides = {}) => ({
  id: 'S1',
  student: 'ST1',
  name: 'Ayesha Khan',
  teacher: 'Sumaira',
  type: 'Class',
  date: PAST,
  time: '10:00',
  duration: 30,
  studentMark: 'Present',
  teacherMark: 'Present',
  conducted: true,
  reviewed: true,
  status: 'Recorded',
  notes: '',
  ...overrides,
});

const baseData = () => ({
  students: [{ id: 'ST1', name: 'Ayesha Khan', status: 'Enrolled', teacher: 'Sumaira', joined: '2025-01-01' }],
  teachers: [{ id: 'T1', name: 'Sumaira', status: 'Active', webAccount: 'sumaira@example.com' }],
  sessions: [session()],
  slots: [],
  demos: [],
  leads: [],
  intake: [],
  tasks: [],
  events: [],
  courses: [],
  zoom: [],
  users: [],
});

function testDueDates() {
  assert.equal(isSessionDue({ date: PAST, time: '10:00' }), true);
  assert.equal(isSessionDue({ date: FUTURE, time: '10:00' }), false);
  assert.equal(isSessionDue({ date: TODAY, time: '10:00' }, TODAY, 9 * 60), false);
  assert.equal(isSessionDue({ date: TODAY, time: '10:00' }, TODAY, 10 * 60), true);
  assert.equal(isSessionDue({ date: TODAY, time: '' }), true);

  const future = session({ id: 'SF', date: FUTURE, reviewed: false, conducted: false });
  const blocked = markSessionAttendance({ ...baseData(), sessions: [future] }, future, 'studentMark', 'Present');
  assert.equal(blocked.ok, false);
  assert.match(blocked.error, /not started/i);
  console.log('ok - future classes cannot be marked');
}

function testConfirmationLock() {
  const data = baseData();
  const res = markSessionAttendance(data, data.sessions[0], 'studentMark', 'Absent');
  assert.equal(res.ok, false);
  assert.equal(res.data.sessions[0].studentMark, 'Present');

  const cond = toggleSessionConducted(data, data.sessions[0]);
  assert.equal(cond.ok, false);
  assert.equal(cond.data.sessions[0].conducted, true);
  console.log('ok - confirmed marks and Conducted state are locked');
}

function testUpsertReopenTwoStep() {
  const data = baseData();
  const blocked = upsertRecord(data, 'sessions', { ...data.sessions[0], _existing: 'S1', studentMark: 'Absent' });
  assert.equal(blocked.ok, false);
  assert.match(blocked.error, /Reopen/i);

  const oneStep = upsertRecord(data, 'sessions', {
    ...data.sessions[0],
    _existing: 'S1',
    reviewed: false,
    studentMark: 'Absent',
  });
  assert.equal(oneStep.ok, false, 'reopen + edit in one save must be refused');

  const reopen = upsertRecord(data, 'sessions', { ...data.sessions[0], _existing: 'S1', reviewed: false });
  assert.equal(reopen.ok, true);
  assert.equal(reopen.record.reviewed, false);
  const edit = upsertRecord(reopen.data, 'sessions', {
    ...reopen.record,
    _existing: 'S1',
    studentMark: 'Absent',
  });
  assert.equal(edit.ok, true);
  assert.equal(edit.record.studentMark, 'Absent');
  console.log('ok - record form needs Reopen first, then edit');
}

function testReopenUnlocks() {
  const data = baseData();
  const reopened = toggleSessionReviewed(data, data.sessions[0]);
  assert.equal(reopened.ok, true);
  assert.equal(reopened.session.reviewed, false);
  const marked = markSessionAttendance(reopened.data, reopened.data.sessions[0], 'teacherMark', 'Excused');
  assert.equal(marked.ok, true);
  assert.equal(marked.data.sessions[0].teacherMark, 'Excused');
  console.log('ok - Reopen unlocks the attendance controls');
}

function testConfirmRequiresMarks() {
  const half = session({ id: 'SH', reviewed: false, teacherMark: '', conducted: false });
  const data = { ...baseData(), sessions: [half] };
  const refused = toggleSessionReviewed(data, half);
  assert.equal(refused.ok, false);
  assert.match(refused.error, /both student and teacher/i);

  const full = session({ id: 'SFULL', reviewed: false });
  const ok = toggleSessionReviewed({ ...baseData(), sessions: [full] }, full);
  assert.equal(ok.ok, true);
  assert.equal(ok.session.reviewed, true);

  const template = {
    id: 'template-W1',
    template: true,
    date: PAST,
    time: '10:00',
    name: 'Ayesha Khan',
    teacher: 'Sumaira',
    studentMark: '',
    teacherMark: '',
    reviewed: false,
  };
  const refusedTemplate = toggleSessionReviewed({ ...baseData(), sessions: [] }, template);
  assert.equal(refusedTemplate.ok, false);
  console.log('ok - Confirm needs both marks and never auto-fills Present');
}

function testValidation() {
  const data = baseData();
  const invalidMark = upsertRecord(data, 'sessions', {
    ...data.sessions[0],
    _existing: 'S1',
    reviewed: false,
    studentMark: 'present',
  });
  assert.equal(invalidMark.ok, false);

  const created = upsertRecord(data, 'sessions', {
    name: 'Ayesha Khan',
    date: PAST,
    time: '7:30 PM',
    studentMark: 'Present',
    teacherMark: 'Present',
    reviewed: 'false',
    conducted: 'false',
  });
  assert.equal(created.ok, true);
  assert.equal(created.record.time, '19:30');
  assert.equal(created.record.reviewed, false);
  assert.equal(created.record.conducted, false);

  assert.equal(normalizeTimeString('7:30 PM'), '19:30');
  assert.equal(normalizeTimeString('12:15 AM'), '00:15');
  assert.equal(normalizeTimeString('12:15 PM'), '12:15');
  console.log('ok - invalid marks are rejected and booleans/times are normalized');
}

function testDuplicateIds() {
  const data = {
    ...baseData(),
    sessions: [
      session({ id: 'DUP', reviewed: false, studentMark: '' }),
      session({ id: 'DUP', reviewed: false, studentMark: '' }),
    ],
  };
  const res = markSessionAttendance(data, data.sessions[0], 'studentMark', 'Present');
  assert.equal(res.ok, true);
  assert.equal(res.data.sessions[0].studentMark, 'Present');
  assert.equal(res.data.sessions[1].studentMark, '');
  console.log('ok - a duplicate session ID updates only one class');
}

function testHalfMarkedStaysPending() {
  const half = session({ id: 'HALF', date: PAST, reviewed: false, teacherMark: '', conducted: false });
  const data = { ...baseData(), sessions: [half] };
  assert.equal(isSessionPending(half), true);
  assert.equal(getOverdueSessions(data).some((s) => s.id === 'HALF'), true);
  console.log('ok - half-marked classes stay pending/overdue');
}

function testBulkGuards() {
  const future = session({ id: 'SB', date: FUTURE, reviewed: false, conducted: false, studentMark: '', teacherMark: '' });
  const open = session({ id: 'SO', reviewed: false, studentMark: '', teacherMark: '' });
  const data = { ...baseData(), sessions: [session(), future, open] };
  const res = markAllPresentForDate(data, PAST);
  assert.equal(res.updatedCount, 1);
  assert.equal(res.data.sessions.find((s) => s.id === 'S1').studentMark, 'Present');
  assert.equal(res.data.sessions.find((s) => s.id === 'SO').studentMark, 'Present');
  const futureRes = markAllPresentForDate(data, FUTURE);
  assert.equal(futureRes.updatedCount, 0);
  assert.equal(futureRes.data.sessions.find((s) => s.id === 'SB').studentMark, '');
  console.log('ok - bulk mark skips confirmed and future classes');
}

function testAgentGuards() {
  const data = baseData();
  const blocked = executeAiAction(
    { action: 'mark_attendance', sessionId: 'S1', date: PAST, studentMark: 'Absent' },
    data
  );
  assert.equal(blocked.ok, false);

  const reopened = executeAiAction(
    { action: 'mark_attendance', sessionId: 'S1', date: PAST, reviewed: false },
    data
  );
  assert.equal(reopened.ok, true);
  const applied = executeAiAction(
    { action: 'mark_attendance', sessionId: 'S1', date: PAST, studentMark: 'Absent' },
    reopened.data
  );
  assert.equal(applied.ok, true);
  assert.equal(applied.data.sessions[0].studentMark, 'Absent');
  console.log('ok - SYB Agent follows the same lock and due-date rules');
}

function testCoverupLinks() {
  const missed = session({ id: 'M1', reviewed: false, studentMark: 'Present', teacherMark: 'Present', conducted: false });
  const data = { ...baseData(), sessions: [missed] };
  const coverup = {
    student: 'ST1',
    name: 'Ayesha Khan',
    type: 'Coverup',
    date: FUTURE,
    time: '12:00',
    makeupForSessionId: 'M1',
    makeupForDate: PAST,
  };
  const ok = upsertRecord(data, 'sessions', coverup);
  assert.equal(ok.ok, true);
  const withCoverup = { ...data, sessions: [...ok.data.sessions] };

  const duplicate = upsertRecord(withCoverup, 'sessions', { ...coverup });
  assert.equal(duplicate.ok, false);
  assert.match(duplicate.error, /already scheduled/i);

  const tooEarly = upsertRecord(data, 'sessions', {
    ...coverup,
    date: shiftDate(PAST, -2),
    makeupForSessionId: 'M1',
  });
  assert.equal(tooEarly.ok, false);
  assert.match(tooEarly.error, /before/i);

  const conducted = session({ id: 'M2' });
  const forConducted = upsertRecord(
    { ...baseData(), sessions: [conducted] },
    'sessions',
    { ...coverup, makeupForSessionId: 'M2', makeupForDate: PAST }
  );
  assert.equal(forConducted.ok, false);
  assert.match(forConducted.error, /conducted/i);

  assert.ok(activeCoverupForSession(withCoverup, missed));
  const doublePay = toggleSessionConducted(withCoverup, missed);
  assert.equal(doublePay.ok, false);
  assert.match(doublePay.error, /coverup/i);

  // A confirmed coverup cannot be cancelled without reopening it.
  const scheduled = withCoverup.sessions.find((s) => s.type === 'Coverup');
  const confirmedData = {
    ...withCoverup,
    sessions: withCoverup.sessions.map((s) => (s.id === scheduled.id ? { ...s, reviewed: true } : s)),
  };
  const cancel = cancelCoverupClass(confirmedData, scheduled.id, 'test');
  assert.equal(cancel.ok, false);
  assert.match(cancel.error, /Reopen/i);
  console.log('ok - coverup links are validated and cannot double-pay');
}

function testSecondSlotVisible() {
  const date = '2026-01-05';
  const weekday = weekdayOf(date);
  const data = {
    ...baseData(),
    slots: [
      { id: 'W1', studentId: 'ST1', studentName: 'Ayesha Khan', teacher: 'Sumaira', weekday, time: '10:00', status: 'Active' },
      { id: 'W2', studentId: 'ST1', studentName: 'Ayesha Khan', teacher: 'Sumaira', weekday, time: '12:00', status: 'Active' },
    ],
    sessions: [
      {
        id: 'SX',
        student: 'ST1',
        name: 'Ayesha Khan',
        teacher: 'Sumaira',
        date,
        time: '10:00',
        type: 'Class',
        studentMark: 'Present',
        teacherMark: 'Present',
        conducted: true,
        reviewed: true,
      },
    ],
  };
  const day = getDaySessions(date, data);
  assert.equal(day.some((s) => s.template && s.time === '12:00'), true);
  assert.equal(day.some((s) => s.template && s.time === '10:00'), false);

  const [year, month] = date.split('-').map(Number);
  const calendar = getStudentAttendanceCalendar(data.students[0], data, year, month - 1);
  const dayCell = calendar.days.find((d) => d.date === date);
  assert.equal(dayCell.sessions.filter((s) => s.template).length, 1);
  console.log('ok - a second weekly class on the same day is not hidden');
}

function testSummaries() {
  const data = {
    ...baseData(),
    sessions: [
      session({ id: 'P1', studentMark: 'Present' }),
      session({ id: 'C1', cancelled: true, studentMark: 'Absent', reviewed: false }),
      session({ id: 'D1', type: 'Demo', studentMark: 'Absent', reviewed: false }),
    ],
  };
  const summary = getStudentSummary(data.students[0], data);
  assert.equal(summary.present, 1);
  assert.equal(summary.absent, 0);
  assert.equal(summary.attendanceRate, 100);

  const futurePaid = session({ id: 'FUT', date: FUTURE, teacher: 'Sumaira' });
  const report = getTeacherPayoutReport({ ...baseData(), sessions: [futurePaid] });
  assert.equal(report.totals.payableClasses, 0);
  console.log('ok - summaries ignore cancelled/demo rows and payouts ignore future classes');
}

function testCoverupOverviewOrphan() {
  const data = {
    ...baseData(),
    students: [],
    sessions: [
      {
        id: 'CU-ORPHAN',
        name: 'Removed Student',
        student: 'GONE',
        teacher: 'Sumaira',
        type: 'Coverup',
        date: PAST,
        time: '10:00',
        studentMark: '',
        teacherMark: '',
      },
    ],
  };
  const overview = getAllCoverupOverview(data);
  assert.equal(overview.scheduledCoverups.some((c) => c.coverupSession.id === 'CU-ORPHAN'), true);
  console.log('ok - coverups of removed students stay visible');
}

function testMergeProtectsReviewed() {
  const base = { sessions: [session({ reviewed: false, studentMark: '', teacherMark: '', conducted: false })] };
  const local = { sessions: [session({ reviewed: true, studentMark: 'Present', teacherMark: 'Present', conducted: true })] };
  const remote = { sessions: [session({ reviewed: false, studentMark: '', teacherMark: '', conducted: false })] };
  const merged = mergeAcademyData(base, local, remote);
  assert.equal(merged.sessions[0].reviewed, true);
  assert.equal(merged.sessions[0].studentMark, 'Present');
  console.log('ok - an unconfirmed copy never overwrites confirmed attendance');
}

function testImportSanitizing() {
  const existing = [session({ id: 'IMP', reviewed: true, studentMark: 'Present' })];
  const incoming = [
    session({ id: 'IMP', reviewed: true, studentMark: 'Absent' }),
    session({ id: 'IMP', reviewed: false, studentMark: 'Present', date: shiftDate(PAST, -3), time: '11:00' }),
    session({ id: 'NEW', date: FUTURE, time: '7:30 PM', studentMark: 'Present', teacherMark: 'Present', reviewed: true }),
  ];
  const { rows } = sanitizeSessionRows(existing, incoming);
  assert.equal(rows[0].studentMark, 'Present', 'confirmed import row is preserved');
  assert.notEqual(rows[1].id, 'IMP', 'duplicate id in the import is reassigned');
  assert.equal(rows[2].time, '19:30');
  assert.equal(rows[2].studentMark, '', 'future imported attendance is cleared');
  assert.equal(rows[2].reviewed, false);

  // Replace-style import that simply omits a confirmed class: never delete it.
  const kept = sanitizeSessionRows(
    [session({ id: 'KEEP', reviewed: true })],
    [session({ id: 'FRESH', date: PAST, time: '15:00', reviewed: false })]
  ).rows;
  assert.ok(kept.some((s) => s.id === 'KEEP'), 'a confirmed class missing from the sheet is kept');
  console.log('ok - imports are sanitized (no future marks, no duplicate IDs, confirmed preserved)');
}

function testTeacherScoping() {
  const data = baseData();
  const teacherMember = {
    role: 'Teacher',
    email: 'sumaira@example.com',
    name: 'Sumaira',
    permissions: { attendance: true },
  };
  assert.equal(canMemberAccessSession(teacherMember, { teacher: 'Sumaira' }, data), true);
  assert.equal(canMemberAccessSession(teacherMember, { teacher: 'Someone Else' }, data), false);
  assert.equal(canMemberAccessSession({ role: 'Admin', email: 'a@x' }, { teacher: 'Anyone' }, data), true);
  console.log('ok - Teacher accounts are limited to their own classes');
}

function testStaleRow() {
  const data = baseData();
  const res = markSessionAttendance(
    data,
    { id: 'GONE', date: PAST, time: '10:00', name: 'Nobody' },
    'studentMark',
    'Present'
  );
  assert.equal(res.ok, false);
  assert.match(res.error, /could not be found/i);
  console.log('ok - marking a missing row reports an error instead of a false success');
}

function testNewestSessionEditWins() {
  const base = {
    sessions: [
      session({
        reviewed: false,
        studentMark: '',
        teacherMark: '',
        conducted: false,
        attendanceUpdatedAt: '2026-01-01T10:00:00.000Z',
      }),
    ],
  };
  const local = {
    sessions: [
      session({
        reviewed: false,
        studentMark: 'Present',
        teacherMark: 'Present',
        conducted: true,
        attendanceUpdatedAt: '2026-01-01T10:05:00.000Z',
      }),
    ],
  };
  const olderRemote = {
    sessions: [
      session({
        reviewed: false,
        studentMark: 'Absent',
        teacherMark: 'Absent',
        conducted: false,
        attendanceUpdatedAt: '2026-01-01T10:03:00.000Z',
      }),
    ],
  };
  assert.equal(mergeAcademyData(base, local, olderRemote).sessions[0].studentMark, 'Present');

  const olderLocal = {
    sessions: [{ ...local.sessions[0], attendanceUpdatedAt: '2026-01-01T10:02:00.000Z' }],
  };
  const newerRemote = {
    sessions: [{ ...olderRemote.sessions[0], attendanceUpdatedAt: '2026-01-01T10:06:00.000Z' }],
  };
  const merged = mergeAcademyData(base, olderLocal, newerRemote);
  assert.equal(merged.sessions[0].studentMark, 'Absent');
  assert.equal(merged.sessions[0].attendanceUpdatedAt, '2026-01-01T10:06:00.000Z');
  console.log('ok - simultaneous edits to one class keep the newest per-record edit');
}

function testAuditTrail() {
  const data = baseData();
  const reopened = toggleSessionReviewed(data, data.sessions[0], { name: 'Admin One' });
  const marked = markSessionAttendance(
    reopened.data,
    reopened.data.sessions[0],
    'studentMark',
    'Absent',
    { name: 'Admin Two' }
  );
  const log = marked.data.sessions[0].attendanceLog || [];
  assert.ok(marked.data.sessions[0].attendanceUpdatedAt, 'a per-record attendance version is saved');
  assert.ok(log.length >= 2);
  assert.equal(log[0].by, 'Admin One');
  assert.equal(log.at(-1).by, 'Admin Two');
  assert.match(log.at(-1).changes, /studentMark/);

  const viaForm = upsertRecord(
    { ...baseData(), sessions: [session({ reviewed: false })] },
    'sessions',
    { ...session({ reviewed: false }), _existing: 'S1', studentMark: 'Excused', _actor: { name: 'Admin Three' } }
  );
  assert.equal(viaForm.ok, true);
  assert.equal(viaForm.record.attendanceLog.at(-1).by, 'Admin Three');
  console.log('ok - attendance changes keep a who/what/when history');
}

function testCoverupFollowsMissedDate() {
  const missed = session({ id: 'M1', reviewed: false, studentMark: '', teacherMark: '', conducted: false, teacher: '' });
  const data = { ...baseData(), sessions: [missed] };
  const coverup = upsertRecord(data, 'sessions', {
    student: 'ST1',
    name: 'Ayesha Khan',
    type: 'Coverup',
    date: FUTURE,
    time: '12:00',
    makeupForSessionId: 'M1',
    makeupForDate: PAST,
    teacher: '',
  });
  assert.equal(coverup.ok, true);
  const moved = upsertRecord(coverup.data, 'sessions', {
    ...coverup.data.sessions.find((s) => s.id === 'M1'),
    _existing: 'M1',
    date: shiftDate(PAST, -2),
  });
  assert.equal(moved.ok, true);
  const movedCoverup = moved.data.sessions.find((s) => s.type === 'Coverup');
  assert.equal(movedCoverup.makeupForDate, shiftDate(PAST, -2));
  console.log('ok - moving a missed class keeps its coverup link in sync');
}

function testSameDateLedgerPairing() {
  const data = {
    ...baseData(),
    sessions: [
      session({ id: 'M1', reviewed: false, studentMark: '', teacherMark: '', conducted: false }),
      session({ id: 'M2', reviewed: false, studentMark: '', teacherMark: '', conducted: false, time: '12:00' }),
      {
        id: 'CU1',
        student: 'ST1',
        name: 'Ayesha Khan',
        type: 'Coverup',
        date: FUTURE,
        time: '14:00',
        makeupForDate: PAST,
        studentMark: '',
        teacherMark: '',
      },
    ],
  };
  const ledger = getStudentCoverupLedger(data.students[0], data);
  assert.equal(ledger.missedItems.length, 2);
  assert.equal(ledger.missedItems.filter((x) => x.status === 'Needs Coverup').length, 1);
  assert.equal(ledger.missedItems.filter((x) => x.coverup).length, 1);
  console.log('ok - one coverup is not counted for two missed classes on the same date');
}

function testUnrelatedEditsKeepTheirBooking() {
  const a = session({ id: 'A', reviewed: false, studentMark: '', teacherMark: '', conducted: false, time: '10:00' });
  const b = session({
    id: 'B',
    student: 'ST2',
    name: 'Other Student',
    reviewed: false,
    studentMark: '',
    teacherMark: '',
    conducted: false,
    time: '10:30',
  });
  const data = {
    ...baseData(),
    students: [...baseData().students, { id: 'ST2', name: 'Other Student', status: 'Enrolled', teacher: 'Sumaira' }],
    sessions: [a, b],
  };

  // An overlap already exists; a notes-only edit must not be blocked by it.
  const notes = upsertRecord(data, 'sessions', { ...a, _existing: 'A', notes: 'called parent' });
  assert.equal(notes.ok, true);
  assert.equal(notes.record.notes, 'called parent');

  // Actually moving the class into the overlap is still checked.
  const moved = upsertRecord(data, 'sessions', { ...a, _existing: 'A', time: '10:45' });
  assert.equal(moved.ok, false);
  assert.match(moved.error, /already has/i);

  // Same student, same teacher: an overlap must be caught too.
  const sameStudentOverlap = session({
    id: 'C',
    reviewed: false,
    studentMark: '',
    teacherMark: '',
    conducted: false,
    time: '10:30',
  });
  const movedSameStudent = upsertRecord(
    { ...baseData(), sessions: [a, sameStudentOverlap] },
    'sessions',
    { ...a, _existing: 'A', time: '10:45' }
  );
  assert.equal(movedSameStudent.ok, false);
  console.log('ok - unrelated edits are not blocked by historical overlaps, real overlaps still are');
}

function testReviewedStudentCannotBeReassigned() {
  const data = baseData();
  const viaForm = upsertRecord(data, 'sessions', {
    ...data.sessions[0],
    _existing: 'S1',
    student: 'ST2',
    name: 'Other Student',
  });
  assert.equal(viaForm.ok, false);
  assert.match(viaForm.error, /Reopen/i);

  const existing = [session({ id: 'IMP', reviewed: true, student: 'ST1', name: 'Ayesha Khan' })];
  const incoming = [session({ id: 'IMP', reviewed: true, student: 'ST2', name: 'Other Student' })];
  const { rows } = sanitizeSessionRows(existing, incoming);
  assert.equal(rows[0].student, 'ST1');
  assert.equal(rows[0].name, 'Ayesha Khan');
  console.log('ok - a confirmed class cannot be reassigned to another student');
}

function testUnmarkedPastTemplatesInOverdue() {
  const weekday = weekdayOf(PAST);
  const data = {
    ...baseData(),
    slots: [
      {
        id: 'WV',
        studentId: 'ST1',
        studentName: 'Ayesha Khan',
        teacher: 'Sumaira',
        weekday,
        time: '10:00',
        status: 'Active',
      },
    ],
    sessions: [],
  };
  const overdue = getOverdueSessions(data, TODAY);
  const template = overdue.find((s) => s.template && s.date === PAST);
  assert.ok(template, 'a past scheduled class that was never loaded must show in Overdue');
  assert.ok(overdue.every((s) => s.date < TODAY));

  // Template ids must be unique per date (same weekly class, different weeks).
  const prevWeek = shiftDate(PAST, -7);
  const idA = getDaySessions(PAST, data).find((s) => s.template)?.id;
  const idB = getDaySessions(prevWeek, data).find((s) => s.template)?.id;
  assert.ok(idA && idB && idA !== idB);

  // Marking the virtual row creates the real session for that date.
  const marked = markSessionAttendance(data, template, 'studentMark', 'Present');
  assert.equal(marked.ok, true);
  assert.equal(marked.session.date, PAST);
  assert.equal(marked.session.template, undefined);
  console.log('ok - unmarked past scheduled classes appear in Overdue and can be marked');
}

function testPendingIncludesPastTemplates() {
  const data = {
    ...baseData(),
    slots: [
      {
        id: 'WP',
        studentId: 'ST1',
        studentName: 'Ayesha Khan',
        teacher: 'Sumaira',
        weekday: weekdayOf(PAST),
        time: '10:00',
        status: 'Active',
      },
      {
        id: 'WF',
        studentId: 'ST1',
        studentName: 'Ayesha Khan',
        teacher: 'Sumaira',
        weekday: weekdayOf(FUTURE),
        time: '10:00',
        status: 'Active',
      },
    ],
    sessions: [],
  };
  const pending = getPendingAttendance(data, TODAY);
  assert.ok(pending.some((s) => s.template && s.date === PAST));
  assert.ok(!pending.some((s) => s.template && s.date >= TODAY));
  console.log('ok - pending count includes unmarked past classes, never future ones');
}

function testPayoutIgnoresScheduledCoverups() {
  const scheduledCoverup = {
    id: 'CU-FUT',
    student: 'ST1',
    name: 'Ayesha Khan',
    teacher: 'Sumaira',
    type: 'Coverup',
    date: FUTURE,
    time: '10:00',
    studentMark: '',
    teacherMark: '',
    conducted: false,
    reviewed: false,
    status: 'Pending',
  };
  const report = getTeacherPayoutReport({ ...baseData(), sessions: [scheduledCoverup] });
  const row = report.rows.find((r) => r.name === 'Sumaira');
  assert.equal(row.notConductedMarked, 0);
  console.log('ok - a scheduled coverup is not counted as a "not conducted" class');
}

function testJoiningDateRespected() {
  const joined = '2026-01-10';
  const before = '2026-01-05';
  const after = '2026-01-12';
  const weekday = weekdayOf(before);
  const student = { id: 'ST1', name: 'Ayesha Khan', status: 'Enrolled', teacher: 'Sumaira', joined };
  const slot = {
    id: 'W1',
    studentId: 'ST1',
    studentName: 'Ayesha Khan',
    teacher: 'Sumaira',
    weekday,
    time: '10:00',
    status: 'Active',
    from: '2025-12-01', // saved before the student joined
  };
  const data = { ...baseData(), students: [student], slots: [slot], sessions: [] };

  assert.equal(getDaySessions(before, data).filter((s) => s.template).length, 0);
  assert.equal(getDaySessions(after, data).filter((s) => s.template).length, 1);

  const calendar = getStudentAttendanceCalendar(student, data, 2026, 0);
  assert.equal(calendar.days.find((d) => d.date === before).isActive, false);
  assert.equal(calendar.days.find((d) => d.date === after).isActive, true);

  const createBefore = upsertRecord(data, 'sessions', {
    student: 'ST1',
    name: 'Ayesha Khan',
    type: 'Class',
    date: before,
    time: '10:00',
  });
  assert.equal(createBefore.ok, false);
  assert.match(createBefore.error, /joining date/i);

  const createAfter = upsertRecord(data, 'sessions', {
    student: 'ST1',
    name: 'Ayesha Khan',
    type: 'Class',
    date: after,
    time: '10:00',
  });
  assert.equal(createAfter.ok, true);

  // Legacy row before joining: repairing its marks in place is allowed.
  const legacy = session({ id: 'LEG', student: 'ST1', name: 'Ayesha Khan', date: before, reviewed: false, conducted: false, studentMark: '', teacherMark: '' });
  const repaired = upsertRecord(
    { ...data, sessions: [legacy] },
    'sessions',
    { ...legacy, _existing: 'LEG', studentMark: 'Present' }
  );
  assert.equal(repaired.ok, true);
  console.log('ok - attendance starts on the student joining date');
}

function testTimeGuardHoles() {
  const data = { ...baseData(), sessions: [] };
  const futureTemplate = {
    id: 'template-WF',
    template: true,
    date: FUTURE,
    time: '09:00',
    name: 'Ayesha Khan',
    teacher: 'Sumaira',
    studentMark: '',
    teacherMark: '',
    reviewed: false,
  };
  const blocked = markSessionAttendance(data, futureTemplate, 'studentMark', 'Present');
  assert.equal(blocked.ok, false);
  assert.match(blocked.error, /not started/i);

  // Loading the scheduled class (no attendance) must still work.
  const created = markSessionAttendance(data, futureTemplate, 'notes', '');
  assert.equal(created.ok, true);
  assert.equal(created.session.studentMark, '');

  const conductedTemplate = toggleSessionConducted(data, futureTemplate);
  assert.equal(conductedTemplate.ok, false);

  // Conducted can never fabricate the two marks.
  const oneMark = session({ id: 'ONE', reviewed: false, teacherMark: '', conducted: false });
  const conducted = toggleSessionConducted({ ...baseData(), sessions: [oneMark] }, oneMark);
  assert.equal(conducted.ok, false);
  assert.match(conducted.error, /both student and teacher/i);

  // The record form cannot confirm a half-marked class either.
  const half = session({ id: 'HALF2', reviewed: false, teacherMark: '', conducted: false });
  const formConfirm = upsertRecord({ ...baseData(), sessions: [half] }, 'sessions', {
    ...half,
    _existing: 'HALF2',
    reviewed: true,
  });
  assert.equal(formConfirm.ok, false);
  console.log('ok - templates and forms cannot mark/confirm before or without attendance');
}

function testCoverupEligibilityToday() {
  assert.equal(isSessionDue({ date: TODAY, time: '10:00' }, TODAY, 9 * 60), false);
  assert.equal(isCoverupEligible({ ...session({ reviewed: false, conducted: false }), date: FUTURE }), false);
  console.log('ok - a class that has not started is not "missed" yet');
}

function testCoverupAnyDayWithoutBuffer() {
  let nextMonday = TODAY;
  while (weekdayOf(nextMonday) !== 'Monday') nextMonday = shiftDate(nextMonday, 1);
  const offDay = shiftDate(nextMonday, 1); // the student has no regular class that weekday

  const missed = session({
    id: 'M1',
    reviewed: false,
    studentMark: 'Absent',
    teacherMark: 'Present',
    conducted: false,
  });
  const data = {
    ...baseData(),
    students: [
      ...baseData().students,
      { id: 'ST2', name: 'Other Student', status: 'Enrolled', teacher: 'Sumaira', joined: '2025-01-01' },
    ],
    teachers: [
      {
        id: 'T1',
        name: 'Sumaira',
        status: 'Active',
        weeklyHours: { Monday: { from: '09:00', to: '11:00' } },
      },
    ],
    sessions: [missed],
    slots: [
      { id: 'W2', studentId: 'ST2', studentName: 'Other Student', teacher: 'Sumaira', weekday: 'Monday', time: '10:00', duration: 30, status: 'Active' },
    ],
  };
  const base = {
    studentId: 'ST1',
    teacher: 'Sumaira',
    makeupForDate: PAST,
    makeupForSessionId: 'M1',
  };

  // A coverup may be arranged on a day the student has no regular class.
  const anyDay = scheduleCoverupClass(data, { ...base, date: offDay, time: '10:00' });
  assert.equal(anyDay.ok, true, anyDay.error);

  // It may run back-to-back with a regular class (no 1-hour buffer), even at
  // the very end of the teacher's saved hours.
  const backToBack = scheduleCoverupClass(data, { ...base, date: nextMonday, time: '10:30' });
  assert.equal(backToBack.ok, true, backToBack.error);

  // The SYB Agent action follows the same rule.
  const viaAgent = executeAiAction(
    {
      action: 'schedule_coverup_class',
      studentName: 'Ayesha Khan',
      teacher: 'Sumaira',
      date: nextMonday,
      time: '10:30',
      makeupForDate: PAST,
      makeupForSessionId: 'M1',
    },
    data
  );
  assert.equal(viaAgent.ok, true, viaAgent.summary);

  // A real time overlap is still blocked.
  const overlap = scheduleCoverupClass(data, { ...base, date: nextMonday, time: '10:15' });
  assert.equal(overlap.ok, false);
  assert.match(overlap.error, /regular class/i);

  // Issues reports a real overlap but not a buffer-only coverup.
  const coverup = (id, time) => ({
    id,
    student: 'ST1',
    name: 'Ayesha Khan',
    type: 'Coverup',
    date: nextMonday,
    time,
    duration: 30,
    teacher: 'Sumaira',
    studentMark: '',
    teacherMark: '',
  });
  const bufferOnly = getScheduleConflicts({ ...data, sessions: [missed, coverup('CU30', '10:30')] });
  assert.equal(bufferOnly.some((c) => c.id === 'sess-slot-CU30-W2'), false);
  const realOverlap = getScheduleConflicts({ ...data, sessions: [missed, coverup('CU15', '10:15')] });
  assert.equal(realOverlap.some((c) => c.id === 'sess-slot-CU15-W2'), true);
  console.log('ok - coverups run on any day and back-to-back without the 1-hour buffer');
}

const tests = [
  testDueDates,
  testConfirmationLock,
  testUpsertReopenTwoStep,
  testReopenUnlocks,
  testConfirmRequiresMarks,
  testValidation,
  testDuplicateIds,
  testHalfMarkedStaysPending,
  testBulkGuards,
  testAgentGuards,
  testCoverupLinks,
  testSecondSlotVisible,
  testSummaries,
  testCoverupOverviewOrphan,
  testMergeProtectsReviewed,
  testImportSanitizing,
  testTeacherScoping,
  testStaleRow,
  testNewestSessionEditWins,
  testAuditTrail,
  testCoverupFollowsMissedDate,
  testSameDateLedgerPairing,
  testUnrelatedEditsKeepTheirBooking,
  testReviewedStudentCannotBeReassigned,
  testUnmarkedPastTemplatesInOverdue,
  testPendingIncludesPastTemplates,
  testPayoutIgnoresScheduledCoverups,
  testJoiningDateRespected,
  testTimeGuardHoles,
  testCoverupEligibilityToday,
  testCoverupAnyDayWithoutBuffer,
];

for (const test of tests) test();

console.log('\nAll attendance checks passed');
