// Self-test for per-day student class times (dayTimes): each weekday can run at
// its own time, synced into the weekly slots and future attendance rows.
// Run: node scripts/per-day-times-selftest.mjs
import assert from 'node:assert/strict';
import { shiftDate, todayISO } from '../src/lib/constants.js';
import { upsertRecord } from '../src/lib/syncEngine.js';

const TODAY = todayISO();
const weekdayOf = (date) => new Date(`${date}T12:00:00`).toLocaleDateString('en', { weekday: 'long' });

const nextDateFor = (dayName) => {
  for (let i = 1; i <= 14; i++) {
    const d = shiftDate(TODAY, i);
    if (weekdayOf(d) === dayName) return d;
  }
  throw new Error(`no upcoming ${dayName}`);
};

const MON = nextDateFor('Monday');
const TUE = nextDateFor('Tuesday');

let data = {
  students: [],
  teachers: [{ id: 'T1', name: 'Sumaira', status: 'Active' }],
  slots: [],
  sessions: [],
  demos: [],
  leads: [],
  intake: [],
  tasks: [],
  events: [],
  zoom: [],
  courses: [],
};

const res = upsertRecord(data, 'students', {
  name: 'Test Student',
  age: 10,
  course: 'Quran',
  teacher: 'Sumaira',
  days: 'Monday, Tuesday',
  time: '16:00',
  dayTimes: { Monday: '16:00', Tuesday: '21:00' },
  joined: TODAY,
  status: 'Enrolled',
  payment: 'Paid',
  fee: 3000,
  paymentAmount: 3000,
  plan: '2 days a week',
  email: 'test@example.com',
  contact: '03001234567',
});
assert.ok(res.ok, `student save failed: ${res.error || ''}`);
data = res.data;
const stu = data.students[0];

assert.equal(data.slots.find((sl) => sl.weekday === 'Monday')?.time, '16:00', 'Monday slot keeps its own time');
assert.equal(data.slots.find((sl) => sl.weekday === 'Tuesday')?.time, '21:00', 'Tuesday slot keeps its own time');
console.log('ok - per-day times are written into the weekly slots');

// Existing future attendance rows carry the shared time; an unrelated student
// edit must not flatten them back to it, and a coverup keeps its own time.
data.sessions = [
  { id: 'S-MON', student: stu.id, name: stu.name, teacher: 'Sumaira', type: 'Class', date: MON, time: '16:00', duration: 30, studentMark: '', teacherMark: '', conducted: false, reviewed: false, status: 'Scheduled' },
  { id: 'S-TUE', student: stu.id, name: stu.name, teacher: 'Sumaira', type: 'Class', date: TUE, time: '16:00', duration: 30, studentMark: '', teacherMark: '', conducted: false, reviewed: false, status: 'Scheduled' },
  { id: 'S-COVER', student: stu.id, name: stu.name, teacher: 'Sumaira', type: 'Coverup', date: MON, time: '12:00', duration: 30, studentMark: '', teacherMark: '', conducted: false, reviewed: false, status: 'Scheduled' },
];
const edited = upsertRecord(data, 'students', { ...stu, _existing: stu.id, id: stu.id, contact: '03007654321' });
assert.ok(edited.ok, `edit failed: ${edited.error || ''}`);
data = edited.data;
assert.equal(data.sessions.find((s) => s.id === 'S-MON')?.time, '16:00', 'Monday attendance row keeps 4 PM');
assert.equal(data.sessions.find((s) => s.id === 'S-TUE')?.time, '21:00', 'Tuesday attendance row keeps 9 PM');
assert.equal(data.sessions.find((s) => s.id === 'S-COVER')?.time, '12:00', 'coverup keeps its own time');
console.log('ok - future attendance rows follow each day time, coverup untouched');

// Changing one day changes only that day's slot and future row.
const res2 = upsertRecord(data, 'students', {
  ...stu,
  _existing: stu.id,
  id: stu.id,
  dayTimes: { Monday: '17:00', Tuesday: '21:00' },
});
assert.ok(res2.ok, `day change failed: ${res2.error || ''}`);
data = res2.data;
assert.equal(data.slots.find((sl) => sl.weekday === 'Monday')?.time, '17:00');
assert.equal(data.slots.find((sl) => sl.weekday === 'Tuesday')?.time, '21:00');
assert.equal(data.sessions.find((s) => s.id === 'S-MON')?.time, '17:00');
assert.equal(data.sessions.find((s) => s.id === 'S-TUE')?.time, '21:00');
console.log('ok - editing one day updates only that day everywhere');

// A per-day time that breaks the teacher's saved hours is rejected.
const withHours = {
  ...data,
  teachers: [{ id: 'T1', name: 'Sumaira', status: 'Active', weeklyHours: { Monday: { from: '15:00', to: '18:00' } } }],
};
const late = upsertRecord(withHours, 'students', {
  ...stu,
  _existing: stu.id,
  id: stu.id,
  dayTimes: { Monday: '22:00', Tuesday: '21:00' },
});
assert.ok(!late.ok, 'a per-day time outside the teacher hours must be blocked');
console.log('ok - per-day times are checked against teacher hours');

console.log('\nAll per-day time checks passed');
