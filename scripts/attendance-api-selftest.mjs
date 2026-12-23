// Tests for the attendance API client and its adapters
// (src/attendance/api.js + src/attendance/fixtures.js).
// Run: node scripts/attendance-api-selftest.mjs
import assert from 'node:assert/strict';
import {
  AttendanceApiError,
  createAcademyAdapter,
  createAttendanceApi,
  createRestAdapter,
} from '../src/attendance/api.js';
import { createDevFixtures, createFixtureAdapter } from '../src/attendance/fixtures.js';

let passed = 0;
const failures = [];

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
  } catch (error) {
    failures.push({ name, error });
  }
}

const jsonResponse = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

const main = async () => {
  // -------------------------------------------------------------------------
  // Client wiring
  // -------------------------------------------------------------------------
  await test('the client refuses to exist without an adapter', () => {
    assert.throws(() => createAttendanceApi({}), AttendanceApiError);
  });

  // -------------------------------------------------------------------------
  // Dev fixture adapter (every view state)
  // -------------------------------------------------------------------------
  const fixtureApi = createAttendanceApi({ adapter: createFixtureAdapter() });

  await test('fixtures: day view has sessions, a template and every mark state', async () => {
    const day = await fixtureApi.getDay('2026-12-22');
    assert.equal(day.date, '2026-12-22');
    assert.equal(day.sessions.length, 7);
    assert.equal(day.scheduledTemplates.length, 1);
    const states = new Set(day.sessions.map((row) => `${row.type}:${row.studentMark}:${row.teacherMark}`));
    assert.ok(states.has('Class:Present:Present'));
    assert.ok(states.has('Class:Absent:Present'));
    assert.ok(states.has('Class:Excused:Excused'));
    assert.ok(states.has('Class:Present:'));
    assert.ok(states.has('Demo:Present:'));
    assert.ok(states.has('Coverup:Present:Present'));
  });

  await test('fixtures: marking a session updates it everywhere', async () => {
    const updated = await fixtureApi.markSession('D6', 'teacherMark', 'Present');
    assert.equal(updated.teacherMark, 'Present');
    const day = await fixtureApi.getDay('2026-12-22');
    assert.equal(day.sessions.find((row) => row.id === 'D6').teacherMark, 'Present');
  });

  await test('fixtures: confirm and conducted writes', async () => {
    assert.equal((await fixtureApi.setReviewed('D2', true)).reviewed, true);
    assert.equal((await fixtureApi.setConducted('D3', false)).conducted, false);
  });

  await test('fixtures: coverups view has all three groups', async () => {
    const coverups = await fixtureApi.getCoverups();
    assert.equal(coverups.counts.needsCoverup, 2);
    assert.equal(coverups.counts.scheduled, 1);
    assert.equal(coverups.counts.completed, 2);
    assert.equal(coverups.needsCoverup.length, 2);
    assert.equal(coverups.scheduledCoverups[0].coverupSession.type, 'Coverup');
  });

  await test('fixtures: overdue includes saved unmarked classes and never-recorded templates', async () => {
    const overdue = await fixtureApi.getOverdue('2026-12-22');
    assert.ok(overdue.items.some((row) => row.id === 'P1'));
    assert.ok(overdue.items.some((row) => row.id === 'P4' && row.template));
    assert.ok(overdue.items.every((row) => row.date < '2026-12-22'));
  });

  await test('fixtures: student summary and teacher summary', async () => {
    assert.equal((await fixtureApi.getStudents({ search: 'Ayesha' })).items.length >= 1, true);
    const teachers = await fixtureApi.getTeachers();
    assert.equal(teachers.items[0].summary.punctualityRate, 86);
  });

  await test('fixtures: calendar covers every cell state', async () => {
    const calendar = await fixtureApi.getStudentCalendar({ studentId: 'ST1', year: 2026, month: 11 });
    assert.equal(calendar.days.length, 31);
    const states = new Set(calendar.days.map((day) => day.state));
    for (const expected of [
      'present',
      'absent',
      'excused',
      'unmarked',
      'scheduled',
      'coverup-done',
      'coverup-scheduled',
      'coverup-missed',
      'disabled',
    ]) {
      assert.ok(states.has(expected), `missing calendar state: ${expected}`);
    }
    assert.equal(calendar.summary.needsCoverup, 2);
  });

  await test('fixtures: availability reports free and conflicting teachers', async () => {
    assert.equal(
      (await fixtureApi.checkTeacherAvailability({ teacher: 'Sumaira', date: '2026-12-22', time: '18:30' })).available,
      true
    );
    const blocked = await fixtureApi.checkTeacherAvailability({
      teacher: 'Ayesha Tariq',
      date: '2026-12-22',
      time: '21:30',
    });
    assert.equal(blocked.available, false);
    assert.match(blocked.label, /Conflict/);
    assert.equal(blocked.conflicts.length, 1);
  });

  await test('fixtures: mark all present and materialize day', async () => {
    const result = await fixtureApi.markAllPresent({ date: '2026-12-22' });
    assert.ok(result.updatedCount > 0);
    const materialized = await fixtureApi.materializeDay('2026-12-22');
    assert.equal(materialized.createdCount, 1);
  });

  // -------------------------------------------------------------------------
  // REST adapter (the PHP contract)
  // -------------------------------------------------------------------------
  const calls = [];
  const fakeFetch = async (url, options = {}) => {
    calls.push({ url, options });
    if (url.includes('/day')) {
      return jsonResponse({ ok: true, data: { date: '2026-12-22', sessions: [], scheduledTemplates: [] } });
    }
    if (url.includes('/session/S1/mark')) {
      return jsonResponse({ ok: true, data: { id: 'S1', studentMark: 'Present' } });
    }
    return jsonResponse({ ok: false, error: 'Not allowed.', message: 'Not allowed.' }, 403);
  };
  const rest = createAttendanceApi({
    adapter: createRestAdapter({ baseUrl: 'https://api.example.test/attendance/', fetchImpl: fakeFetch }),
  });

  await test('REST: day read uses GET with the date query', async () => {
    const day = await rest.getDay('2026-12-22');
    assert.equal(day.date, '2026-12-22');
    const call = calls.at(-1);
    assert.equal(call.url, 'https://api.example.test/attendance/day?date=2026-12-22');
    assert.equal(call.options.method, 'GET');
  });

  await test('REST: marks PATCH the session with a JSON body', async () => {
    const updated = await rest.markSession('S1', 'studentMark', 'Present');
    assert.equal(updated.studentMark, 'Present');
    const call = calls.at(-1);
    assert.equal(call.url, 'https://api.example.test/attendance/session/S1/mark');
    assert.equal(call.options.method, 'PATCH');
    assert.deepEqual(JSON.parse(call.options.body), { field: 'studentMark', value: 'Present' });
  });

  await test('REST: query values are encoded', async () => {
    await rest.getStudents({ search: 'Ali Raza', teacher: 'Sumaira' }).catch(() => {});
    const call = calls.at(-1);
    assert.ok(call.url.includes('search=Ali%20Raza'));
    assert.ok(call.url.includes('teacher=Sumaira'));
  });

  await test('REST: an error envelope throws the server message', async () => {
    await assert.rejects(
      () => rest.setReviewed('BAD', true),
      (error) => error instanceof AttendanceApiError && error.status === 403 && /Not allowed/.test(error.message)
    );
  });

  // -------------------------------------------------------------------------
  // Academy adapter (this app's data layer)
  // -------------------------------------------------------------------------
  let data = {
    students: [
      { id: 'ST1', name: 'Ayesha Hurrain', status: 'Enrolled', joined: '2019-01-01', teacher: 'Sumaira' },
    ],
    teachers: [{ id: 'T1', name: 'Sumaira', status: 'Active' }],
    sessions: [
      {
        id: 'S1',
        student: 'ST1',
        name: 'Ayesha Hurrain',
        teacher: 'Sumaira',
        type: 'Class',
        date: '2020-01-06',
        time: '18:30',
        duration: 30,
        studentMark: '',
        teacherMark: '',
        reviewed: false,
      },
    ],
    slots: [],
    demos: [],
    leads: [],
    intake: [],
    tasks: [],
    events: [],
    zoom: [],
  };
  let commits = 0;
  const academyApi = createAttendanceApi({
    adapter: createAcademyAdapter({
      getData: () => data,
      commit: (next) => {
        data = next;
        commits += 1;
      },
    }),
  });

  await test('academy adapter requires its store functions', () => {
    assert.throws(() => createAcademyAdapter({}), AttendanceApiError);
  });

  await test('academy: day read maps rows to the contract shape', async () => {
    const day = await academyApi.getDay('2020-01-06');
    assert.equal(day.sessions.length, 1);
    assert.equal(day.sessions[0].studentName, 'Ayesha Hurrain');
    assert.equal(day.sessions[0].time, '18:30');
  });

  await test('academy: marking commits the synced data', async () => {
    const marked = await academyApi.markSession('S1', 'studentMark', 'Present');
    assert.equal(marked.studentMark, 'Present');
    assert.equal(commits, 1);
    assert.equal(data.sessions[0].studentMark, 'Present');
  });

  await test('academy: confirming too early is refused with a reason', async () => {
    await assert.rejects(
      () => academyApi.setReviewed('S1', true),
      (error) => error instanceof AttendanceApiError && /Mark both student and teacher/.test(error.message)
    );
  });

  await test('academy: confirmed attendance is locked for later marks', async () => {
    await academyApi.markSession('S1', 'teacherMark', 'Present');
    const confirmed = await academyApi.setReviewed('S1', true);
    assert.equal(confirmed.reviewed, true);
    await assert.rejects(
      () => academyApi.markSession('S1', 'studentMark', 'Absent'),
      (error) => error instanceof AttendanceApiError && /confirmed and locked/.test(error.message)
    );
  });

  await test('academy: unknown session ids fail clearly', async () => {
    await assert.rejects(
      () => academyApi.markSession('missing', 'studentMark', 'Present'),
      (error) => error instanceof AttendanceApiError && /could not be found/.test(error.message)
    );
  });

  // -------------------------------------------------------------------------

  if (failures.length) {
    console.error(`\nAttendance API: ${passed} passed, ${failures.length} failed\n`);
    for (const { name, error } of failures) {
      console.error(`✗ ${name}`);
      console.error(`  ${error.message}`);
    }
    process.exit(1);
  }
  console.log(`Attendance API: ${passed} checks passed ✓`);
};

main();
