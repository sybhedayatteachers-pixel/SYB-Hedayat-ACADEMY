// DEV ONLY - fixture data for the attendance module.
//
// These fixtures exist so every Attendance view state can be rendered without
// a backend while developing. They are never imported by production code paths:
// only the dev fixture adapter below uses them. Dates are frozen on purpose so
// screenshots and tests are deterministic.

import { shiftDate } from './helpers.js';

const DEV_TODAY = '2026-12-22';

const baseSession = (id, today, overrides = {}) => ({
  id,
  studentId: 'ST1',
  studentName: 'Ayesha Hurrain',
  type: 'Class',
  date: today,
  time: '18:30',
  durationMinutes: 30,
  teacherId: 'T1',
  teacherName: 'Sumaira',
  studentMark: '',
  teacherMark: '',
  conducted: undefined,
  reviewed: false,
  cancelled: false,
  template: false,
  makeupForDate: '',
  makeupForSessionId: '',
  notes: '',
  status: 'Recorded',
  bookingCheck: '',
  ...overrides,
});

export function createDevFixtures({ today = DEV_TODAY } = {}) {
  const past1 = shiftDate(today, -2); // 2026-12-20
  const past2 = shiftDate(today, -3); // 2026-12-19
  const past3 = shiftDate(today, -7); // 2026-12-15
  const past4 = shiftDate(today, -8); // 2026-12-14
  const missedA = '2026-12-12';
  const missedB = '2026-12-15';
  const missedC = '2026-12-07';
  const coverupDone = '2026-12-10';
  const coverupScheduled = '2026-12-18';
  const coverupMissed = '2026-12-17';

  const s = (id, overrides) => baseSession(id, today, overrides);

  const daySessions = [
    s('D1', {
      studentName: 'Ayesha Hurrain',
      time: '18:30',
      studentMark: 'Present',
      teacherMark: 'Present',
      conducted: true,
      reviewed: true,
      status: 'Recorded',
    }),
    s('D2', {
      studentId: 'ST2',
      studentName: 'Bilal Ahmed',
      time: '17:00',
      studentMark: 'Present',
      teacherMark: 'Present',
      conducted: true,
      status: 'Recorded',
    }),
    s('D3', {
      studentId: 'ST3',
      studentName: 'Hira Noor',
      teacherId: 'T2',
      teacherName: 'Ayesha Tariq',
      time: '19:00',
      studentMark: 'Absent',
      teacherMark: 'Present',
      conducted: false,
      status: 'Recorded',
    }),
    s('D4', {
      studentId: 'ST4',
      studentName: 'Usman Ali',
      type: 'Demo',
      time: '16:00',
      studentMark: 'Present',
      teacherMark: '',
      conducted: false,
      status: 'Recorded',
    }),
    s('D5', {
      studentId: 'ST5',
      studentName: 'Fatima Zahra',
      type: 'Coverup',
      teacherId: 'T2',
      teacherName: 'Ayesha Tariq',
      time: '20:00',
      studentMark: 'Present',
      teacherMark: 'Present',
      conducted: true,
      status: 'Recorded',
      makeupForDate: past3,
      makeupForSessionId: 'P3',
    }),
    s('D6', {
      studentId: 'ST6',
      studentName: 'Zainab Khan',
      time: '21:00',
      studentMark: 'Present',
      teacherMark: '',
      conducted: false,
      status: 'Recorded',
    }),
    s('D7', {
      studentId: 'ST7',
      studentName: 'Maryam Siddiqui',
      teacherId: 'T2',
      teacherName: 'Ayesha Tariq',
      time: '15:00',
      studentMark: 'Excused',
      teacherMark: 'Excused',
      conducted: false,
      status: 'Recorded',
    }),
  ];
  const dayTemplates = [
    s('TPL-DAY', {
      studentId: 'ST8',
      studentName: 'Omar Farooq',
      time: '23:00',
      template: true,
      status: 'Not created',
    }),
  ];

  const pastSessions = [
    s('P1', {
      date: past1,
      time: '18:30',
      studentMark: 'Present',
      teacherMark: '',
      conducted: false,
      status: 'Recorded',
    }),
    s('P2', {
      studentId: 'ST2',
      studentName: 'Bilal Ahmed',
      date: past2,
      time: '17:00',
      status: 'Pending',
    }),
    s('P3', {
      date: past3,
      time: '18:30',
      studentMark: 'Absent',
      teacherMark: 'Present',
      conducted: false,
      status: 'Recorded',
    }),
    s('P4', {
      studentId: 'ST3',
      studentName: 'Hira Noor',
      date: past4,
      template: true,
      time: '19:00',
      status: 'Not created',
    }),
    s('P5', {
      date: missedA,
      time: '18:30',
      studentMark: 'Excused',
      teacherMark: 'Present',
      conducted: false,
      status: 'Recorded',
    }),
    s('P6', {
      date: missedC,
      time: '18:30',
      studentMark: 'Absent',
      teacherMark: 'Present',
      conducted: false,
      status: 'Recorded',
    }),
  ];

  const coverupDoneSession = s('C1', {
    type: 'Coverup',
    date: coverupDone,
    time: '17:00',
    studentMark: 'Present',
    teacherMark: 'Present',
    conducted: true,
    makeupForDate: missedA,
    makeupForSessionId: 'P5',
    notes: 'Coverup for missed class on 2026-12-12',
  });
  const coverupScheduledSession = s('C2', {
    type: 'Coverup',
    date: coverupScheduled,
    time: '18:00',
    studentMark: '',
    teacherMark: '',
    makeupForDate: missedB,
    makeupForSessionId: 'P3',
    notes: 'Coverup for missed class on 2026-12-15',
  });
  const coverupMissedSession = s('C3', {
    type: 'Coverup',
    date: coverupMissed,
    time: '19:30',
    studentMark: 'Absent',
    teacherMark: 'Present',
    makeupForDate: missedC,
    makeupForSessionId: 'P6',
    notes: 'Coverup for missed class on 2026-12-07',
  });
  const bilalCoverupDone = s('C4', {
    studentId: 'ST2',
    studentName: 'Bilal Ahmed',
    type: 'Coverup',
    date: '2026-12-16',
    time: '17:00',
    studentMark: 'Present',
    teacherMark: 'Present',
    conducted: true,
    makeupForDate: '2026-12-09',
  });

  const sessionsByDate = {
    [today]: daySessions,
    [past1]: [pastSessions[0]],
    [past2]: [pastSessions[1]],
    [past3]: [pastSessions[2]],
    [missedA]: [pastSessions[4]],
    [missedC]: [pastSessions[5]],
    [coverupDone]: [coverupDoneSession],
    [coverupScheduled]: [coverupScheduledSession],
    [coverupMissed]: [coverupMissedSession],
    '2026-12-16': [bilalCoverupDone],
  };
  const templatesByDate = {
    [today]: dayTemplates,
    [past4]: [pastSessions[3]],
  };

  const students = [
    {
      id: 'ST1',
      name: 'Ayesha Hurrain',
      teacher: 'Sumaira',
      course: 'Quran Reading',
      status: 'Enrolled',
      summary: {
        present: 6,
        absent: 1,
        excused: 1,
        pendingCount: 2,
        attendanceRate: 75,
        coverupCompletedCount: 1,
        coverupScheduledCount: 1,
        needsCoverupCount: 2,
      },
    },
    {
      id: 'ST2',
      name: 'Bilal Ahmed',
      teacher: 'Sumaira',
      course: 'Hifz',
      status: 'Enrolled',
      summary: {
        present: 4,
        absent: 0,
        excused: 0,
        pendingCount: 1,
        attendanceRate: 100,
        coverupCompletedCount: 1,
        coverupScheduledCount: 0,
        needsCoverupCount: 0,
      },
    },
    {
      id: 'ST3',
      name: 'Hira Noor',
      teacher: 'Ayesha Tariq',
      course: 'Tajweed',
      status: 'Enrolled',
      summary: {
        present: 2,
        absent: 2,
        excused: 0,
        pendingCount: 3,
        attendanceRate: 50,
        coverupCompletedCount: 0,
        coverupScheduledCount: 0,
        needsCoverupCount: 3,
      },
    },
    {
      id: 'ST7',
      name: 'Maryam Siddiqui',
      teacher: 'Ayesha Tariq',
      course: 'Islamic Studies',
      status: 'Enrolled',
      summary: {
        present: 0,
        absent: 0,
        excused: 1,
        pendingCount: 0,
        attendanceRate: null,
        coverupCompletedCount: 0,
        coverupScheduledCount: 0,
        needsCoverupCount: 1,
      },
    },
  ];

  const teachers = [
    {
      id: 'T1',
      name: 'Sumaira',
      status: 'Active',
      summary: {
        students: [{ id: 'ST1' }, { id: 'ST2' }],
        slots: [{ id: 'SL1' }, { id: 'SL2' }, { id: 'SL3' }],
        conductedCount: 8,
        demosConducted: 2,
        punctualityRate: 86,
        teacherPresent: 6,
        teacherAbsent: 1,
        teacherExcused: 0,
        pendingCount: 2,
        todaySessions: [{ id: 'D1' }, { id: 'D2' }],
      },
    },
    {
      id: 'T2',
      name: 'Ayesha Tariq',
      status: 'Active',
      summary: {
        students: [{ id: 'ST3' }, { id: 'ST7' }],
        slots: [{ id: 'SL4' }, { id: 'SL5' }],
        conductedCount: 3,
        demosConducted: 0,
        punctualityRate: 50,
        teacherPresent: 2,
        teacherAbsent: 1,
        teacherExcused: 1,
        pendingCount: 1,
        todaySessions: [{ id: 'D3' }, { id: 'D7' }],
      },
    },
  ];

  const coverups = {
    counts: { needsCoverup: 2, scheduled: 1, completed: 2, total: 5 },
    needsCoverup: [
      { student: students[0], missedSession: pastSessions[0] },
      { student: students[2], missedSession: pastSessions[3] },
    ],
    scheduledCoverups: [{ student: students[0], coverupSession: coverupScheduledSession, missedSession: pastSessions[2] }],
    completedCoverups: [
      { student: students[0], coverupSession: coverupDoneSession, missedSession: pastSessions[4] },
      { student: students[1], coverupSession: bilalCoverupDone, missedSession: null },
    ],
  };

  // ---- Student attendance calendar (December 2026, Ayesha Hurrain) --------
  const calendarMonth = { year: 2026, monthIndex: 11 };
  const scheduledWeekdays = ['Monday', 'Wednesday'];
  const days = [];
  const dayOverrides = {
    2: { state: 'present', sessions: [s('CAL-2', { date: '2026-12-02' })] },
    7: { state: 'absent', sessions: [s('CAL-7', { date: '2026-12-07', studentMark: 'Absent', teacherMark: 'Present' })] },
    9: { state: 'excused', sessions: [s('CAL-9', { date: '2026-12-09', studentMark: 'Excused', teacherMark: 'Present' })] },
    10: {
      state: 'coverup-done',
      hasCoverup: true,
      sessions: [
        s('CAL-10', {
          date: coverupDone,
          type: 'Coverup',
          time: '17:00',
          studentMark: 'Present',
          teacherMark: 'Present',
          conducted: true,
          makeupForDate: missedA,
        }),
      ],
    },
    12: { state: 'excused', coveredBy: coverupDoneSession, sessions: [pastSessions[4]] },
    14: { state: 'unmarked', sessions: [s('CAL-14', { date: past4 })] },
    15: { state: 'absent', coveredBy: coverupScheduledSession, sessions: [pastSessions[2]] },
    17: {
      state: 'coverup-missed',
      hasCoverup: true,
      sessions: [coverupMissedSession],
    },
    18: { state: 'coverup-scheduled', hasCoverup: true, sessions: [coverupScheduledSession] },
    20: { state: 'unmarked', sessions: [pastSessions[0]] },
    21: { state: 'present', sessions: [s('CAL-21', { date: '2026-12-21' })] },
    23: { state: 'scheduled', sessions: [s('CAL-23', { date: '2026-12-23', template: true })] },
    28: { state: 'scheduled', sessions: [s('CAL-28', { date: '2026-12-28', template: true })] },
    30: { state: 'scheduled', sessions: [s('CAL-30', { date: '2026-12-30', template: true })] },
  };
  for (let dayNum = 1; dayNum <= 31; dayNum += 1) {
    const date = `2026-12-${String(dayNum).padStart(2, '0')}`;
    const base = {
      dayNum,
      date,
      weekday: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][
        (new Date(`${date}T12:00:00`).getDay() + 6) % 7
      ],
      isToday: date === today,
      isPast: date < today,
      isActive: false,
      state: 'disabled',
      hasCoverup: false,
      coveredBy: null,
      sessions: [],
    };
    days.push({ ...base, ...(dayOverrides[dayNum] || {}) });
  }

  const calendar = {
    ...calendarMonth,
    monthLabel: 'December 2026',
    leadingBlanks: 1,
    days,
    scheduledWeekdays,
    summary: {
      present: 2,
      absent: 1,
      excused: 1,
      coverups: 3,
      coverupsDone: 1,
      pending: 4,
      coveredMissed: 2,
      needsCoverup: 2,
    },
    coverupLedger: {
      missedItems: [
        { session: pastSessions[4], coverup: coverupDoneSession, status: 'Covered' },
        { session: pastSessions[2], coverup: coverupScheduledSession, status: 'Coverup Scheduled' },
        { session: pastSessions[0], coverup: null, status: 'Needs Coverup' },
        { session: pastSessions[5], coverup: coverupMissedSession, status: 'Needs Coverup' },
      ],
      coverupSessions: [coverupDoneSession, coverupScheduledSession, coverupMissedSession],
      coverupByMissedDate: {
        [missedA]: coverupDoneSession,
        [missedB]: coverupScheduledSession,
      },
      missedByCoverupId: {
        C1: pastSessions[4],
        C2: pastSessions[2],
        C3: pastSessions[5],
      },
      needsCoverupCount: 2,
      scheduledCoverupCount: 1,
      completedCoverupCount: 1,
    },
  };

  return {
    devOnly: true,
    today,
    sessionsByDate,
    templatesByDate,
    students,
    teachers,
    coverups,
    calendars: { ST1: calendar },
    availability: ({ teacher, date, time } = {}) => {
      if (teacher === 'Ayesha Tariq' && time === '21:30') {
        return {
          available: false,
          label: 'Conflict: Ayesha Tariq already has a class at 9 PM',
          conflicts: [
            {
              kind: 'Regular Class',
              label: 'Hira Noor',
              time: '21:00',
              end: '21:30',
            },
          ],
          outsideHours: [],
          hoursViolation: null,
        };
      }
      if (teacher === 'Sumaira' && date === '2026-12-25') {
        return {
          available: false,
          label: 'Outside working hours: Sumaira is off on Friday',
          conflicts: [],
          outsideHours: [{ kind: 'Teacher Hours', weekday: 'Friday', date, time }],
          hoursViolation: 'Sumaira is off on Friday',
        };
      }
      return { available: true, label: 'Available', conflicts: [], outsideHours: [], hoursViolation: null };
    },
  };
}

const clone = (value) => JSON.parse(JSON.stringify(value));

/**
 * DEV ONLY - in-memory adapter over the fixtures above, so every view and write
 * flow can be exercised without a backend. Never use in production.
 */
export function createFixtureAdapter(fixtures = createDevFixtures()) {
  // Functions cannot survive the JSON clone, so keep availability aside.
  const { availability, ...cloneable } = fixtures;
  const state = clone(cloneable);
  state.availability = availability || (() => ({ available: true, label: 'Available' }));
  const byId = new Map();
  const index = (rows) => {
    for (const row of rows || []) if (row?.id) byId.set(row.id, row);
  };
  Object.values(state.sessionsByDate).forEach(index);
  Object.values(state.templatesByDate).forEach(index);
  index(state.coverups.needsCoverup.map((item) => item.missedSession));
  index(state.coverups.scheduledCoverups.flatMap((item) => [item.coverupSession, item.missedSession]));
  index(state.coverups.completedCoverups.flatMap((item) => [item.coverupSession, item.missedSession]));
  for (const calendar of Object.values(state.calendars)) {
    for (const day of calendar.days) index(day.sessions);
  }

  const copy = (row) => (row ? { ...row } : null);
  const find = (id) => {
    const row = byId.get(id);
    if (!row) throw new Error('That class could not be found. Refresh the page and try again.');
    return row;
  };
  const update = (id, patch) => {
    const row = find(id);
    Object.assign(row, patch);
    return copy(row);
  };

  return {
    devOnly: true,

    getDay(date) {
      const sessions = (state.sessionsByDate[date] || []).filter((row) => !row.cancelled);
      const templates = (state.templatesByDate[date] || []).filter((row) => !row.cancelled);
      return { date, sessions: sessions.map(copy), scheduledTemplates: templates.map(copy) };
    },

    getOverdue(today) {
      const rows = [...byId.values()]
        .filter(
          (row) =>
            row.date &&
            row.date < today &&
            !row.cancelled &&
            (!row.studentMark || (row.type !== 'Demo' && !row.teacherMark))
        )
        .sort((a, b) => b.date.localeCompare(a.date) || (a.time || '').localeCompare(b.time || ''));
      return { items: rows.map(copy) };
    },

    getCoverups() {
      return clone(state.coverups);
    },

    getStudents({ search = '', teacher = '' } = {}) {
      const query = String(search || '').trim().toLowerCase();
      const matches = (row) =>
        (!teacher || teacher === 'All' || row.teacher === teacher) &&
        (!query || [row.name, row.course, row.teacher].some((value) => String(value || '').toLowerCase().includes(query)));
      return { items: clone(state.students.filter(matches)) };
    },

    getTeachers({ search = '', teacher = '' } = {}) {
      const query = String(search || '').trim().toLowerCase();
      const matches = (row) =>
        (!teacher || teacher === 'All' || row.name === teacher) &&
        (!query || [row.name, row.status].some((value) => String(value || '').toLowerCase().includes(query)));
      return { items: clone(state.teachers.filter(matches)) };
    },

    getStudentCalendar({ studentId }) {
      const calendar = state.calendars[studentId];
      if (!calendar) throw new Error('That student could not be found.');
      return clone(calendar);
    },

    checkTeacherAvailability(params) {
      return state.availability(params);
    },

    markSession({ id, field, value }) {
      const row = find(id);
      const patch = { [field]: value };
      if (row.type !== 'Demo') {
        patch.conducted =
          (field === 'studentMark' ? value : row.studentMark) === 'Present' &&
          (field === 'teacherMark' ? value : row.teacherMark) === 'Present';
      }
      return update(id, patch);
    },

    setConducted({ id, conducted }) {
      return update(id, { conducted: Boolean(conducted) });
    },

    setReviewed({ id, reviewed }) {
      return update(id, { reviewed: Boolean(reviewed) });
    },

    markAllPresent({ date, teacherId = '' }) {
      const rows = (state.sessionsByDate[date] || []).filter(
        (row) => !row.reviewed && (!teacherId || row.teacherName === teacherId)
      );
      for (const row of rows) {
        row.studentMark = 'Present';
        row.teacherMark = 'Present';
        row.conducted = true;
      }
      return { date, updatedCount: rows.length };
    },

    materializeDay(date) {
      const templates = state.templatesByDate[date] || [];
      state.templatesByDate[date] = [];
      for (const template of templates) {
        template.template = false;
        state.sessionsByDate[date] = [...(state.sessionsByDate[date] || []), template];
      }
      return { date, createdCount: templates.length };
    },

    scheduleCoverup(payload) {
      const id = `CU-${(state.sessionsByDate[payload.date] || []).length + 1}-${Date.now() % 10000}`;
      const row = {
        ...baseSession(id, state.today, {
          type: 'Coverup',
          date: payload.date,
          time: payload.time,
          teacherName: payload.teacher,
          makeupForDate: payload.makeupForDate || '',
          makeupForSessionId: payload.makeupForSessionId || '',
          notes: payload.notes || '',
        }),
      };
      state.sessionsByDate[payload.date] = [...(state.sessionsByDate[payload.date] || []), row];
      byId.set(id, row);
      return copy(row);
    },

    createSession(payload) {
      const id = payload.id || `NEW-${Date.now() % 100000}`;
      const row = { ...baseSession(id, state.today), ...payload };
      state.sessionsByDate[row.date] = [...(state.sessionsByDate[row.date] || []), row];
      byId.set(id, row);
      return copy(row);
    },

    updateSession({ id, patch }) {
      return update(id, patch);
    },
  };
}
