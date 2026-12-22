// Self-test for demo <-> student field sync (no database needed).
// Run: node scripts/demo-student-sync-selftest.mjs
import assert from 'node:assert/strict';
import { upsertRecord, enrollStudentFromDemo } from '../src/lib/syncEngine.js';
import { aiDataSnapshot, executeAiAction } from '../src/lib/aiEngine.js';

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

const makeDemo = (overrides = {}) => ({
  id: 'D1',
  name: 'Ayesha Khan',
  date: '2026-12-01',
  time: '18:00',
  end: '18:30',
  status: 'Successful',
  enrollment: 'Enrolled',
  contact: '03001234567',
  course: 'Quran',
  teacher: 'Tutor Zara',
  backup1: 'Tutor Zara',
  response1: 'Confirmed',
  source: 'Instagram',
  payment: 'Paid',
  fee: '3000',
  paymentAmount: '3000',
  currency: 'PKR',
  ...overrides,
});

const makeStudent = (overrides = {}) => ({
  id: 'P1',
  name: 'Ayesha Khan',
  status: 'Enrolled',
  sourceDemoId: 'D1',
  joined: '2026-12-01',
  contact: '03001234567',
  course: 'Quran',
  teacher: 'Tutor Zara',
  plan: '2 days a week',
  days: 'Monday',
  time: '18:00',
  payment: 'Paid',
  fee: '3000',
  paymentAmount: '3000',
  currency: 'PKR',
  ...overrides,
});

// 1. Editing the student mirrors shared fields onto the linked demo while the
// demo keeps its own date/time/status/enrollment/response/backup/source.
{
  const data = { ...baseData(), demos: [makeDemo()], students: [makeStudent()] };
  const res = upsertRecord(data, 'students', {
    ...makeStudent(),
    _existing: 'P1',
    course: 'Quran Reading',
    teacher: 'Tutor Sumaira',
    plan: '3 days a week',
    days: 'Monday, Wednesday',
    fee: '4000',
    paymentAmount: '4000',
    email: 'ayesha@example.com',
    age: '12',
    parent: 'Mr Khan',
    notes: 'Prefers evening classes',
  });
  assert.equal(res.ok, true, res.error);
  const demo = res.data.demos.find((d) => d.id === 'D1');
  assert.equal(demo.course, 'Quran Reading');
  assert.equal(demo.teacher, 'Tutor Sumaira');
  assert.equal(demo.plan, '3 days a week');
  assert.equal(demo.days, 'Monday, Wednesday');
  assert.equal(demo.fee, '4000');
  assert.equal(demo.paymentAmount, '4000');
  assert.equal(demo.email, 'ayesha@example.com');
  assert.equal(demo.age, '12');
  assert.equal(demo.parent, 'Mr Khan');
  assert.equal(demo.notes, 'Prefers evening classes');
  // Demo-only fields untouched
  assert.equal(demo.date, '2026-12-01');
  assert.equal(demo.time, '18:00');
  assert.equal(demo.status, 'Successful');
  assert.equal(demo.enrollment, 'Enrolled');
  assert.equal(demo.backup1, 'Tutor Zara');
  assert.equal(demo.response1, 'Confirmed');
  assert.equal(demo.source, 'Instagram');
  console.log('ok - student edit mirrors shared fields onto the linked demo');
}

// 2. The link also works by the same name when sourceDemoId is missing
// (older records), and unrelated demos are never touched.
{
  const data = {
    ...baseData(),
    demos: [makeDemo(), makeDemo({ id: 'D2', name: 'Bilal Ahmed' })],
    students: [makeStudent({ sourceDemoId: '' })],
  };
  const res = upsertRecord(data, 'students', {
    ...makeStudent({ sourceDemoId: '' }),
    _existing: 'P1',
    age: '13',
  });
  assert.equal(res.ok, true, res.error);
  assert.equal(res.data.demos.find((d) => d.id === 'D1').age, '13');
  assert.equal(res.data.demos.find((d) => d.id === 'D2').age, undefined);
  console.log('ok - name-linked demo syncs, unrelated demo stays untouched');
}

// 3. Clearing a field on the student clears it on the demo too.
{
  const data = {
    ...baseData(),
    demos: [makeDemo({ email: 'old@example.com' })],
    students: [makeStudent({ email: 'old@example.com' })],
  };
  const res = upsertRecord(data, 'students', {
    ...makeStudent({ email: 'old@example.com' }),
    _existing: 'P1',
    email: '',
  });
  assert.equal(res.ok, true, res.error);
  assert.equal(res.data.demos.find((d) => d.id === 'D1').email, '');
  console.log('ok - clearing a student field clears the demo field');
}

// 4. Follow-up -> Enrolled still promotes the demo, but a cancelled demo keeps
// its status while its shared fields stay in sync.
{
  const data = {
    ...baseData(),
    demos: [
      makeDemo({ status: 'Done', enrollment: 'Follow-up' }),
      makeDemo({ id: 'D2', name: 'Bilal Ahmed', status: 'Cancelled', enrollment: 'Not enrolled' }),
    ],
    students: [],
  };
  const stu = makeStudent({ sourceDemoId: 'D1', status: 'Follow-up' });
  data.students = [stu];
  const res = upsertRecord(data, 'students', {
    ...stu,
    _existing: 'P1',
    status: 'Enrolled',
    payment: 'Paid',
  });
  assert.equal(res.ok, true, res.error);
  const promoted = res.data.demos.find((d) => d.id === 'D1');
  assert.equal(promoted.status, 'Successful');
  assert.equal(promoted.enrollment, 'Enrolled');
  const cancelled = res.data.demos.find((d) => d.id === 'D2');
  assert.equal(cancelled.status, 'Cancelled');
  assert.equal(cancelled.enrollment, 'Not enrolled');
  console.log('ok - promotion updates the linked demo, cancelled demo keeps its status');
}

// 5. A demo already claimed by another student is not overwritten just
// because the two students share a name.
{
  const data = {
    ...baseData(),
    demos: [makeDemo({ id: 'D9', name: 'Ayesha Khan', course: 'Hifz' })],
    students: [
      makeStudent({ id: 'P1', sourceDemoId: '', name: 'Ayesha Khan' }),
      makeStudent({ id: 'P2', name: 'Ayesha Khan', sourceDemoId: 'D9' }),
    ],
  };
  const res = upsertRecord(data, 'students', {
    ...makeStudent({ id: 'P1', sourceDemoId: '', name: 'Ayesha Khan' }),
    _existing: 'P1',
    course: 'Tajweed',
  });
  assert.equal(res.ok, true, res.error);
  assert.equal(res.data.demos.find((d) => d.id === 'D9').course, 'Hifz');
  console.log('ok - demo claimed by another student is not clobbered');
}

// 6. Demo -> student phone correction still flows (existing behaviour).
{
  const data = { ...baseData(), demos: [makeDemo()], students: [makeStudent()] };
  const res = upsertRecord(data, 'demos', {
    ...makeDemo(),
    _existing: 'D1',
    contact: '03119998887',
  });
  assert.equal(res.ok, true, res.error);
  assert.equal(res.data.students.find((s) => s.id === 'P1').contact, '03119998887');
  console.log('ok - corrected demo phone reaches the student');
}

// 7. Enrolling a demo creates the student link and later student edits keep
// the demo updated.
{
  const data = {
    ...baseData(),
    demos: [makeDemo({ status: 'Done', enrollment: 'Pending', payment: 'Paid', fee: '3000', paymentAmount: '3000' })],
  };
  const res = enrollStudentFromDemo(data, 'D1');
  assert.equal(res.ok, true, res.error);
  const student = res.data.students[0];
  assert.equal(student.sourceDemoId, 'D1');
  const edit = upsertRecord(res.data, 'students', {
    ...student,
    _existing: student.id,
    teacher: 'Tutor Sumaira',
    fee: '4500',
    paymentAmount: '4500',
  });
  assert.equal(edit.ok, true, edit.error);
  const demo = edit.data.demos.find((d) => d.id === 'D1');
  assert.equal(demo.teacher, 'Tutor Sumaira');
  assert.equal(demo.fee, '4500');
  assert.equal(demo.paymentAmount, '4500');
  console.log('ok - enrolled student keeps its demo in sync afterwards');
}

// 8. SYB Agent: update_record on the student updates the demo, and the
// snapshot exposes the link both ways.
{
  const data = { ...baseData(), demos: [makeDemo()], students: [makeStudent()] };
  const exec = executeAiAction(
    { action: 'update_record', table: 'students', id: 'P1', patch: { course: 'Tajweed', age: '14' } },
    data
  );
  assert.equal(exec.ok, true, exec.summary);
  const demo = exec.data.demos.find((d) => d.id === 'D1');
  assert.equal(demo.course, 'Tajweed');
  assert.equal(demo.age, '14');

  const snap = aiDataSnapshot(exec.data, {});
  assert.equal(snap.students.find((s) => s.id === 'P1').sourceDemoId, 'D1');
  assert.equal(snap.demos.find((d) => d.id === 'D1').linkedStudent, 'Ayesha Khan');
  console.log('ok - AI update_record syncs the demo and the snapshot shows the link');
}

console.log('demo-student-sync-selftest passed');
