// Attendance domain helpers - pure functions only.
//
// No React, no app state, no side effects: every function takes its inputs and
// returns a value, which is what makes the whole module unit-testable
// (scripts/attendance-helpers-selftest.mjs). Dates are always YYYY-MM-DD and
// times are academy time (Asia/Karachi / PKT); values are only formatted at
// render time.
//
// The app's session rows are the source data, and their fields are read
// tolerantly: `student`/`name` for the student, `teacher` for the teacher,
// `duration` for the class length.

export const ACADEMY_TIMEZONE = 'Asia/Karachi';
export const MARKS = Object.freeze(['Present', 'Absent', 'Excused']);
export const MARK_SET = new Set(MARKS);
export const WEEKDAYS = Object.freeze([
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
]);
export const SHORT_WEEKDAYS = Object.freeze(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);

const pad2 = (n) => String(n).padStart(2, '0');

export const isMark = (value) => MARK_SET.has(value);

export const sessionType = (session) => session?.type || 'Class';
export const isDemo = (session) => sessionType(session) === 'Demo';
export const isCoverup = (session) => sessionType(session) === 'Coverup';

export const sessionStudentName = (session) =>
  session?.studentName || session?.name || session?.student || 'Student';

export const sessionTeacherName = (session) => session?.teacherName || session?.teacher || '';

// ---------------------------------------------------------------------------
// Dates (timezone independent: calendar math runs on UTC noon-free parts)
// ---------------------------------------------------------------------------

function dateToUTCDate(date) {
  const match = String(date || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const parsed = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function isValidISODate(value) {
  const parsed = dateToUTCDate(value);
  return Boolean(parsed) && parsed.toISOString().slice(0, 10) === value;
}

export function shiftDate(date, by = 0) {
  const parsed = dateToUTCDate(date);
  if (!parsed) return '';
  parsed.setUTCDate(parsed.getUTCDate() + Number(by || 0));
  return parsed.toISOString().slice(0, 10);
}

/** 'YYYY-MM-DD' -> 'Monday' (empty for an invalid date). */
export function weekdayOf(date) {
  const parsed = dateToUTCDate(date);
  return parsed ? WEEKDAYS[(parsed.getUTCDay() + 6) % 7] : '';
}

/** Monday of the week containing `date`. */
export function startOfWeek(date) {
  const parsed = dateToUTCDate(date);
  if (!parsed) return '';
  parsed.setUTCDate(parsed.getUTCDate() - ((parsed.getUTCDay() + 6) % 7));
  return parsed.toISOString().slice(0, 10);
}

/** Mon..Sun dates of the week containing `date`. */
export function weekDatesOf(date) {
  const start = startOfWeek(date);
  return start ? Array.from({ length: 7 }, (_, index) => shiftDate(start, index)) : [];
}

/** Academy date (PKT) as YYYY-MM-DD, independent of the browser timezone. */
export function todayISO(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: ACADEMY_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (type) => parts.find((part) => part.type === type)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Wall clock in PKT as minutes since midnight (independent of the device). */
export function nowPktMinutes(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: ACADEMY_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type) => Number(parts.find((part) => part.type === type)?.value);
  return (get('hour') || 0) * 60 + (get('minute') || 0);
}

// ---------------------------------------------------------------------------
// Times ("18:30", "6:30 PM", "10:00 am" all accepted)
// ---------------------------------------------------------------------------

export function toMinutes(time) {
  const text = String(time ?? '').trim();
  if (!text) return null;
  const match = text.match(/^(\d{1,2})(?::(\d{1,2}))?(?::\d{1,2})?\s*(am|pm)?$/i);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2] || 0);
  const suffix = (match[3] || '').toLowerCase();
  if (!Number.isFinite(hours) || minutes > 59) return null;
  if (suffix) {
    if (hours < 1 || hours > 12) return null;
    if (suffix === 'pm' && hours !== 12) hours += 12;
    if (suffix === 'am' && hours === 12) hours = 0;
  } else if (hours > 23) {
    return null;
  }
  return hours * 60 + minutes;
}

/** '6:30 PM' -> '18:30' (empty when the time is blank/invalid). */
export function normalizeTime(time) {
  const minutes = toMinutes(time);
  return minutes == null ? '' : `${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`;
}

/** 390 -> '6:30 PM'. */
export function formatTime12(minutes) {
  if (minutes == null || !Number.isFinite(Number(minutes))) return '';
  const total = ((Math.round(Number(minutes)) % 1440) + 1440) % 1440;
  const hours24 = Math.floor(total / 60);
  const suffix = hours24 >= 12 ? 'PM' : 'AM';
  return `${hours24 % 12 || 12}:${pad2(total % 60)} ${suffix}`;
}

/** '18:30' -> '6:30 PM PKT'. */
export function pktTimeLabel(time) {
  const minutes = toMinutes(time);
  return minutes == null ? '' : `${formatTime12(minutes)} PKT`;
}

/** '18:30' -> '1:30 PM GMT' (PKT is UTC+5; flags the previous GMT day). */
export function gmtTimeLabel(time) {
  const minutes = toMinutes(time);
  if (minutes == null) return '';
  const gmtMinutes = minutes - 5 * 60;
  const previousDay = gmtMinutes < 0;
  const label = `${formatTime12((gmtMinutes + 1440) % 1440)} GMT`;
  return previousDay ? `${label} · prev day` : label;
}

// ---------------------------------------------------------------------------
// Derived session state
// ---------------------------------------------------------------------------

/**
 * Has the class started? A past date is always due, a future date never is,
 * today is due at/after the start time, and a class without a time is due for
 * the whole day.
 */
export function isDue(
  session,
  { refDate = todayISO(), nowMinutes = nowPktMinutes() } = {}
) {
  if (!session?.date) return false;
  if (session.date < refDate) return true;
  if (session.date > refDate) return false;
  const start = toMinutes(session.time);
  return start == null ? true : start <= nowMinutes;
}

/** Conducted: regular/coverup class with both marks Present and not opted out. */
export function isConducted(session) {
  return Boolean(
    session &&
      !session.cancelled &&
      !isDemo(session) &&
      session.studentMark === 'Present' &&
      session.teacherMark === 'Present' &&
      session.conducted !== false
  );
}

/** Payable: conducted, not a demo, and the class date has arrived. */
export function isPayable(session, refDate = todayISO()) {
  if (!session || !session.date) return false;
  if (session.date > refDate) return false;
  return isConducted(session);
}

/**
 * Can this missed class be rescheduled as a coverup? Persisted (not a
 * template), not cancelled, not a demo, not a coverup itself, already started
 * and not conducted.
 */
export function isCoverupEligible(session, options = {}) {
  if (!session || session.template || session.cancelled) return false;
  if (isDemo(session) || isCoverup(session)) return false;
  if (!session.date) return false;
  if (!isDue(session, options)) return false;
  return !isConducted(session);
}

/** Human reason a class needs a coverup (empty when it is conducted). */
export function coverupReasonFor(session) {
  if (!session || isConducted(session)) return '';
  if (session.studentMark === 'Absent') return 'Student absent';
  if (session.studentMark === 'Excused') return 'Student excused';
  if (session.teacherMark === 'Absent') return 'Teacher absent';
  if (session.teacherMark === 'Excused') return 'Teacher excused';
  if (session.studentMark === 'Present' && session.teacherMark === 'Present') return 'Marked not conducted';
  if (session.studentMark === 'Present' || session.teacherMark === 'Present') return 'Not conducted';
  return 'Class not held (unmarked)';
}

/**
 * Combined student/teacher state, as shown in the status column:
 * both equal -> that mark, both different -> 'Present / Absent', one side only
 * -> '<mark> · <other> pending', none -> 'Pending'. A demo only needs the
 * student mark, so it never reports a pending teacher.
 */
export function combinedState(session) {
  const student = isMark(session?.studentMark) ? session.studentMark : '';
  const teacher = isMark(session?.teacherMark) ? session.teacherMark : '';
  if (isDemo(session)) return student || 'Pending';
  if (student && teacher && student === teacher) return student;
  if (student && teacher) return `${student} / ${teacher}`;
  if (student) return `${student} · teacher pending`;
  if (teacher) return `${teacher} · student pending`;
  return 'Pending';
}

/**
 * Confirm (or reopen) is allowed when already confirmed, or when the class has
 * started and every required mark exists (demos only need the student mark).
 */
export function canConfirm(session, options = {}) {
  if (!session) return false;
  if (session.reviewed) return true;
  if (!isDue(session, options)) return false;
  if (!isMark(session.studentMark)) return false;
  return isDemo(session) || isMark(session.teacherMark);
}

// ---------------------------------------------------------------------------
// Rates and tallies
// ---------------------------------------------------------------------------

const savedClasses = (sessions) =>
  (sessions || []).filter((session) => session && !session.cancelled && !session.template);

/** Present / (Present + Absent + Excused) over saved non-demo classes; null when nothing is marked. */
export function attendanceRate(sessions = []) {
  const marked = savedClasses(sessions).filter((session) => !isDemo(session) && isMark(session.studentMark));
  if (!marked.length) return null;
  const present = marked.filter((session) => session.studentMark === 'Present').length;
  return Math.round((present / marked.length) * 100);
}

/** Teacher Present / (Present + Absent + Excused); null when no teacher mark exists. */
export function punctualityRate(sessions = []) {
  const marked = savedClasses(sessions).filter((session) => isMark(session.teacherMark));
  if (!marked.length) return null;
  const present = marked.filter((session) => session.teacherMark === 'Present').length;
  return Math.round((present / marked.length) * 100);
}

/** Day summary counts; a half-marked or mismatched row counts as pending. */
export function tallyDay(sessions = []) {
  const tally = { total: 0, present: 0, absent: 0, excused: 0, pending: 0 };
  for (const session of sessions || []) {
    if (!session || session.cancelled) continue;
    tally.total += 1;
    const state = combinedState(session);
    if (state === 'Present') tally.present += 1;
    else if (state === 'Absent') tally.absent += 1;
    else if (state === 'Excused') tally.excused += 1;
    else tally.pending += 1;
  }
  return tally;
}

export function markedCountOf(tally) {
  return Math.max(0, (tally?.total || 0) - (tally?.pending || 0));
}

// ---------------------------------------------------------------------------
// View model (contract Session shape)
// ---------------------------------------------------------------------------

/**
 * Maps an app session row onto the attendance contract's Session view model.
 * The original row is kept on `source` so callers can still reach extra app
 * fields without losing the stable contract shape.
 */
export function toSessionViewModel(raw = {}) {
  return {
    id: raw.id || '',
    studentId: raw.student || raw.studentId || '',
    studentName: sessionStudentName(raw),
    type: sessionType(raw),
    date: raw.date || '',
    time: normalizeTime(raw.time),
    durationMinutes: Number(raw.duration) || 30,
    teacherId: raw.teacherId || '',
    teacherName: sessionTeacherName(raw),
    studentMark: isMark(raw.studentMark) ? raw.studentMark : '',
    teacherMark: isMark(raw.teacherMark) ? raw.teacherMark : '',
    conducted: raw.conducted === true ? true : raw.conducted === false ? false : undefined,
    reviewed: Boolean(raw.reviewed),
    cancelled: Boolean(raw.cancelled),
    template: Boolean(raw.template),
    makeupForDate: raw.makeupForDate || '',
    makeupForSessionId: raw.makeupForSessionId || '',
    notes: raw.notes || '',
    status: raw.status || '',
    bookingCheck: raw.bookingCheck || '',
    source: raw,
  };
}
