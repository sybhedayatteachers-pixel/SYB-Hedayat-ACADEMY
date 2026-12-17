// Self-test for the confirmed-attendance lock and cross-view guards.
// Run: node scripts/attendance-lock-selftest.mjs
import assert from 'node:assert/strict';
import {
  markAllPresentForDate,
  markSessionAttendance,
  toggleSessionConducted,
  toggleSessionReviewed,
  upsertRecord,
} from '../src/lib/syncEngine.js';
import { executeAiAction } from '../src/lib/aiEngine.js';

const DATE = '2026-12-17';

const session = (overrides = {}) => ({
  id: 'S1',
  student: 'ST1',
  name: 'Ayesha Khan',
  teacher: 'Sumaira',
  type: 'Class',
  date: DATE,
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
  students: [{ id: 'ST1', name: 'Ayesha Khan', status: 'Enrolled', teacher: 'Sumaira' }],
  teachers: [{ id: 'T1', name: 'Sumaira', status: 'Active' }],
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

// Direct attendance handlers refuse to overwrite a confirmed class.
{
  const data = baseData();
  const res = markSessionAttendance(data, data.sessions[0], 'studentMark', 'Absent');
  assert.equal(res.ok, false);
  assert.equal(res.data.sessions[0].studentMark, 'Present');
  console.log('ok - confirmed marks cannot be overwritten');

  const cond = toggleSessionConducted(data, data.sessions[0]);
  assert.equal(cond.ok, false);
  assert.equal(cond.data.sessions[0].conducted, true);
  console.log('ok - confirmed Conducted state cannot be toggled');
}

// Record forms / AI update_record go through upsertRecord and are locked too.
{
  const data = baseData();
  const res = upsertRecord(data, 'sessions', { ...data.sessions[0], _existing: 'S1', studentMark: 'Absent' });
  assert.equal(res.ok, false);
  assert.match(res.error, /confirmed and locked/i);
  const reopen = upsertRecord(data, 'sessions', {
    ...data.sessions[0],
    _existing: 'S1',
    reviewed: false,
    studentMark: 'Absent',
  });
  assert.equal(reopen.ok, true);
  assert.equal(reopen.record.reviewed, false);
  assert.equal(reopen.record.studentMark, 'Absent');
  console.log('ok - upsertRecord blocks edits but allows an explicit reopen+edit');
}

// Reopening via the Confirm button unlocks the class again.
{
  const data = baseData();
  const reopened = toggleSessionReviewed(data, data.sessions[0]);
  assert.equal(reopened.session.reviewed, false);
  const marked = markSessionAttendance(reopened.data, reopened.data.sessions[0], 'teacherMark', 'Excused');
  assert.equal(marked.ok, true);
  assert.equal(marked.data.sessions[0].teacherMark, 'Excused');
  console.log('ok - Reopen unlocks the attendance controls');
}

// Bulk "mark all present" never rewrites confirmed classes.
{
  const data = baseData();
  data.sessions.push(session({ id: 'S2', reviewed: false, studentMark: '', teacherMark: '' }));
  const res = markAllPresentForDate(data, DATE);
  assert.equal(res.updatedCount, 1);
  assert.equal(res.data.sessions.find((s) => s.id === 'S1').studentMark, 'Present');
  assert.equal(res.data.sessions.find((s) => s.id === 'S2').studentMark, 'Present');
  console.log('ok - bulk mark-all-present skips confirmed classes');
}

// SYB Agent mark_attendance follows the same lock.
{
  const data = baseData();
  const blocked = executeAiAction(
    { action: 'mark_attendance', sessionId: 'S1', date: DATE, studentMark: 'Absent' },
    data
  );
  assert.equal(blocked.ok, false);
  const applied = executeAiAction(
    { action: 'mark_attendance', sessionId: 'S1', date: DATE, studentMark: 'Absent', reviewed: false },
    data
  );
  assert.equal(applied.ok, true);
  assert.equal(applied.data.sessions[0].studentMark, 'Absent');
  assert.equal(applied.data.sessions[0].reviewed, false);
  console.log('ok - SYB Agent cannot edit confirmed attendance without reopening it');
}

console.log('\nAll attendance-lock checks passed');
