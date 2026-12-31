import {
  DATA_VERSION,
  DEFAULT_CURRENCY,
  ENTITY_KEYS,
  WEEKDAYS,
  feeForPlan,
  fmtMoney,
  formatFeePlanGapTotals,
  genId,
  getFeePlanCheck,
  getPlanDaysInfo,
  getRecordCurrency,
  groupFeePlanGaps,
  normalize,
  normalizeCurrency,
  pad2,
  parseMoneyAmount,
  parseWeekdays,
  pktClock,
  prettyDate,
  shiftDate,
  todayISO,
} from './constants.js';
import { SYB_COURSE_CATEGORIES, slugifyCourse } from './courses.js';

export const isPaymentConfirmed = (payment) => payment === 'Paid' || payment === 'Free';

// ---------------------------------------------------------------------------
// Teacher Weekly Availability (per-day working hours)
//
// A teacher's saved working hours live on the teacher record as
// `weeklyHours`: an object keyed by weekday name, each value either
// `{ from: 'HH:MM', to: 'HH:MM' }` (24h PKT) or `null` for a day off.
// Example (Teacher Sumaira): Monday 15:00-19:00, Tue-Sun 18:00-22:00.
//
// Backward compatibility: teachers without saved weekly hours stay
// unrestricted — every existing check keeps behaving exactly as before.
// Free-text parsing covers legacy/imported notes such as
// "Mon-Fri 6 to 10 PM" so those become real hours instead of dead text.
// ---------------------------------------------------------------------------

const WEEKDAY_SHORT = {
  mon: 'Monday',
  tue: 'Tuesday',
  tues: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  thur: 'Thursday',
  thurs: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
};

const toHHMM = (mins) => `${pad2(Math.floor(mins / 60) % 24)}:${pad2(mins % 60)}`;

function parseClockToken(raw) {
  const m = String(raw || '')
    .trim()
    .toLowerCase()
    .match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const mins = Number(m[2] || 0);
  if (h > 24 || mins > 59) return null;
  if (m[3] === 'pm' && h < 12) h += 12;
  if (m[3] === 'am' && h === 12) h = 0;
  return h * 60 + mins;
}

// Finds the first explicit meridiem (am/pm) in a fragment so ranges like
// "3 to 7 PM" inherit PM on both ends.
function fragmentMeridiem(fragment) {
  const m = String(fragment || '')
    .toLowerCase()
    .match(/(am|pm)\b/);
  return m ? m[1] : '';
}

function withMeridiem(token, meridiem) {
  if (!meridiem || /(am|pm)\b/i.test(token)) return token;
  return `${token} ${meridiem}`;
}

/**
 * Parse free-text availability notes into per-day hours.
 * Supports e.g. "Monday 3 to 7 PM", "Mon-Fri 6-10pm", "mon 3-7, others 6-10",
 * "daily 6 to 10 PM", "Sun off". Bare numbers get the range's meridiem
 * (or a PM default for evening-looking values) so "6 to 10" reads as PM.
 * Returns `{ Monday: { from, to } | null, ... }` (only parsed days).
 */
export function parseWeeklyHoursText(text) {
  const raw = String(text || '').trim();
  if (!raw) return {};
  const lower = raw.toLowerCase();
  const result = {};

  const rangeRe = /(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\s*(?:to|-|–|—)\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/g;
  const ranges = [];
  let m;
  while ((m = rangeRe.exec(lower)) !== null) {
    // Skip matches that are really weekday ranges ("mon-fri" style) — a
    // genuine time range always starts with a digit.
    if (!/\d/.test(m[1])) continue;
    const meridiem = fragmentMeridiem(m[2]) || fragmentMeridiem(m[1]);
    let from = parseClockToken(withMeridiem(m[1], meridiem));
    let to = parseClockToken(withMeridiem(m[2], meridiem));
    if (from == null || to == null) continue;
    // No meridiem anywhere: assume PM for afternoon/evening values.
    if (!meridiem) {
      from = parseClockToken(withMeridiem(m[1].trim(), 'pm'));
      to = parseClockToken(withMeridiem(m[2].trim(), 'pm'));
    }
    if (from == null || to == null || to <= from) continue;
    ranges.push({ from: toHHMM(from), to: toHHMM(to), index: m.index });
  }
  if (!ranges.length) return result;

  const dayRe =
    /\b(mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\b(\s*(?:-|–|—|to)\s*(mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?))?|\b(daily|every\s*day|all\s*days|others?|rest)\b/g;
  const segments = [];
  let dm;
  while ((dm = dayRe.exec(lower)) !== null) {
    segments.push({ index: dm.index, text: dm[0] });
  }
  if (!segments.length) return result;

  const expandDays = (segText) => {
    const s = segText.toLowerCase();
    if (/\b(daily|every\s*day|all\s*days)\b/.test(s)) return [...WEEKDAYS];
    if (/\b(others?|rest)\b/.test(s)) return WEEKDAYS.filter((d) => !(d in result));
    // Split on common separators first so "mon-fri" expands as a range even
    // though the hyphen could look like part of a time range.
    const parts = s.split(/\s*(?:-|–|—|,|\/|to)\s*/).filter(Boolean);
    const names = parts.map((p) => {
      const m = p.match(/\b(mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\b/);
      if (!m) return null;
      return WEEKDAY_SHORT[m[1].replace(/day$/, '')] || WEEKDAY_SHORT[m[1]] || WEEKDAY_SHORT[m[1].slice(0, 3)];
    }).filter(Boolean);
    const joined = [...s.matchAll(/\b(mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\b/g)].map(
      (x) => WEEKDAY_SHORT[x[1].replace(/day$/, '')] || WEEKDAY_SHORT[x[1]] || WEEKDAY_SHORT[x[1].slice(0, 3)]
    );
    const clean = names.length >= 2 ? names : joined.filter(Boolean);
    const rangeMatch = clean.length >= 2 && /\s*(?:-|–|—|to)\s*/.test(s);
    if (!rangeMatch) return clean;
    const a = WEEKDAYS.indexOf(clean[0]);
    const b = WEEKDAYS.indexOf(clean[clean.length - 1]);
    if (a < 0 || b < 0 || b < a) return clean;
    return WEEKDAYS.slice(a, b + 1);
  };

  // For each day segment, take the nearest following time range before the
  // next day segment starts.
  segments.forEach((seg, i) => {
    const segStart = seg.index;
    const segEnd = i + 1 < segments.length ? segments[i + 1].index : lower.length;
    const segTextEnd = segStart + seg.text.length;
    // A time range written before its day label ("3-7 PM Monday") belongs to
    // the next segment; day ranges like "Mon-Fri 6-10pm" sit after the label.
    const range =
      ranges.find((r) => r.index >= segTextEnd && r.index < segEnd) ||
      ranges.find((r) => r.index < segStart && r.index >= (i > 0 ? segments[i - 1].index + segments[i - 1].text.length : 0));
    if (!range) return;
    expandDays(seg.text).forEach((day) => {
      result[day] = { from: range.from, to: range.to };
    });
  });

  // A trailing "others 6 to 10" style fallback with no explicit weekday list.
  for (const day of WEEKDAYS) {
    if (!(day in result) && /\b(others?|rest)\b/.test(lower)) {
      const last = ranges[ranges.length - 1];
      if (last) result[day] = { from: last.from, to: last.to };
    }
  }

  return result;
}

/** Coerce any stored weeklyHours shape into a clean per-day map. */
export function normalizeWeeklyHours(raw) {
  if (!raw) return null;
  let obj = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      obj = parseWeeklyHoursText(raw);
    }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const out = {};
  for (const day of WEEKDAYS) {
    if (!(day in obj)) continue;
    const v = obj[day];
    if (v == null || v === false) {
      out[day] = null;
      continue;
    }
    const from = toMinutes(v.from || v.start || '');
    const to = toMinutes(v.to || v.end || '');
    if (from == null || to == null || to <= from) continue;
    out[day] = { from: toHHMM(from), to: toHHMM(to) };
  }
  return Object.keys(out).length ? out : null;
}

/** Saved weekly hours for a teacher, falling back to parsed free-text notes. */
export function getTeacherWeeklyHours(teacher) {
  if (!teacher) return null;
  const saved = normalizeWeeklyHours(teacher.weeklyHours);
  if (saved) return saved;
  const parsed = parseWeeklyHoursText(teacher.availability);
  return Object.keys(parsed).length ? parsed : null;
}

export function findTeacherRecord(data, teacherName) {
  const tNorm = normalize(teacherName);
  if (!tNorm) return null;
  return (data?.teachers || []).find((t) => normalize(t.name) === tNorm) || null;
}

/** One weekday's hours: `{ from, to }`, `null` = day off, `undefined` = not set. */
export function getTeacherDayHours(teacher, weekday) {
  const hours = getTeacherWeeklyHours(teacher);
  if (!hours || !weekday || !(weekday in hours)) return undefined;
  return hours[weekday];
}

/** Human-readable per-day hours, e.g. "Mon 3–7 PM · Tue–Sun 6–10 PM". */
export function formatWeeklyHours(teacherOrHours) {
  const hours =
    teacherOrHours && (teacherOrHours.weeklyHours !== undefined || teacherOrHours.availability !== undefined)
      ? getTeacherWeeklyHours(teacherOrHours)
      : normalizeWeeklyHours(teacherOrHours);
  if (!hours) return '';
  const fmt = (t) => {
    const p = pktClock(t);
    return p ? p.replace(':00', '') : t;
  };
  const parts = [];
  let run = null;
  const flush = () => {
    if (!run) return;
    const label = run.days.length === 1 ? run.days[0].slice(0, 3) : `${run.days[0].slice(0, 3)}–${run.days[run.days.length - 1].slice(0, 3)}`;
    parts.push(run.hours ? `${label} ${fmt(run.hours.from)}–${fmt(run.hours.to)}` : `${label} off`);
    run = null;
  };
  for (const day of WEEKDAYS) {
    if (!(day in hours)) {
      flush();
      continue;
    }
    const h = hours[day];
    const key = h ? `${h.from}-${h.to}` : 'off';
    if (run && run.key === key) {
      run.days.push(day);
    } else {
      flush();
      run = { key, hours: h, days: [day] };
    }
  }
  flush();
  return parts.join(' · ');
}

/**
 * Check one booking time against a teacher's saved weekly hours for a weekday.
 * Returns `{ outside: true, dayHours }` when the teacher has hours saved for
 * that day and the booking falls outside them; otherwise `{ outside: false }`.
 * The booking window (by default the full 1-hour window) must fit inside the
 * day's hours; a Coverup Class passes its actual class length instead.
 */
export function checkTeacherHoursForDay(
  data,
  teacherName,
  weekday,
  startTime,
  endTime,
  duration = 30,
  minWindow = MIN_TEACHER_WINDOW_MINUTES
) {
  const teacher = findTeacherRecord(data, teacherName);
  if (!teacher || !weekday) return { outside: false, dayHours: undefined, teacher: null };
  const dayHours = getTeacherDayHours(teacher, weekday);
  if (dayHours === undefined) return { outside: false, dayHours, teacher };
  const range = getTimeRange(startTime, endTime, duration, minWindow);
  if (range.start == null) return { outside: false, dayHours, teacher };
  if (dayHours === null) return { outside: true, dayHours, teacher };
  const from = toMinutes(dayHours.from);
  const to = toMinutes(dayHours.to);
  const fits = from != null && to != null && range.start >= from && range.end <= to;
  return { outside: !fits, dayHours, teacher };
}

export function hoursViolationLabel(teacherName, weekday, dayHours, startTime, endTime, duration = 30) {
  const range = getTimeRange(startTime, endTime, duration, MIN_TEACHER_WINDOW_MINUTES);
  const at = range.start != null ? pktClock(startTime) || startTime : startTime;
  if (dayHours === null) {
    return `${teacherName} is off on ${weekday}s — no classes or demos can be booked that day.`;
  }
  if (dayHours) {
    const from = pktClock(dayHours.from) || dayHours.from;
    const to = pktClock(dayHours.to) || dayHours.to;
  return `${teacherName} works ${weekday}s ${from}–${to} PKT, so a class at ${at} PKT falls outside their hours for that day.`;
  }
  return '';
}

function conflictFreeLabel(message) {
  return `Unavailable · ${message}`;
}

export function studentHasActiveSlots(data, stu) {
  if (!stu) return false;
  const sNorm = normalize(stu.name);
  return (data?.slots || []).some(
    (sl) =>
      sl.status === 'Active' &&
      ((stu.id && sl.studentId === stu.id) || (sNorm && normalize(sl.studentName) === sNorm))
  );
}

const MARK_SET = new Set(['Present', 'Absent', 'Excused']);

const cloneTask = (t) => ({
  ...t,
  checklist: Array.isArray(t?.checklist) ? t.checklist.map((c) => ({ ...c })) : [],
});

const cloneData = (d) => ({
  version: Math.max(Number(d?.version) || 1, DATA_VERSION),
  intake: Array.isArray(d?.intake) ? d.intake.map((x) => ({ ...x })) : [],
  students: Array.isArray(d?.students) ? d.students.map((x) => ({ ...x })) : [],
  demos: Array.isArray(d?.demos) ? d.demos.map((x) => ({ ...x })) : [],
  leads: Array.isArray(d?.leads) ? d.leads.map((x) => ({ ...x })) : [],
  teachers: Array.isArray(d?.teachers) ? d.teachers.map((x) => ({ ...x })) : [],
  sessions: Array.isArray(d?.sessions) ? d.sessions.map((x) => ({ ...x })) : [],
  slots: Array.isArray(d?.slots) ? d.slots.map((x) => ({ ...x })) : [],
  zoom: Array.isArray(d?.zoom) ? d.zoom.map((x) => ({ ...x })) : [],
  tasks: Array.isArray(d?.tasks) ? d.tasks.map(cloneTask) : [],
  events: Array.isArray(d?.events) ? d.events.map((x) => ({ ...x })) : [],
  users: Array.isArray(d?.users) ? d.users.map((x) => ({ ...x })) : [],
  agentChats: Array.isArray(d?.agentChats)
    ? d.agentChats.map((c) => ({
        ...c,
        messages: Array.isArray(c?.messages) ? c.messages.map((m) => ({ ...m })) : [],
      }))
    : [],
  courses: Array.isArray(d?.courses)
    ? d.courses.map((c) => ({
        ...c,
        highlights: Array.isArray(c?.highlights) ? [...c.highlights] : [],
      }))
    : [],
  zoomMeetings: Array.isArray(d?.zoomMeetings)
    ? d.zoomMeetings.map((m) => ({
        ...m,
        participants: Array.isArray(m?.participants) ? m.participants.map((p) => ({ ...p })) : [],
      }))
    : [],
  // Student game/practice links. Absent (undefined) means "show the starter
  // links"; an array — even empty — is the staff-saved list. JSON drops an
  // undefined value, which keeps that distinction across saves and reloads.
  studentLinks: Array.isArray(d?.studentLinks) ? d.studentLinks.map((x) => ({ ...x })) : undefined,
});

// Accepts 24-hour ("19:30") and 12-hour ("7:30 PM") text. A 12-hour value
// without a suffix is read as 24-hour (the app's stored format).
const toMinutes = (t) => {
  const m = String(t || '')
    .trim()
    .match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  const suffix = (m[3] || '').toUpperCase();
  if (suffix === 'PM' && h < 12) h += 12;
  if (suffix === 'AM' && h === 12) h = 0;
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
};

export const normalizeTimeString = (t) => {
  const mins = toMinutes(t);
  if (mins == null) return '';
  return `${pad2(Math.floor(mins / 60))}:${pad2(mins % 60)}`;
};

export const isValidISODate = (value) => {
  const text = String(value || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  return !Number.isNaN(new Date(`${text}T12:00:00`).getTime());
};

// Best-effort date repair for old/imported data: keeps YYYY-MM-DD, converts
// YYYY/MM/DD and DD/MM/YYYY (the academy's usual order), and Date objects.
export const normalizeDateString = (value) => {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toLocaleDateString('en-CA');
  }
  const text = String(value || '').trim();
  if (!text) return '';
  if (isValidISODate(text)) return text;
  let m = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) {
    const date = `${m[1]}-${pad2(m[2])}-${pad2(m[3])}`;
    return isValidISODate(date) ? date : '';
  }
  m = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (m) {
    const date = `${m[3]}-${pad2(m[2])}-${pad2(m[1])}`;
    return isValidISODate(date) ? date : '';
  }
  return '';
};

export const MIN_TEACHER_WINDOW_MINUTES = 60;

const isAbsenceMark = (mark) => mark === 'Absent' || mark === 'Excused';

// Current wall clock in the academy timezone (Asia/Karachi), as minutes.
export const nowPktMinutes = () => {
  const clock = new Date().toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Karachi',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
  });
  const [h, m] = clock.split(':').map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
};

// Has this class started yet? Attendance is only meaningful once it has.
// A missing time is treated as due on its date (all-day entry).
export const isSessionDue = (s, refDate = todayISO(), refMinutes = nowPktMinutes()) => {
  if (!s?.date) return false;
  if (s.date < refDate) return true;
  if (s.date > refDate) return false;
  const start = toMinutes(s.time);
  return start == null ? true : start <= refMinutes;
};

function getTimeRange(startTime, endTime, duration = 30, minWindow = 0) {
  const start = toMinutes(startTime);
  if (start == null) return { start: null, end: null, actualEnd: null };
  const parsedEnd = endTime ? toMinutes(endTime) : null;
  const actualEnd = parsedEnd != null && parsedEnd > start ? parsedEnd : start + (Number(duration) || 30);
  const end = minWindow > 0 ? Math.max(actualEnd, start + minWindow) : actualEnd;
  return { start, end, actualEnd };
}

function rangesOverlap(aStart, aEnd, bStart, bEnd) {
  return aStart != null && aEnd != null && bStart != null && bEnd != null && aStart < bEnd && bStart < aEnd;
}

function weekdayOfDate(dateStr) {
  if (!dateStr) return '';
  const d = new Date(`${dateStr}T12:00:00`);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en', { weekday: 'long' });
}

function datesOverlap(fromA, untilA, fromB, untilB) {
  const startA = fromA || '0000-00-00';
  const endA = untilA || '9999-99-99';
  const startB = fromB || '0000-00-00';
  const endB = untilB || '9999-99-99';
  return startA <= endB && startB <= endA;
}

function isSameStudentEntity(idA, nameA, idB, nameB) {
  if (idA && idB && idA === idB) return true;
  const nA = normalize(nameA);
  const nB = normalize(nameB);
  return Boolean(nA && nB && nA === nB);
}

function isStudentStopped(data, studentId, studentName) {
  const stu = findStudentFor(data?.students || [], studentId || studentName);
  return Boolean(stu && ['Paused', 'Withdrawn', 'Follow-up'].includes(stu.status));
}

export function hasValidSharedRelation(rec) {
  return Boolean(
    rec &&
      rec.studyTogether &&
      rec.sharedConfirmed &&
      String(rec.relatedTo || '').trim() &&
      String(rec.relationType || '').trim() &&
      String(rec.relationNotes || rec.notes || '').trim()
  );
}

export function validateSharedIntent(rec) {
  if (!rec?.studyTogether) return null;
  const missing = [];
  if (!String(rec.relatedTo || '').trim()) missing.push('Related student / sibling');
  if (!String(rec.relationType || '').trim()) missing.push('Relation type');
  if (!String(rec.relationNotes || rec.notes || '').trim()) missing.push('Shared class / relation notes');
  if (!rec.sharedConfirmed) missing.push('Explicit confirmation checkbox');
  if (!missing.length) return null;
  return `To share a teacher and time with a related student, please provide: ${missing.join(', ')}.`;
}

function enrichRelationMeta(data, rec) {
  if (!rec) return {};
  const stu = findStudentFor(data?.students || [], rec.studentId || rec.student || rec.studentName || rec.name);
  if (!stu) return rec;
  return {
    ...rec,
    relatedTo: rec.relatedTo || stu.relatedTo || '',
    relationType: rec.relationType || stu.relationType || '',
    studyTogether: rec.studyTogether ?? stu.studyTogether ?? false,
    relationNotes: rec.relationNotes || stu.relationNotes || '',
    sharedConfirmed: rec.sharedConfirmed ?? stu.sharedConfirmed ?? false,
  };
}

export function isApprovedSharedPair(data, aRec, bRec, aStartMins, bStartMins) {
  if (aStartMins == null || bStartMins == null || aStartMins !== bStartMins) return null;
  const a = enrichRelationMeta(data, aRec);
  const b = enrichRelationMeta(data, bRec);
  const nameA = normalize(a.studentName || a.name);
  const nameB = normalize(b.studentName || b.name);
  if (!nameA || !nameB || nameA === nameB) return null;

  const aValid = hasValidSharedRelation(a);
  const bValid = hasValidSharedRelation(b);
  if (!aValid && !bValid) return null;

  const linked =
    (aValid && normalize(a.relatedTo) === nameB) ||
    (bValid && normalize(b.relatedTo) === nameA) ||
    (aValid && bValid && normalize(a.relatedTo) === normalize(b.relatedTo));
  if (!linked) return null;

  return {
    relationType: a.relationType || b.relationType,
    notes: a.relationNotes || b.relationNotes || a.notes || b.notes,
    relatedName: aValid ? a.relatedTo : b.relatedTo,
  };
}

function findPersistedSessionForSlotOnDate(data, slot, date) {
  const slRange = getTimeRange(slot?.time, slot?.end, slot?.duration || 30);
  return (
    (data?.sessions || []).find((sess) => {
      if (sess.date !== date || sess.type === 'Demo') return false;
      if (slot.id && sess.slotId === slot.id) return true;
      if (!isSameStudentEntity(slot.studentId, slot.studentName, sess.student, sessionStudentName(sess))) {
        return false;
      }
      if (!sess.time || slRange.start == null) return true;
      const sRange = getTimeRange(sess.time, sess.end, sess.duration || 30);
      return rangesOverlap(slRange.start, slRange.end, sRange.start, sRange.end);
    }) || null
  );
}

export function isRegularSlotFreedOnDate(data, slot, date) {
  const sess = findPersistedSessionForSlotOnDate(data, slot, date);
  return {
    freed: Boolean(sess && (sess.cancelled || isAbsenceMark(sess.studentMark))),
    session: sess,
  };
}

export const sessionStudentName = (s) => s?.name || s?.studentName || s?.student || 'Student';

export const deriveSessionStatus = (s) => {
  if (s?.cancelled) return 'Cancelled';
  if (MARK_SET.has(s?.studentMark) || MARK_SET.has(s?.teacherMark)) return 'Recorded';
  return 'Pending';
};

// A class is only "pending" when a mark that matters is still missing: the
// student mark for every class, and the teacher mark too for regular/coverup
// classes (demos are unpaid and have no teacher attendance).
export const isSessionPending = (s, refDate = todayISO()) =>
  Boolean(
    s?.date &&
      !s?.cancelled &&
      !s?.template &&
      s.date <= refDate &&
      (!MARK_SET.has(s?.studentMark) ||
        (s?.type !== 'Demo' && !MARK_SET.has(s?.teacherMark)))
  );

export const isSessionConducted = (s) =>
  Boolean(
    s &&
      !s.cancelled &&
      s.type !== 'Demo' &&
      s.studentMark === 'Present' &&
      s.teacherMark === 'Present' &&
      s.conducted !== false
  );

// ---------------------------------------------------------------------------
// Monthly Class Quota & Fee Pause
//
// An enrolled student's schedule gives them a monthly allowance of classes
// (weekly scheduled classes x 4). When they have completed that many
// conducted classes in their current fee cycle and their fee is not paid,
// their next attendance stays paused until the payment is recorded as Paid
// (or the payment date moves into a new cycle). This is a derived state:
// no record is mutated to pause a student.
// ---------------------------------------------------------------------------

export function getStudentQuotaStatus(data, studentOrId, refDate = todayISO()) {
  const student =
    studentOrId && typeof studentOrId === 'object'
      ? studentOrId
      : findStudentFor(data?.students || [], studentOrId);
  if (!student) return null;

  const sNorm = normalize(student.name);
  const slots = (data?.slots || []).filter(
    (sl) => sl.studentId === student.id || (sNorm && normalize(sl.studentName) === sNorm)
  );
  let weeklyClasses = 0;
  if (slots.length > 0) {
    weeklyClasses = slots.filter((sl) => sl.status === 'Active').length;
  } else {
    weeklyClasses = parseWeekdays(student.days).length;
    if (!weeklyClasses) {
      weeklyClasses = Number(getPlanDaysInfo(student)?.planDays) || 0;
    }
  }
  const monthlyQuota = weeklyClasses > 0 ? weeklyClasses * 4 : 0;

  const feeNum = parseMoneyAmount(student.fee).numeric;
  const paidNum = parseMoneyAmount(student.paymentAmount).numeric;
  const underpaid = Boolean(
    isPaymentConfirmed(student.payment) &&
      feeNum != null &&
      paidNum != null &&
      paidNum + 0.005 < feeNum
  );
  const feePaid = isPaymentConfirmed(student.payment) && !underpaid;

  const today = refDate || todayISO();
  const monthStart = `${String(today).slice(0, 7)}-01`;
  const cycleStart =
    normalizeDateString(student.paymentDate) ||
    normalizeDateString(student.joined) ||
    monthStart;

  const completed = (data?.sessions || []).filter((s) => {
    if (!s || s.cancelled || s.type === 'Demo') return false;
    if (s.student !== student.id && !(sNorm && normalize(sessionStudentName(s)) === sNorm)) {
      return false;
    }
    if (!isSessionConducted(s)) return false;
    const d = normalizeDateString(s.date) || s.date || '';
    return Boolean(d && d >= cycleStart && d <= today);
  }).length;

  const enrolled = student.status === 'Enrolled';
  const paused = Boolean(enrolled && !feePaid && monthlyQuota > 0 && completed >= monthlyQuota);
  const remaining = Math.max(0, monthlyQuota - completed);

  return {
    studentId: student.id,
    studentName: student.name,
    status: student.status || '',
    enrolled,
    feePaid,
    underpaid,
    payment: student.payment || '',
    fee: student.fee ?? '',
    paymentAmount: student.paymentAmount ?? '',
    weeklyClasses,
    monthlyQuota,
    completed,
    remaining,
    cycleStart,
    paused,
    message: paused
      ? `Monthly classes for ${student.name} are complete (${completed} of ${monthlyQuota}) for this fee cycle. Attendance is paused until the fee payment is recorded as Paid.`
      : '',
  };
}

// Every enrolled student whose attendance is currently paused for fee payment.
export function getQuotaPausedStudents(data, refDate = todayISO()) {
  return (data?.students || [])
    .map((stu) => getStudentQuotaStatus(data, stu, refDate))
    .filter((q) => q && q.paused);
}

// Returns the refusal message when a session's student is paused for fees and
// this session is not already a conducted class (existing conducted classes
// stay editable so corrections and un-conducting are still possible).
export function getSessionQuotaBlock(data, row, existingOverride) {
  if (!row || row.type === 'Demo' || row.cancelled) return '';
  const status = getStudentQuotaStatus(data, row.student || row.name || row.studentName);
  if (!status?.paused) return '';
  const existing =
    existingOverride !== undefined
      ? existingOverride
      : row.template
        ? null
        : (data?.sessions || []).find((s) => s.id === row.id);
  if (existing && isSessionConducted(existing)) return '';
  return status.message;
}

// Coverup eligibility (single source of truth, 2026-12-14): a regular class SME
// that was NOT conducted can be rescheduled as a Coverup Class in ANY case —
// student Absent/Excused, teacher Absent/Excused, both Present but marked
// Not Conducted, mixed marks, or a past class still unmarked. Cancelled
// classes, demos, coverup classes themselves, templates, and future classes
// (date > today, not yet due) never qualify. Ref date defaults to today (PKT).
export const isCoverupEligible = (s, refDate = todayISO()) =>
  Boolean(
    s &&
      !s.cancelled &&
      !s.template &&
      s.type !== 'Demo' &&
      s.type !== 'Coverup' &&
      s.date &&
      isSessionDue(s, refDate) &&
      !isSessionConducted(s)
  );

// Human-readable reason a class is eligible for a coverup (Not Conducted cases).
export const coverupReasonFor = (s) => {
  if (!s || isSessionConducted(s)) return '';
  if (isAbsenceMark(s.studentMark)) return s.studentMark === 'Absent' ? 'Student absent' : 'Student excused';
  if (isAbsenceMark(s.teacherMark)) return s.teacherMark === 'Absent' ? 'Teacher absent' : 'Teacher excused';
  if (s.studentMark === 'Present' && s.teacherMark === 'Present') return 'Marked not conducted';
  if (s.studentMark === 'Present' || s.teacherMark === 'Present') return 'Not conducted';
  return 'Class not held (unmarked)';
};

export const isDemoConducted = (d) =>
  Boolean(d && ['Done', 'Successful', 'Unsuccessful', 'Not joining'].includes(d.status));

function resolveSessionConducted(sess, explicitConducted) {
  if (!sess || sess.cancelled || sess.type === 'Demo') return false;
  if (sess.studentMark !== 'Present' || sess.teacherMark !== 'Present') return false;
  if (explicitConducted === false) return false;
  if (explicitConducted === true) return true;
  return sess.conducted !== false;
}

export function findStudentFor(students, idOrName) {
  if (!idOrName) return null;
  const byId = students.find((s) => s.id === idOrName);
  if (byId) return byId;
  const norm = normalize(idOrName);
  if (!norm) return null;
  return students.find((s) => normalize(s.name) === norm) || null;
}

export function findTeacherFor(teachers, idOrName) {
  if (!idOrName) return null;
  const byId = teachers.find((t) => t.id === idOrName);
  if (byId) return byId;
  const norm = normalize(idOrName);
  if (!norm) return null;
  return teachers.find((t) => normalize(t.name) === norm) || null;
}

export function hydrateAndRepairData(raw) {
  const next = cloneData(raw);

  const studentByNorm = new Map();
  for (const s of next.students) {
    if (s.name) studentByNorm.set(normalize(s.name), s);
  }
  const teacherByNorm = new Map();
  for (const t of next.teachers) {
    if (t.name) teacherByNorm.set(normalize(t.name), t);
  }

  // Link slots -> students & teachers; respect Active, Review, Paused, Closed statuses
  next.slots = next.slots.map((slot) => {
    const stu =
      (slot.studentId ? next.students.find((s) => s.id === slot.studentId) : null) ||
      studentByNorm.get(normalize(slot.studentName));
    const tea = teacherByNorm.get(normalize(slot.teacher));
    const updated = {
      ...slot,
      studentId: stu?.id || slot.studentId || '',
      studentName: stu?.name || slot.studentName || '',
      teacherId: tea?.id || slot.teacherId || '',
      teacher: tea?.name || slot.teacher || '',
      status: ['Active', 'Review', 'Paused', 'Closed'].includes(slot.status)
        ? slot.status
        : 'Active',
    };
    if (stu && ['Paused', 'Withdrawn', 'Follow-up'].includes(stu.status) && updated.status === 'Active') {
      updated.status = 'Paused';
    }
    return updated;
  });

  // Link sessions -> students & teachers, derive status & preserve reviewed flag
  const seenSessionIds = new Set();
  next.sessions = next.sessions.map((sess) => {
    const stu =
      (sess.student ? next.students.find((s) => s.id === sess.student) : null) ||
      studentByNorm.get(normalize(sessionStudentName(sess)));
    const tea = teacherByNorm.get(normalize(sess.teacher));
    const studentMark = MARK_SET.has(sess.studentMark) ? sess.studentMark : '';
    const teacherMark = MARK_SET.has(sess.teacherMark) ? sess.teacherMark : '';
    // Duplicate IDs (old imports / tiny generated IDs) would otherwise make one
    // attendance click change several classes at once.
    const id = sess.id && !seenSessionIds.has(sess.id) ? sess.id : genId('S');
    seenSessionIds.add(id);
    const explicitConducted =
      sess.conducted === true || sess.conducted === 'true'
        ? true
        : sess.conducted === false || sess.conducted === 'false'
          ? false
          : undefined;
    const duration = Number(sess.duration);
    const updated = {
      ...sess,
      id,
      date: normalizeDateString(sess.date) || sess.date || '',
      time: normalizeTimeString(sess.time) || '',
      end: normalizeTimeString(sess.end) || '',
      duration: Number.isFinite(duration) && duration > 0 ? duration : 30,
      student: stu?.id || sess.student || '',
      name: stu?.name || sess.name || sess.studentName || '',
      teacher: tea?.name || sess.teacher || '',
      studentMark,
      teacherMark,
      reviewed: sess.reviewed === true || sess.reviewed === 'true',
    };
    updated.conducted = resolveSessionConducted(updated, explicitConducted);
    updated.status = deriveSessionStatus(updated);
    return updated;
  });

  // Sync student days from active slots (fallback to Review slots if no Active slots yet)
  for (const stu of next.students) {
    const activeSlots = next.slots.filter(
      (sl) =>
        sl.status === 'Active' &&
        (sl.studentId === stu.id || normalize(sl.studentName) === normalize(stu.name))
    );
    const usableSlots = activeSlots.length
      ? activeSlots
      : next.slots.filter(
          (sl) =>
            sl.status === 'Review' &&
            (sl.studentId === stu.id || normalize(sl.studentName) === normalize(stu.name))
        );
    if (usableSlots.length > 0) {
      const daysOrdered = [...new Set(usableSlots.map((sl) => sl.weekday).filter(Boolean))].sort(
        (a, b) => WEEKDAYS.indexOf(a) - WEEKDAYS.indexOf(b)
      );
      if (daysOrdered.length) {
        stu.days = daysOrdered.join(', ');
      }
      if (!stu.time && usableSlots[0].time) stu.time = usableSlots[0].time;
      if (!stu.teacher && usableSlots[0].teacher) stu.teacher = usableSlots[0].teacher;
    }
  }

  // Link Zoom accounts cleanly (skip Admin and Test accounts from student/teacher assignment)
  for (const z of next.zoom) {
    if (!z.person || z.type === 'Admin' || z.type === 'Test') continue;
    const pNorm = normalize(z.person);
    if (z.type === 'Teacher') {
      const t = teacherByNorm.get(pNorm);
      if (t) {
        if (!t.zoom) t.zoom = z.id;
        if (!t.link && z.meeting) t.link = z.meeting;
        if (z.status === 'Available') z.status = 'Assigned';
      }
    } else if (z.type === 'Student') {
      const s = studentByNorm.get(pNorm);
      if (s) {
        if (!s.zoom) s.zoom = z.id;
        if (!s.link && z.meeting) s.link = z.meeting;
        if (z.status === 'Available') z.status = 'Assigned';
      }
    }
  }

  // Every student/teacher Zoom email must exist in the Zoom Accounts list.
  const ensureZoomAccount = (personName, personType, email) => {
    const clean = String(email || '').trim();
    if (!clean || !clean.includes('@')) return;
    if (next.zoom.some((z) => normalize(z.id) === normalize(clean))) return;
    next.zoom.push({
      id: clean,
      person: personName || '',
      type: personType || 'Student',
      status: personName ? 'Assigned' : 'Available',
      source: 'Auto-linked',
      meeting: '',
      notes: '',
    });
  };
  for (const s of next.students) ensureZoomAccount(s.name, 'Student', s.zoom);
  for (const t of next.teachers) ensureZoomAccount(t.name, 'Teacher', t.zoom);

  // Teacher weekly working hours: normalize saved hours, and backfill from
  // free-text availability notes (e.g. "Mon-Fri 6 to 10 PM") so existing
  // teachers become checkable without manual re-entry.
  for (const t of next.teachers) {
    const normalized = normalizeWeeklyHours(t.weeklyHours) || normalizeWeeklyHours(t.availability);
    if (normalized) {
      t.weeklyHours = normalized;
      const derived = formatWeeklyHours(normalized);
      if (derived) t.availability = derived;
    }
  }

  // Normalize tasks & events
  next.tasks = next.tasks.map((t, idx) => ({
    ...t,
    id: t.id || `T-${String(idx + 1).padStart(3, '0')}`,
    category: t.category || 'Operations',
    priority: t.priority || 'Medium',
    status: t.status || 'To Do',
    checklist: Array.isArray(t.checklist) ? t.checklist : [],
  }));

  next.events = next.events.map((ev, idx) => ({
    ...ev,
    id: ev.id || `E-${String(idx + 1).padStart(3, '0')}`,
    category: ev.category || 'Academy Event',
    status: ev.status || 'Scheduled',
    allDay: Boolean(ev.allDay),
  }));

  // Self-heal demos that were marked Enrolled (for example from the demo form)
  // while no matching student exists. Only paid/free demos are repaired here;
  // unpaid ones are left to the payment gate on their next save so legacy
  // rows are never mass-moved silently.
  for (const demo of [...next.demos]) {
    if (demo.enrollment !== 'Enrolled' || !isPaymentConfirmed(demo.payment)) continue;
    const linked = findStudentForDemo(next.students, demo);
    // Only a missing student or a Follow-up one is repaired; Enrolled,
    // Paused and Withdrawn records keep their own status.
    if (linked && linked.status !== 'Follow-up') continue;
    const res = enrollDemoStudentToRoster(next, demo);
    if (res.ok) Object.assign(next, res.data);
  }

  // Keep intake rows synced with enrolled / follow-up student records before computing needsAttention
  next.intake = next.intake.map((row) => {
    const stu = next.students.find(
      (s) => s.id === row.id || (row.name && normalize(s.name) === normalize(row.name))
    );
    const syncedRow =
      stu && stu.status === 'Enrolled'
        ? {
            ...row,
            teacher: stu.teacher || row.teacher || '',
            days: stu.days || row.days || '',
            plan: stu.plan || row.plan || '',
            fee: stu.fee || row.fee || '',
            paymentAmount: stu.paymentAmount || row.paymentAmount || '',
            currency: stu.currency || row.currency || '',
            fxRateToPKR: stu.fxRateToPKR || row.fxRateToPKR || '',
            payment: stu.payment || row.payment || 'Pending',
            rosterStatus: 'Enrolled',
            enrollmentRequest: 'Enrolled',
          }
        : stu && stu.status === 'Follow-up'
          ? {
              ...row,
              teacher: stu.teacher || row.teacher || '',
              days: stu.days || row.days || '',
              plan: stu.plan || row.plan || '',
              fee: stu.fee || row.fee || '',
              paymentAmount: stu.paymentAmount || row.paymentAmount || '',
              currency: stu.currency || row.currency || '',
              fxRateToPKR: stu.fxRateToPKR || row.fxRateToPKR || '',
              payment: stu.payment || row.payment || 'Pending',
              followup: stu.followup || row.followup || '',
              rosterStatus: 'Follow-up',
              enrollmentRequest: 'Pending',
            }
          : row;
    return {
      ...syncedRow,
      needsAttention: computeIntakeAttention(syncedRow, next),
    };
  });

  syncEnrollmentAndDemoTasks(next);

  return next;
}

function parseFeeNumber(val) {
  const cleaned = String(val ?? '').replace(/,/g, '');
  const m = cleaned.match(/(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

// Normalizes the payment fields of a student/demo/intake record in place of
// a copy: fee/paymentAmount become plain numbers, `currency` is the record's
// single fee currency (typed "£30" / "30 pounds" text picks GBP, default
// PKR), and `fxRateToPKR` survives only for foreign-currency records. This
// is the one place where a pounds payment can never end up stored as PKR.
export function normalizePaymentFields(record = {}) {
  const out = { ...record };
  const feeParsed = parseMoneyAmount(out.fee);
  const paidParsed = parseMoneyAmount(out.paymentAmount);
  const fxRaw = out.fxRateToPKR ?? out.exchangeRate;
  if (feeParsed.numeric != null && feeParsed.currency) out.fee = feeParsed.amount;
  if (paidParsed.numeric != null && paidParsed.currency) out.paymentAmount = paidParsed.amount;
  const currency =
    normalizeCurrency(out.currency || out.paymentCurrency) ||
    feeParsed.currency ||
    paidParsed.currency ||
    DEFAULT_CURRENCY;
  out.currency = currency;
  delete out.paymentCurrency;
  delete out.exchangeRate;
  const fxRate = Number(String(fxRaw ?? '').replace(/[^0-9.]/g, ''));
  if (currency === 'PKR' || !(Number.isFinite(fxRate) && fxRate > 0)) {
    delete out.fxRateToPKR;
  } else {
    out.fxRateToPKR = String(fxRate);
  }
  return out;
}

export function getStudentMissingEnrollmentFields(stu, data = {}) {
  if (!stu) {
    return { paymentPending: false, partialPayment: null, missingFields: [], isComplete: true };
  }
  const paymentPending = stu.payment !== 'Paid' && stu.payment !== 'Free';
  const feeNum = parseFeeNumber(stu.fee);
  const paidNum = parseFeeNumber(stu.paymentAmount);
  const partialPayment =
    stu.payment === 'Paid' && feeNum != null && paidNum != null && paidNum < feeNum
      ? { feeNum, paidNum, balance: feeNum - paidNum, currency: getRecordCurrency(stu) }
      : null;

  const stuSlots = (data?.slots || []).filter(
    (sl) =>
      (sl.studentId === stu.id || normalize(sl.studentName) === normalize(stu.name)) &&
      sl.status !== 'Closed' &&
      sl.status !== 'Paused'
  );

  const missingFields = [];
  if (!String(stu.email || '').trim()) {
    missingFields.push('Personal email');
  }
  if (stu.payment !== 'Free' && !String(stu.fee || '').trim()) {
    missingFields.push('Monthly fee');
  }
  if (stu.payment === 'Paid' && !String(stu.paymentAmount || '').trim()) {
    missingFields.push('Amount paid');
  }
  if (!String(stu.plan || '').trim()) {
    missingFields.push('Classes per week / plan');
  }
  if (parseWeekdays(stu.days).length === 0 && !stuSlots.some((sl) => Boolean(sl.weekday))) {
    missingFields.push('Specific class days');
  }
  if (!String(stu.time || '').trim() && !stuSlots.some((sl) => Boolean(sl.time))) {
    missingFields.push('Class time');
  }
  if (!String(stu.teacher || '').trim()) {
    missingFields.push('Class teacher');
  }

  return {
    paymentPending,
    partialPayment,
    missingFields,
    isComplete: !paymentPending && !partialPayment && missingFields.length === 0,
  };
}

// Enrolled students and Active teachers who still have no Zoom account.
// A person counts as assigned when their profile carries a Zoom email OR a
// Zoom Accounts row (Student/Teacher type) is registered under their exact
// name — hydration links the field from such rows, but the name check keeps
// this correct even before that link runs. Single source of truth for the
// AUTO-ZOOM-* tasks, the Tasks reminders, the Zoom Accounts page banner and
// its "Needs a Zoom account" section, so all four always agree.
export function getMissingZoomAssignments(data) {
  const zoomRows = Array.isArray(data?.zoom) ? data.zoom : [];
  const hasZoomAccount = (person, type) => {
    if (String(person?.zoom || '').trim()) return true;
    const pNorm = normalize(person?.name);
    if (!pNorm) return false;
    return zoomRows.some(
      (z) =>
        normalize(z.type) === normalize(type) &&
        pNorm &&
        normalize(z.person) === pNorm &&
        String(z.id || '').trim()
    );
  };
  const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''));
  return {
    students: (data?.students || [])
      .filter((s) => s.status === 'Enrolled' && !hasZoomAccount(s, 'Student'))
      .sort(byName),
    teachers: (data?.teachers || [])
      .filter(
        (t) => (!t.status || t.status === 'Active') && !hasZoomAccount(t, 'Teacher')
      )
      .sort(byName),
  };
}

export function syncEnrollmentAndDemoTasks(next, refDate = todayISO()) {
  if (!next || !Array.isArray(next.tasks)) return next;

  const upsertAutoTask = (id, payload) => {
    const idx = next.tasks.findIndex((t) => t.id === id);
    if (idx >= 0) {
      const existing = next.tasks[idx];
      next.tasks[idx] = {
        ...existing,
        ...payload,
        id,
        status: existing.status === 'Done' ? 'To Do' : existing.status || 'To Do',
        completedAt: '',
        autoGenerated: true,
      };
    } else {
      next.tasks.unshift({
        id,
        status: 'To Do',
        assignee: 'Admin',
        dueDate: payload.dueDate || refDate,
        checklist: [],
        autoGenerated: true,
        ...payload,
      });
    }
  };

  const resolveAutoTask = (id) => {
    const idx = next.tasks.findIndex((t) => t.id === id);
    if (idx >= 0 && next.tasks[idx].status !== 'Done') {
      next.tasks[idx] = {
        ...next.tasks[idx],
        status: 'Done',
        completedAt: refDate,
      };
    }
  };

  const missingZoomNow = getMissingZoomAssignments(next);
  const missingStuZoomIds = new Set(missingZoomNow.students.map((s) => s.id));
  const missingTeaZoomIds = new Set(missingZoomNow.teachers.map((t) => t.id));

  for (const stu of next.students || []) {
    const payTaskId = `AUTO-PAY-${stu.id}`;
    const enrTaskId = `AUTO-ENR-${stu.id}`;
    const emailTaskId = `AUTO-EMAIL-${stu.id}`;
    const zoomTaskId = `AUTO-ZOOM-STU-${stu.id}`;
    const quotaTaskId = `AUTO-FEE-PAUSE-${stu.id}`;
    if (stu.status !== 'Enrolled') {
      resolveAutoTask(payTaskId);
      resolveAutoTask(enrTaskId);
      resolveAutoTask(emailTaskId);
      resolveAutoTask(zoomTaskId);
      resolveAutoTask(quotaTaskId);
      continue;
    }

    // Monthly class quota: once the fee cycle's classes are complete and the
    // fee is unpaid, attendance is paused and a payment task stays open.
    const quotaStatus = getStudentQuotaStatus(next, stu, refDate);
    if (quotaStatus?.paused) {
      upsertAutoTask(quotaTaskId, {
        title: `Fee payment paused classes for ${stu.name}`,
        category: 'Payment',
        priority: 'High',
        linkedTable: 'students',
        linkedId: stu.id,
        linkedName: stu.name,
        dueDate: refDate,
        notes: `${quotaStatus.completed} of ${quotaStatus.monthlyQuota} monthly classes completed for this fee cycle. Attendance is paused until the fee payment is recorded as Paid.`,
      });
    } else {
      resolveAutoTask(quotaTaskId);
    }

    const check = getStudentMissingEnrollmentFields(stu, next);
    if (check.paymentPending || check.partialPayment) {
      const title = check.partialPayment
        ? `Collect remaining fee balance for ${stu.name}`
        : `Pending payment — collect fee from ${stu.name}`;
      const notes = check.partialPayment
        ? `Paid ${fmtMoney(check.partialPayment.paidNum, stu)} of ${fmtMoney(check.partialPayment.feeNum, stu)}. Remaining balance: ${fmtMoney(check.partialPayment.balance, stu)}.`
        : `Fee: ${stu.fee || 'Not set'} · Plan: ${stu.plan || 'Not set'} · Payment status: ${
            stu.payment || 'Pending'
          }. Confirm payment once received.`;
      upsertAutoTask(payTaskId, {
        title,
        category: 'Payment',
        priority: stu.paymentProof ? 'High' : 'Urgent',
        linkedTable: 'students',
        linkedId: stu.id,
        linkedName: stu.name,
        dueDate: stu.joined || refDate,
        notes,
      });
    } else {
      resolveAutoTask(payTaskId);
    }

    const emailMissing = !String(stu.email || '').trim();
    if (emailMissing) {
      upsertAutoTask(emailTaskId, {
        title: `Add personal email for ${stu.name}`,
        category: 'Enrollment',
        priority: 'Medium',
        linkedTable: 'students',
        linkedId: stu.id,
        linkedName: stu.name,
        dueDate: stu.joined || refDate,
        notes: 'Personal email is required for enrolled students. This task stays open until the email is added.',
      });
    } else {
      resolveAutoTask(emailTaskId);
    }

    if (missingStuZoomIds.has(stu.id)) {
      const stuHasActiveSlot = (next.slots || []).some(
        (sl) =>
          sl.status === 'Active' &&
          (sl.studentId === stu.id || normalize(sl.studentName) === normalize(stu.name))
      );
      upsertAutoTask(zoomTaskId, {
        title: `Assign Zoom account to ${stu.name}`,
        category: 'Zoom & Setup',
        priority: stuHasActiveSlot ? 'High' : 'Medium',
        linkedTable: 'students',
        linkedId: stu.id,
        linkedName: stu.name,
        dueDate: stu.joined || refDate,
        notes: `${stu.name} has no Zoom account email assigned yet. Add the Zoom account email on the student profile (or in Zoom Accounts) so class/demo meeting links and auto-attendance can match this student. This task stays open until an account is assigned.`,
      });
    } else {
      resolveAutoTask(zoomTaskId);
    }

    const otherMissing = check.missingFields.filter((f) => f !== 'Personal email');
    if (otherMissing.length > 0) {
      const checklist = otherMissing.map((label, idx) => ({
        id: `CHK-${stu.id}-${idx}`,
        text: `Record ${label.toLowerCase()}`,
        done: false,
      }));
      upsertAutoTask(enrTaskId, {
        title: `Complete enrollment details for ${stu.name}`,
        category: 'Enrollment',
        priority: 'High',
        linkedTable: 'students',
        linkedId: stu.id,
        linkedName: stu.name,
        dueDate: stu.joined || refDate,
        notes: `Missing required enrollment info: ${otherMissing.join(', ')}.`,
        checklist,
      });
    } else {
      resolveAutoTask(enrTaskId);
    }
  }

  for (const demo of next.demos || []) {
    const demoTaskId = `AUTO-DEMO-STATUS-${demo.id}`;
    if (demo.date && demo.date < refDate && (!demo.status || demo.status === 'Scheduled')) {
      upsertAutoTask(demoTaskId, {
        title: `Update demo status: ${demo.name}`,
        category: 'Demo Follow-up',
        priority: 'High',
        linkedTable: 'demos',
        linkedId: demo.id,
        linkedName: demo.name,
        dueDate: demo.date,
        notes: `Demo on ${demo.date} (${demo.time || 'time TBD'}) is still marked Scheduled. Update status to Done, Successful, No show, Not joining, or Cancelled.`,
      });
    } else {
      resolveAutoTask(demoTaskId);
    }
  }

  for (const tea of next.teachers || []) {
    const zoomTaskId = `AUTO-ZOOM-TEA-${tea.id}`;
    const isActiveTeacher = !tea.status || tea.status === 'Active';
    if (isActiveTeacher && missingTeaZoomIds.has(tea.id)) {
      const teaHasActiveSlot = (next.slots || []).some(
        (sl) => sl.status === 'Active' && normalize(sl.teacher) === normalize(tea.name)
      );
      upsertAutoTask(zoomTaskId, {
        title: `Assign Zoom account to ${tea.name}`,
        category: 'Zoom & Setup',
        priority: teaHasActiveSlot ? 'High' : 'Medium',
        linkedTable: 'teachers',
        linkedId: tea.id,
        linkedName: tea.name,
        dueDate: refDate,
        notes: `${tea.name} has no Zoom account email assigned yet. Add the Zoom account email on the teacher profile (or in Zoom Accounts) so meeting links and auto-attendance can match this teacher. This task stays open until an account is assigned.`,
      });
    } else {
      resolveAutoTask(zoomTaskId);
    }
  }

  // Resolve orphaned auto-tasks if linked student or demo was deleted
  const stuIdSet = new Set((next.students || []).map((s) => s.id));
  const demoIdSet = new Set((next.demos || []).map((d) => d.id));
  const teaIdSet = new Set((next.teachers || []).map((t) => t.id));
  for (const t of next.tasks) {
    if (t.status === 'Done') continue;
    if (
      (t.id.startsWith('AUTO-PAY-') ||
        t.id.startsWith('AUTO-ENR-') ||
        t.id.startsWith('AUTO-EMAIL-') ||
        t.id.startsWith('AUTO-FEE-PAUSE-') ||
        t.id.startsWith('AUTO-ZOOM-STU-')) &&
      !stuIdSet.has(t.linkedId)
    ) {
      resolveAutoTask(t.id);
    } else if (t.id.startsWith('AUTO-ZOOM-TEA-') && !teaIdSet.has(t.linkedId)) {
      resolveAutoTask(t.id);
    } else if (t.id.startsWith('AUTO-DEMO-STATUS-') && !demoIdSet.has(t.linkedId)) {
      resolveAutoTask(t.id);
    }
  }

  return next;
}

export function computeIntakeAttention(row, data) {
  if (!row) return '';
  if (row.rosterStatus !== 'Enrolled') {
    return /verify identity/i.test(row.needsAttention || '') ? row.needsAttention : '';
  }
  const flags = [];
  if (row.payment !== 'Paid' && row.payment !== 'Free') flags.push('Verify payment');
  if (row.payment !== 'Free' && !String(row.fee || '').trim()) flags.push('Set monthly fee');
  if (row.payment === 'Paid' && !String(row.paymentAmount || '').trim()) flags.push('Record amount paid');
  if (!String(row.plan || '').trim()) flags.push('Set classes per week');
  if (!row.teacher) flags.push('Assign class teacher');
  const hasActiveSlot = (data?.slots || []).some(
    (sl) =>
      sl.status === 'Active' &&
      (sl.studentId === row.id || normalize(sl.studentName) === normalize(row.name))
  );
  if (!hasActiveSlot && parseWeekdays(row.days).length === 0) flags.push('Set class days & timetable');
  return flags.join(' · ');
}

export function getAttendanceHeadlineCounts(data, refDate = todayISO()) {
  const sessions = (data?.sessions || []).filter((s) => !s.cancelled);
  const presentCount = sessions.filter((s) => s.studentMark === 'Present').length;
  const pendingCount = getPendingAttendance(data, refDate).length;
  const heldCount = sessions.filter((s) => s.teacherMark === 'Present').length;
  const openTasksCount = (data?.tasks || []).filter((t) => t.status !== 'Done').length;
  const upcomingEventsCount = (data?.events || []).filter(
    (e) => e.status !== 'Cancelled' && (!e.date || e.date >= refDate)
  ).length;
  const autoAlertsCount = getAutoOperationalTasks(data, refDate).length;
  return {
    presentCount,
    pendingCount,
    heldCount,
    openTasksCount,
    upcomingEventsCount,
    autoAlertsCount,
    totalActionableCount: openTasksCount + upcomingEventsCount + autoAlertsCount,
  };
}

export function recurringFor(date, data) {
  if (!date || !data?.slots) return [];
  const d = new Date(`${date}T12:00:00`);
  if (Number.isNaN(d.getTime())) return [];
  const weekday = d.toLocaleDateString('en', { weekday: 'long' });

  return data.slots.filter((slot) => {
    if (slot.status !== 'Active' || slot.weekday !== weekday) return false;
    const stu = findStudentFor(data.students || [], slot.studentId || slot.studentName);
    // A weekly class never runs before the student joined, even when the slot
    // itself was saved with an earlier start date.
    const joined = stu?.joined || '';
    const effectiveFrom =
      slot.from && joined ? (slot.from > joined ? slot.from : joined) : slot.from || joined || '';
    if (effectiveFrom > date) return false;
    if (slot.until && slot.until < date) return false;
    if (stu && ['Paused', 'Withdrawn', 'Follow-up'].includes(stu.status)) return false;
    const tea = findTeacherFor(data.teachers || [], slot.teacher);
    if (tea && tea.status && tea.status !== 'Active') return false;
    return true;
  });
}

export function getDaySessions(date, data) {
  const persisted = (data?.sessions || []).filter((s) => s.date === date && !s.cancelled);
  const templates = recurringFor(date, data)
    // Only hide the template when *this* weekly class already has a session
    // that day. Matching by student alone hid a student's second class.
    .filter((slot) => !findPersistedSessionForSlotOnDate(data, slot, date))
    .map((slot) => ({
      // Date in the id: the same weekly class appears on many past dates, and
      // duplicate React keys/DOM ids made rows indistinguishable.
      id: `template-${slot.id}-${date}`,
      slotId: slot.id,
      student: slot.studentId || findStudentFor(data.students || [], slot.studentName)?.id || '',
      name: slot.studentName,
      type: 'Class',
      date,
      time: slot.time || '',
      duration: Number(slot.duration) || 30,
      teacher: slot.teacher || '',
      status: 'Not created',
      studentMark: '',
      teacherMark: '',
      reviewed: false,
      notes: '',
      template: true,
    }));

  return [...persisted, ...templates].sort((a, b) => (a.time || '').localeCompare(b.time || ''));
}

export function getPendingAttendance(data, refDate = todayISO()) {
  const persisted = (data?.sessions || []).filter((s) => isSessionPending(s, refDate));
  // Scheduled past classes that were never loaded are pending too (the same
  // rows the Overdue tab now lists), so the badge matches what is really left.
  const virtual = getUnmarkedPastTemplates(data, refDate);
  return [...persisted, ...virtual].sort(
    (a, b) => (b.date || '').localeCompare(a.date || '') || (a.time || '').localeCompare(b.time || '')
  );
}

// Past scheduled classes that were never turned into a session: they only exist
// as generated template rows, so without this they never appear in Overdue and
// their attendance is silently missing forever. Bounded to a recent window so
// the list (and the AI snapshot) stays small.
export const UNMARKED_TEMPLATE_LOOKBACK_DAYS = 60;
const unmarkedTemplateCache = new WeakMap();
export function getUnmarkedPastTemplates(
  data,
  refDate = todayISO(),
  days = UNMARKED_TEMPLATE_LOOKBACK_DAYS
) {
  if (!data || typeof data !== 'object') return [];
  const cacheKey = `${refDate}|${days}`;
  const cached = unmarkedTemplateCache.get(data);
  if (cached && cached.key === cacheKey) return cached.rows;
  const rows = [];
  for (let d = shiftDate(refDate, -days); d < refDate; d = shiftDate(d, 1)) {
    for (const row of getDaySessions(d, data)) {
      if (row.template) rows.push(row);
    }
  }
  unmarkedTemplateCache.set(data, { key: cacheKey, rows });
  return rows;
}

export function getOverdueSessions(data, refDate = todayISO()) {
  const persisted = (data?.sessions || []).filter(
    (s) =>
      s.date &&
      !s.cancelled &&
      s.date < refDate &&
      (!MARK_SET.has(s.studentMark) ||
        (s.type !== 'Demo' && !MARK_SET.has(s.teacherMark)))
  );
  return [...persisted, ...getUnmarkedPastTemplates(data, refDate)].sort(
    (a, b) => (b.date || '').localeCompare(a.date || '') || (a.time || '').localeCompare(b.time || '')
  );
}

export function getStudentSummary(student, data) {
  if (!student) return null;
  const sNorm = normalize(student.name);
  const slots = (data?.slots || []).filter(
    (sl) => sl.studentId === student.id || (sNorm && normalize(sl.studentName) === sNorm)
  );
  const sessions = (data?.sessions || [])
    .filter(
      (s) =>
        !s.cancelled &&
        s.type !== 'Demo' &&
        (s.student === student.id || (sNorm && normalize(sessionStudentName(s)) === sNorm))
    )
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  const present = sessions.filter((s) => s.studentMark === 'Present').length;
  const absent = sessions.filter((s) => s.studentMark === 'Absent').length;
  const excused = sessions.filter((s) => s.studentMark === 'Excused').length;
  const markedTotal = present + absent + excused;
  const attendanceRate = markedTotal ? Math.round((present / markedTotal) * 100) : null;
  const pendingCount = sessions.filter((s) => isSessionPending(s)).length;
  const zoomAccount = (data?.zoom || []).find(
    (z) => (student.zoom && z.id === student.zoom) || (sNorm && normalize(z.person) === sNorm)
  );
  const tasks = (data?.tasks || []).filter(
    (t) =>
      t.linkedId === student.id ||
      (sNorm && normalize(t.linkedName).includes(sNorm))
  );
  const events = (data?.events || []).filter(
    (ev) => sNorm && normalize(ev.student) === sNorm
  );
  const coverupLedger = getStudentCoverupLedger(student, data);

  return {
    slots,
    activeSlots: slots.filter((sl) => sl.status === 'Active'),
    reviewSlots: slots.filter((sl) => sl.status === 'Review'),
    sessions,
    present,
    absent,
    excused,
    markedTotal,
    attendanceRate,
    pendingCount,
    quotaStatus: getStudentQuotaStatus(data, student),
    zoomAccount,
    tasks,
    events,
    coverupLedger,
    coverupCompletedCount: coverupLedger.completedCoverupCount,
    coverupScheduledCount: coverupLedger.scheduledCoverupCount,
    needsCoverupCount: coverupLedger.needsCoverupCount,
  };
}

export function getTeacherPayoutReport(data, { month = '' } = {}) {
  const byNorm = new Map();
  const ensureTeacher = (name, meta = null) => {
    const cleanName = String(name || '').trim();
    const tNorm = normalize(cleanName);
    if (!tNorm) return null;
    if (!byNorm.has(tNorm)) {
      byNorm.set(tNorm, {
        id: meta?.id || tNorm,
        name: meta?.name || cleanName,
        status: meta?.status || 'Active',
        teacherObj: meta || null,
        sessions: [],
        demos: [],
      });
    } else if (meta && !byNorm.get(tNorm).teacherObj) {
      const entry = byNorm.get(tNorm);
      entry.id = meta.id || entry.id;
      entry.name = meta.name || entry.name;
      entry.status = meta.status || entry.status;
      entry.teacherObj = meta;
    }
    return byNorm.get(tNorm);
  };

  for (const t of data?.teachers || []) ensureTeacher(t.name, t);

  for (const s of data?.sessions || []) {
    if (s.cancelled || s.type === 'Demo' || !s.teacher) continue;
    if (month && !(s.date || '').startsWith(month)) continue;
    const entry = ensureTeacher(s.teacher);
    if (entry) entry.sessions.push(s);
  }

  for (const d of data?.demos || []) {
    if (d.status === 'Cancelled' || !d.teacher) continue;
    if (month && !(d.date || '').startsWith(month)) continue;
    const entry = ensureTeacher(d.teacher);
    if (entry) entry.demos.push(d);
  }

  const byDateDesc = (a, b) =>
    (b.date || '').localeCompare(a.date || '') || (a.time || '').localeCompare(b.time || '');

  const rows = [];
  let totalPayable = 0;
  let totalRegular = 0;
  let totalCoverup = 0;
  let totalNotConducted = 0;
  let totalTeacherPresentNotConducted = 0;
  let totalDemosConducted = 0;
  let totalDemosScheduled = 0;
  let totalTeacherPresent = 0;
  let totalTeacherAbsent = 0;
  let totalTeacherExcused = 0;

  for (const entry of byNorm.values()) {
    // A future class can never be payable, even if bad data marked it
    // conducted: pay only classes whose date has arrived.
    const today = todayISO();
    const conductedList = entry.sessions
      .filter((s) => isSessionConducted(s) && (!s.date || s.date <= today))
      .sort(byDateDesc);
    const conductedRegular = conductedList.filter((s) => s.type !== 'Coverup').length;
    const conductedCoverup = conductedList.filter((s) => s.type === 'Coverup').length;
    const payableClasses = conductedList.length;

    const notConductedList = entry.sessions
      // Only classes with an actual mark: a scheduled coverup saved with
      // conducted:false is not a "not conducted" class yet.
      .filter(
        (s) =>
          !isSessionConducted(s) &&
          (MARK_SET.has(s.studentMark) || MARK_SET.has(s.teacherMark))
      )
      .sort(byDateDesc);
    const notConductedMarked = notConductedList.length;
    const teacherPresentButNotConducted = notConductedList.filter(
      (s) => s.teacherMark === 'Present'
    ).length;

    const teacherPresent = entry.sessions.filter((s) => s.teacherMark === 'Present').length;
    const teacherAbsent = entry.sessions.filter((s) => s.teacherMark === 'Absent').length;
    const teacherExcused = entry.sessions.filter((s) => s.teacherMark === 'Excused').length;
    const teacherMarkedTotal = teacherPresent + teacherAbsent + teacherExcused;
    const punctualityRate =
      teacherMarkedTotal > 0 ? Math.round((teacherPresent / teacherMarkedTotal) * 100) : null;

    const demosList = entry.demos.filter((d) => isDemoConducted(d)).sort(byDateDesc);
    const demosConducted = demosList.length;
    const demosScheduled = entry.demos.filter((d) => d.status === 'Scheduled').length;

    totalPayable += payableClasses;
    totalRegular += conductedRegular;
    totalCoverup += conductedCoverup;
    totalNotConducted += notConductedMarked;
    totalTeacherPresentNotConducted += teacherPresentButNotConducted;
    totalDemosConducted += demosConducted;
    totalDemosScheduled += demosScheduled;
    totalTeacherPresent += teacherPresent;
    totalTeacherAbsent += teacherAbsent;
    totalTeacherExcused += teacherExcused;

    rows.push({
      id: entry.id,
      name: entry.name,
      status: entry.status,
      teacherObj: entry.teacherObj,
      payableClasses,
      conductedRegular,
      conductedCoverup,
      notConductedMarked,
      teacherPresentButNotConducted,
      demosConducted,
      demosScheduled,
      teacherPresent,
      teacherAbsent,
      teacherExcused,
      teacherMarkedTotal,
      punctualityRate,
      conductedList,
      notConductedList,
      demosList,
    });
  }

  rows.sort(
    (a, b) =>
      b.payableClasses - a.payableClasses ||
      b.demosConducted - a.demosConducted ||
      a.name.localeCompare(b.name)
  );

  const totalMarked = totalTeacherPresent + totalTeacherAbsent + totalTeacherExcused;
  return {
    rows,
    totals: {
      payableClasses: totalPayable,
      conductedRegular: totalRegular,
      conductedCoverup: totalCoverup,
      notConductedMarked: totalNotConducted,
      teacherPresentButNotConducted: totalTeacherPresentNotConducted,
      demosConducted: totalDemosConducted,
      demosScheduled: totalDemosScheduled,
      teacherPresent: totalTeacherPresent,
      teacherAbsent: totalTeacherAbsent,
      teacherExcused: totalTeacherExcused,
      avgPunctualityRate: totalMarked > 0 ? Math.round((totalTeacherPresent / totalMarked) * 100) : null,
    },
  };
}

export function getTeacherSummary(teacher, data) {
  if (!teacher) return null;
  const tNorm = normalize(teacher.name);
  const students = (data?.students || []).filter(
    (s) => tNorm && normalize(s.teacher) === tNorm && s.status === 'Enrolled'
  );
  const slots = (data?.slots || []).filter(
    (sl) => tNorm && normalize(sl.teacher) === tNorm && ['Active', 'Review'].includes(sl.status)
  );
  const todaySessions = getDaySessions(todayISO(), data).filter(
    (s) => tNorm && normalize(s.teacher) === tNorm
  );
  const upcomingDemos = (data?.demos || []).filter(
    (d) => d.date >= todayISO() && d.status !== 'Cancelled' && tNorm && normalize(d.teacher) === tNorm
  );
  const zoomAccount = (data?.zoom || []).find(
    (z) => (teacher.zoom && z.id === teacher.zoom) || (tNorm && normalize(z.person) === tNorm)
  );
  const sessions = (data?.sessions || []).filter(
    (s) => tNorm && normalize(s.teacher) === tNorm && !s.cancelled && s.type !== 'Demo'
  );
  const conductedCount = sessions.filter((s) => isSessionConducted(s)).length;
  const teachingHours = getTeacherWeeklyHours(teacher);
  const teachingHoursLabel = teachingHours ? formatWeeklyHours(teachingHours) : '';
  const teacherPresent = sessions.filter((s) => s.teacherMark === 'Present').length;
  const teacherAbsent = sessions.filter((s) => s.teacherMark === 'Absent').length;
  const teacherExcused = sessions.filter((s) => s.teacherMark === 'Excused').length;
  const teacherMarked = teacherPresent + teacherAbsent + teacherExcused;
  const punctualityRate = teacherMarked > 0 ? Math.round((teacherPresent / teacherMarked) * 100) : null;
  const demosConducted = (data?.demos || []).filter(
    (d) => tNorm && normalize(d.teacher) === tNorm && isDemoConducted(d)
  ).length;
  const pendingCount = sessions.filter((s) => isSessionPending(s)).length;

  return {
    students,
    slots,
    todaySessions,
    upcomingDemos,
    zoomAccount,
    heldCount: conductedCount,
    conductedCount,
    demosConducted,
    teacherPresent,
    teacherAbsent,
    teacherExcused,
    punctualityRate,
    pendingCount,
    teachingHours,
    teachingHoursLabel,
  };
}

/**
 * Detailed, synced view of a teacher's assigned students and weekly classes.
 * Students are the union of (a) enrolled Students whose teacher field matches
 * and (b) students linked through this teacher's active/review weekly slots.
 * Classes are this teacher's active/review weekly slots, each enriched with
 * the synced student record (course, payment, status) when found.
 */
export function getTeacherStudentsAndClasses(teacher, data) {
  if (!teacher) return { students: [], slots: [], demos: [], todaySessions: [] };
  const tNorm = normalize(teacher.name);
  const allStudents = data?.students || [];
  const slots = (data?.slots || [])
    .filter((sl) => tNorm && normalize(sl.teacher) === tNorm && ['Active', 'Review'].includes(sl.status))
    .slice()
    .sort(
      (a, b) =>
        WEEKDAYS.indexOf(a.weekday) - WEEKDAYS.indexOf(b.weekday) ||
        String(a.time || '').localeCompare(String(b.time || '')) ||
        String(a.studentName || '').localeCompare(String(b.studentName || ''))
    );

  const byKey = new Map();
  const addStudent = (stu, extra = {}) => {
    if (!stu || !stu.name) return;
    const key = stu.id ? `id:${stu.id}` : `name:${normalize(stu.name)}`;
    const existing = byKey.get(key);
    if (existing) {
      existing._fromStudentRecord = existing._fromStudentRecord || extra._fromStudentRecord;
      existing._fromSlot = existing._fromSlot || extra._fromSlot;
      return;
    }
    byKey.set(key, { ...stu, ...extra });
  };

  allStudents
    .filter((s) => tNorm && normalize(s.teacher) === tNorm && s.status === 'Enrolled')
    .forEach((s) => addStudent(s, { _fromStudentRecord: true }));

  slots.forEach((sl) => {
    const stu =
      findStudentFor(allStudents, sl.studentId) ||
      (sl.studentName ? findStudentFor(allStudents, sl.studentName) : null);
    if (stu) {
      addStudent(stu, { _fromSlot: true });
    } else if (sl.studentName) {
      addStudent(
        { id: sl.studentId || '', name: sl.studentName, status: 'Enrolled' },
        { _fromSlot: true }
      );
    }
  });

  const students = [...byKey.values()].sort((a, b) =>
    String(a.name || '').localeCompare(String(b.name || ''))
  );

  const enrichedSlots = slots.map((sl) => {
    const stu =
      findStudentFor(allStudents, sl.studentId) ||
      (sl.studentName ? findStudentFor(allStudents, sl.studentName) : null);
    return {
      ...sl,
      student: stu || null,
      studentDisplayName: stu?.name || sl.studentName || 'Student',
    };
  });

  const summary = getTeacherSummary(teacher, data);
  return {
    students,
    slots: enrichedSlots,
    demos: summary?.upcomingDemos || [],
    todaySessions: summary?.todaySessions || [],
  };
}

export function checkTeacherAvailability(
  data,
  teacherName,
  date,
  startTime,
  endTime,
  excludeId = '',
  options = {}
) {
  const {
    bookingKind = 'demo',
    excludeTable = '',
    excludeStudentId = '',
    excludeStudentName = '',
    duration = 30,
    ignoreCompletedSameStudentDemo = false,
    candidateRecord = null,
  } = options;

  const emptyResult = {
    available: true,
    conflict: null,
    conflicts: [],
    freedByAbsence: [],
    sharedWith: [],
    canFreeByAbsence: false,
    regularTargetsToMark: [],
    label: 'Unchecked',
    outsideHours: [],
    hoursViolation: null,
  };

  const tNorm = normalize(teacherName);
  // Coverup classes exist only to replace a missed class, so they reserve just
  // their own class time instead of the 1-hour booking window: a coverup may
  // run back-to-back with a regular class on the same day, while a real time
  // overlap still blocks it.
  const bookingWindow =
    bookingKind === 'coverup' ? 0 : MIN_TEACHER_WINDOW_MINUTES;
  const range = getTimeRange(startTime, endTime, duration, bookingWindow);
  if (!tNorm || !date || range.start == null) return emptyResult;

  const weekday = weekdayOfDate(date);
  const hoursCheck = checkTeacherHoursForDay(
    data,
    teacherName,
    weekday,
    startTime,
    endTime,
    duration,
    bookingKind === 'coverup' ? Number(duration) || 30 : MIN_TEACHER_WINDOW_MINUTES
  );
  const outsideHours = hoursCheck.outside
    ? [
        {
          kind: 'Teacher Hours',
          weekday,
          date,
          time: startTime,
          end: endTime || '',
          label: teacherName,
          dayHours: hoursCheck.dayHours || null,
          teacherHoursLabel: formatWeeklyHours(hoursCheck.teacher),
        },
      ]
    : [];
  const conflicts = [];
  const freedByAbsence = [];
  const sharedWith = [];

  // 1. Dated classes, coverup classes & demo sessions
  for (const s of data?.sessions || []) {
    if (excludeId && (!excludeTable || excludeTable === 'sessions') && s.id === excludeId) continue;
    if (s.cancelled || s.date !== date || !s.time || normalize(s.teacher) !== tNorm) continue;
    // Only the edited class itself is excluded (above). Other classes of the
    // same student must still be checked: a student cannot be in two places
    // at once, and duplicate sessions must be visible as conflicts.
    const sRange = getTimeRange(s.time, s.end, s.duration || 30, bookingWindow);
    if (!rangesOverlap(range.start, range.end, sRange.start, sRange.end)) continue;

    if (bookingKind === 'demo' && s.type !== 'Demo' && s.type !== 'Coverup' && isAbsenceMark(s.studentMark)) {
      freedByAbsence.push({
        kind: 'Regular Class',
        id: s.id,
        table: 'sessions',
        label: sessionStudentName(s),
        time: s.time,
        end: s.end || '',
        mark: s.studentMark,
      });
      continue;
    }

    if (candidateRecord) {
      const sharedMatch = isApprovedSharedPair(data, candidateRecord, s, range.start, sRange.start);
      if (sharedMatch) {
        sharedWith.push({
          kind: s.type === 'Demo' ? 'Demo' : s.type === 'Coverup' ? 'Coverup Class' : 'Regular Class',
          label: sessionStudentName(s),
          relationType: sharedMatch.relationType,
        });
        continue;
      }
    }

    const canFreeForDemo = bookingKind === 'demo' && s.type !== 'Demo' && s.type !== 'Coverup';
    const isBufferOverlap = !rangesOverlap(range.start, range.actualEnd, sRange.start, sRange.actualEnd);
    conflicts.push({
      kind: s.type === 'Demo' ? 'Demo' : s.type === 'Coverup' ? 'Coverup Class' : 'Regular Class',
      id: s.id,
      table: 'sessions',
      label: sessionStudentName(s),
      time: s.time,
      end: s.end || '',
      isBufferOverlap,
      canFreeForDemo,
      absenceTarget: canFreeForDemo ? s : null,
    });
  }

  // 2. Recurring weekly classes matching that weekday & active date window
  for (const sl of data?.slots || []) {
    if (excludeId && (!excludeTable || excludeTable === 'slots') && sl.id === excludeId) continue;
    if (!['Active', 'Review'].includes(sl.status)) continue;
    if (isStudentStopped(data, sl.studentId, sl.studentName)) continue;
    if (sl.weekday !== weekday || !sl.time || normalize(sl.teacher) !== tNorm) continue;
    if (sl.from && sl.from > date) continue;
    if (sl.until && sl.until < date) continue;
    if (
      bookingKind === 'class' &&
      (excludeStudentId || excludeStudentName) &&
      isSameStudentEntity(excludeStudentId, excludeStudentName, sl.studentId, sl.studentName)
    ) {
      continue;
    }
    const slRange = getTimeRange(sl.time, sl.end, sl.duration || 30, bookingWindow);
    if (!rangesOverlap(range.start, range.end, slRange.start, slRange.end)) continue;

    const existingSess = findPersistedSessionForSlotOnDate(data, sl, date);
    if (existingSess) {
      if (existingSess.cancelled || (bookingKind === 'demo' && isAbsenceMark(existingSess.studentMark))) {
        freedByAbsence.push({
          kind: 'Regular Class',
          id: existingSess.id,
          table: 'sessions',
          label: sl.studentName || sl.id,
          time: sl.time,
          end: sl.end || '',
          mark: existingSess.cancelled ? 'Cancelled' : existingSess.studentMark,
        });
        continue;
      }
      if (normalize(existingSess.teacher) === tNorm) continue;
    }

    if (candidateRecord) {
      const sharedMatch = isApprovedSharedPair(data, candidateRecord, sl, range.start, slRange.start);
      if (sharedMatch) {
        sharedWith.push({
          kind: 'Regular Class',
          label: sl.studentName || sl.id,
          relationType: sharedMatch.relationType,
        });
        continue;
      }
    }

    const stuId = sl.studentId || findStudentFor(data?.students || [], sl.studentName)?.id || '';
    const templateTarget = {
      id: `template-${sl.id}`,
      slotId: sl.id,
      student: stuId,
      name: sl.studentName,
      type: 'Class',
      date,
      time: sl.time || '',
      duration: Number(sl.duration) || 30,
      teacher: sl.teacher || '',
      template: true,
    };
    const canFreeForDemo = bookingKind === 'demo';
    const isBufferOverlap = !rangesOverlap(range.start, range.actualEnd, slRange.start, slRange.actualEnd);
    conflicts.push({
      kind: 'Regular Class',
      id: sl.id,
      table: 'slots',
      label: sl.studentName || sl.id,
      time: sl.time,
      end: sl.end || '',
      isBufferOverlap,
      canFreeForDemo,
      absenceTarget: canFreeForDemo ? templateTarget : null,
    });
  }

  // 3. Scheduled & existing demos on that date
  for (const d of data?.demos || []) {
    if (excludeId && (!excludeTable || excludeTable === 'demos') && d.id === excludeId) continue;
    if (d.status === 'Cancelled' || d.date !== date || !d.time || normalize(d.teacher) !== tNorm) continue;
    if (
      ignoreCompletedSameStudentDemo &&
      (excludeStudentId || excludeStudentName) &&
      isSameStudentEntity('', excludeStudentName, '', d.name) &&
      (['Done', 'Successful'].includes(d.status) || d.enrollment === 'Enrolled')
    ) {
      continue;
    }
    const dRange = getTimeRange(d.time, d.end, 30, bookingWindow);
    if (!rangesOverlap(range.start, range.end, dRange.start, dRange.end)) continue;

    if (candidateRecord) {
      const sharedMatch = isApprovedSharedPair(data, candidateRecord, d, range.start, dRange.start);
      if (sharedMatch) {
        sharedWith.push({
          kind: 'Demo',
          label: d.name || d.id,
          relationType: sharedMatch.relationType,
        });
        continue;
      }
    }

    const isBufferOverlap = !rangesOverlap(range.start, range.actualEnd, dRange.start, dRange.actualEnd);
    conflicts.push({
      kind: 'Demo',
      id: d.id,
      table: 'demos',
      label: d.name || d.id,
      time: d.time,
      end: d.end || '',
      isBufferOverlap,
      canFreeForDemo: false,
      absenceTarget: null,
    });
  }

  const available = conflicts.length === 0;
  const canFreeByAbsence = conflicts.length > 0 && conflicts.every((c) => c.canFreeForDemo);
  const regularTargetsToMark = conflicts
    .filter((c) => c.canFreeForDemo && c.absenceTarget)
    .map((c) => c.absenceTarget);

  const hoursViolation = outsideHours.length
    ? hoursViolationLabel(teacherName, weekday, hoursCheck.dayHours, startTime, endTime, duration)
    : null;

  let label = 'Available';
  if (hoursViolation) {
    label = conflictFreeLabel(hoursViolation);
  } else if (!available) {
    const first = conflicts[0];
    label = first.isBufferOverlap
      ? `Unavailable · Within 1-hr gap (${first.kind}: ${first.label} at ${first.time})`
      : `Unavailable · Conflict (${first.kind}: ${first.label} at ${first.time})`;
  } else if (sharedWith.length > 0) {
    label = `Available · Shared ${sharedWith[0].relationType} with ${sharedWith[0].label} (Confirmed)`;
  } else if (freedByAbsence.length > 0) {
    label = `Available (freed by ${freedByAbsence[0].label} marked ${freedByAbsence[0].mark})`;
  }

  return {
    available: available && !hoursViolation,
    conflict: conflicts[0] || null,
    conflicts,
    freedByAbsence,
    sharedWith,
    canFreeByAbsence,
    regularTargetsToMark,
    label,
    outsideHours,
    hoursViolation,
  };
}

export function checkTeacherWeeklyAvailability(
  data,
  teacherName,
  weekdays,
  startTime,
  duration = 30,
  options = {}
) {
  const {
    excludeSlotId = '',
    excludeStudentId = '',
    excludeStudentName = '',
    effectiveFrom = '',
    effectiveUntil = '',
    ignoreSameStudentSlots = false,
    candidateRecord = null,
  } = options;

  const uniqueDays = [...new Set((weekdays || []).filter(Boolean))];
  const tNorm = normalize(teacherName);
  const range = getTimeRange(startTime, '', duration, MIN_TEACHER_WINDOW_MINUTES);
  if (!tNorm || !uniqueDays.length || range.start == null) {
    return { available: true, conflict: null, conflicts: [], sharedWith: [], label: 'Unchecked', outsideHours: [], hoursViolation: null };
  }

  const today = todayISO();
  const minDate = effectiveFrom && effectiveFrom > today ? effectiveFrom : today;
  const conflicts = [];
  const sharedWith = [];
  const outsideHours = [];

  // Teacher's saved weekly working hours — one check per requested weekday.
  for (const wd of uniqueDays) {
    const hc = checkTeacherHoursForDay(data, teacherName, wd, startTime, '', duration);
    if (hc.outside) {
      outsideHours.push({
        kind: 'Teacher Hours',
        weekday: wd,
        date: '',
        time: startTime,
        label: teacherName,
        dayHours: hc.dayHours || null,
        teacherHoursLabel: formatWeeklyHours(hc.teacher),
      });
    }
  }

  for (const wd of uniqueDays) {
    // 1. Recurring regular classes on that weekday
    for (const sl of data?.slots || []) {
      if (excludeSlotId && sl.id === excludeSlotId) continue;
      if (!['Active', 'Review'].includes(sl.status)) continue;
      if (isStudentStopped(data, sl.studentId, sl.studentName)) continue;
      if (sl.weekday !== wd || !sl.time) continue;
      if (!datesOverlap(effectiveFrom, effectiveUntil, sl.from, sl.until)) continue;

      const sameStudent =
        (excludeStudentId || excludeStudentName) &&
        isSameStudentEntity(excludeStudentId, excludeStudentName, sl.studentId, sl.studentName);

      if (sameStudent) {
        if (ignoreSameStudentSlots) continue;
        const exactRange = getTimeRange(startTime, '', duration, 0);
        const slExact = getTimeRange(sl.time, sl.end, sl.duration || 30, 0);
        if (rangesOverlap(exactRange.start, exactRange.end, slExact.start, slExact.end)) {
          conflicts.push({
            kind: 'Student Schedule',
            weekday: wd,
            date: '',
            time: sl.time,
            label: sl.studentName || sl.id,
            id: sl.id,
            table: 'slots',
            isBufferOverlap: false,
          });
        }
        continue;
      }

      const slRange = getTimeRange(sl.time, sl.end, sl.duration || 30, MIN_TEACHER_WINDOW_MINUTES);
      if (!rangesOverlap(range.start, range.end, slRange.start, slRange.end)) continue;

      if (normalize(sl.teacher) === tNorm) {
        if (candidateRecord) {
          const sharedMatch = isApprovedSharedPair(data, candidateRecord, sl, range.start, slRange.start);
          if (sharedMatch) {
            sharedWith.push({
              kind: 'Regular Class',
              label: sl.studentName || sl.id,
              relationType: sharedMatch.relationType,
            });
            continue;
          }
        }
        const isBufferOverlap = !rangesOverlap(range.start, range.actualEnd, slRange.start, slRange.actualEnd);
        conflicts.push({
          kind: 'Regular Class',
          weekday: wd,
          date: '',
          time: sl.time,
          label: sl.studentName || sl.id,
          id: sl.id,
          table: 'slots',
          isBufferOverlap,
        });
      }
    }

    // 2. Upcoming demos on matching weekday
    for (const d of data?.demos || []) {
      if (d.status === 'Cancelled' || !d.date || d.date < minDate) continue;
      if (effectiveUntil && d.date > effectiveUntil) continue;
      if (weekdayOfDate(d.date) !== wd || !d.time || normalize(d.teacher) !== tNorm) continue;
      const dRange = getTimeRange(d.time, d.end, 30, MIN_TEACHER_WINDOW_MINUTES);
      if (
        excludeStudentName &&
        isSameStudentEntity('', excludeStudentName, '', d.name) &&
        (['Done', 'Successful'].includes(d.status) || d.enrollment === 'Enrolled' || dRange.start === range.start)
      ) {
        continue;
      }
      if (!rangesOverlap(range.start, range.end, dRange.start, dRange.end)) continue;

      if (candidateRecord) {
        const sharedMatch = isApprovedSharedPair(data, candidateRecord, d, range.start, dRange.start);
        if (sharedMatch) {
          sharedWith.push({
            kind: 'Demo',
            label: d.name || d.id,
            relationType: sharedMatch.relationType,
          });
          continue;
        }
      }

      const isBufferOverlap = !rangesOverlap(range.start, range.actualEnd, dRange.start, dRange.actualEnd);
      conflicts.push({
        kind: 'Demo',
        weekday: wd,
        date: d.date,
        time: d.time,
        label: d.name || d.id,
        id: d.id,
        table: 'demos',
        isBufferOverlap,
      });
    }

    // 3. Upcoming dated sessions (regular & coverup) on matching weekday
    for (const s of data?.sessions || []) {
      if (s.cancelled || isAbsenceMark(s.studentMark) || !s.date || s.date < minDate) continue;
      if (effectiveUntil && s.date > effectiveUntil) continue;
      if (weekdayOfDate(s.date) !== wd || !s.time || normalize(s.teacher) !== tNorm) continue;
      if (
        (excludeStudentId || excludeStudentName) &&
        isSameStudentEntity(excludeStudentId, excludeStudentName, s.student, sessionStudentName(s))
      ) {
        continue;
      }
      const sRange = getTimeRange(s.time, s.end, s.duration || 30, MIN_TEACHER_WINDOW_MINUTES);
      if (!rangesOverlap(range.start, range.end, sRange.start, sRange.end)) continue;

      if (candidateRecord) {
        const sharedMatch = isApprovedSharedPair(data, candidateRecord, s, range.start, sRange.start);
        if (sharedMatch) {
          sharedWith.push({
            kind: s.type === 'Demo' ? 'Demo' : s.type === 'Coverup' ? 'Coverup Class' : 'Regular Class',
            label: sessionStudentName(s),
            relationType: sharedMatch.relationType,
          });
          continue;
        }
      }

      const isBufferOverlap = !rangesOverlap(range.start, range.actualEnd, sRange.start, sRange.actualEnd);
      conflicts.push({
        kind: s.type === 'Demo' ? 'Demo' : s.type === 'Coverup' ? 'Coverup Class' : 'Regular Class',
        weekday: wd,
        date: s.date,
        time: s.time,
        label: sessionStudentName(s),
        id: s.id,
        table: 'sessions',
        isBufferOverlap,
      });
    }
  }

  const seen = new Set();
  const deduped = conflicts.filter((c) => {
    const k = `${c.kind}|${c.weekday}|${normalize(c.label)}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });

  const available = deduped.length === 0;
  const hoursViolation = outsideHours.length
    ? hoursViolationLabel(teacherName, outsideHours[0].weekday, outsideHours[0].dayHours, startTime, '', duration)
    : null;
  const label = available
    ? hoursViolation
      ? conflictFreeLabel(hoursViolation)
      : sharedWith.length > 0
        ? `Available · Shared ${sharedWith[0].relationType} with ${sharedWith[0].label} (Confirmed)`
        : 'Available across selected days (1-hr window clear)'
    : hoursViolation
      ? conflictFreeLabel(hoursViolation)
      : deduped[0].isBufferOverlap
        ? `Unavailable · Within 1-hr gap on ${deduped[0].weekday}${deduped[0].date ? ` (${deduped[0].date})` : ''} at ${deduped[0].time} (${deduped[0].label})`
        : `Unavailable · Conflict on ${deduped[0].weekday}${deduped[0].date ? ` (${deduped[0].date})` : ''} at ${deduped[0].time} (${deduped[0].label})`;

  return {
    available: available && !hoursViolation,
    conflict: deduped[0] || null,
    conflicts: deduped,
    sharedWith,
    label,
    outsideHours,
    hoursViolation,
  };
}

export function getAutoOperationalTasks(data, refDate = todayISO()) {
  const alerts = [];

  // 1. Enrolled students needing payment confirmation, missing enrollment details, or active slots
  for (const stu of (data?.students || []).filter((s) => s.status === 'Enrolled')) {
    const check = getStudentMissingEnrollmentFields(stu, data);
    if (check.paymentPending || check.partialPayment) {
      alerts.push({
        id: `AUTO-PAY-${stu.id}`,
        title: check.partialPayment
          ? `Collect remaining fee balance for ${stu.name}`
          : `Pending payment for ${stu.name}`,
        detail: check.partialPayment
          ? `Paid ${fmtMoney(check.partialPayment.paidNum, stu)} of ${fmtMoney(check.partialPayment.feeNum, stu)} (balance ${fmtMoney(check.partialPayment.balance, stu)}).`
          : stu.paymentProofLabel
            ? `Proof uploaded (${stu.paymentProofLabel}) — confirm Month-1 payment (${stu.fee || 'fee TBD'}).`
            : `Fee ${stu.fee || 'TBD'} · Payment status is ${stu.payment || 'Pending'}.`,
        category: 'Payment',
        priority: stu.paymentProof ? 'High' : 'Urgent',
        linkedTable: 'students',
        linkedId: stu.id,
        linkedName: stu.name,
        targetPage: 'Students',
        actionLabel: 'Open student',
      });
    }
    if (!String(stu.email || '').trim()) {
      alerts.push({
        id: `AUTO-EMAIL-${stu.id}`,
        title: `Add personal email for ${stu.name}`,
        detail: 'Personal email is required for enrolled students.',
        category: 'Enrollment',
        priority: 'Medium',
        linkedTable: 'students',
        linkedId: stu.id,
        linkedName: stu.name,
        targetPage: 'Students',
        actionLabel: 'Add email',
      });
    }
    const otherMissing = check.missingFields.filter((f) => f !== 'Personal email');
    if (otherMissing.length > 0) {
      alerts.push({
        id: `AUTO-ENR-${stu.id}`,
        title: `Complete enrollment details for ${stu.name}`,
        detail: `Missing: ${otherMissing.join(', ')}.`,
        category: 'Enrollment',
        priority: 'High',
        linkedTable: 'students',
        linkedId: stu.id,
        linkedName: stu.name,
        targetPage: 'Students',
        actionLabel: 'Complete details',
      });
    }
    const stuSlots = (data?.slots || []).filter(
      (sl) =>
        (sl.studentId === stu.id || normalize(sl.studentName) === normalize(stu.name)) &&
        sl.status !== 'Closed' &&
        sl.status !== 'Paused'
    );
    if (stuSlots.length === 0) {
      alerts.push({
        id: `AUTO-SLOT-${stu.id}`,
        title: `Set up weekly classes for ${stu.name}`,
        detail: `Enrolled student has no weekly classes scheduled yet (${stu.plan || stu.days || 'plan TBD'}).`,
        category: 'Timetable',
        priority: 'High',
        linkedTable: 'students',
        linkedId: stu.id,
        linkedName: stu.name,
        targetPage: 'Schedule',
        actionLabel: 'Open schedule',
      });
    }
    const quota = getStudentQuotaStatus(data, stu, refDate);
    if (quota?.paused) {
      alerts.push({
        id: `AUTO-FEE-PAUSE-${stu.id}`,
        title: `Fee payment paused classes for ${stu.name}`,
        detail: `${quota.completed} of ${quota.monthlyQuota} monthly classes completed. Attendance stays paused until the fee payment is recorded as Paid.`,
        category: 'Payment',
        priority: 'High',
        linkedTable: 'students',
        linkedId: stu.id,
        linkedName: stu.name,
        targetPage: 'Students',
        actionLabel: 'Record payment',
      });
    }
  }

  // 2. Weekly timetable slots in Review status
  const reviewSlotsByStu = new Map();
  for (const sl of (data?.slots || []).filter(
    (s) => s.status === 'Review' && !isStudentStopped(data, s.studentId, s.studentName)
  )) {
    const key = sl.studentName || sl.studentId;
    if (!reviewSlotsByStu.has(key)) reviewSlotsByStu.set(key, []);
    reviewSlotsByStu.get(key).push(sl);
  }
  for (const [stuName, slList] of reviewSlotsByStu.entries()) {
    const missingTime = slList.some((x) => !x.time || !x.teacher);
    alerts.push({
      id: `AUTO-REV-${normalize(stuName)}`,
      title: `Confirm ${slList.length} weekly class${slList.length > 1 ? 'es' : ''} for ${stuName}`,
      detail: missingTime
        ? `${slList.map((x) => x.weekday).join(', ')} — missing teacher or PKT start time.`
        : `${slList.map((x) => x.weekday).join(', ')} (${slList[0].time} PKT) awaiting confirmation.`,
      category: 'Timetable',
      priority: missingTime ? 'High' : 'Medium',
      linkedTable: 'slots',
      linkedId: slList[0].id,
      linkedName: stuName,
      targetPage: 'Schedule',
      actionLabel: 'Confirm classes',
    });
  }

  // 3. Demos needing teacher, overdue status update, or follow-up
  for (const d of data?.demos || []) {
    if (d.date && d.date < refDate && (!d.status || d.status === 'Scheduled')) {
      alerts.push({
        id: `AUTO-DEMO-STATUS-${d.id}`,
        title: `Update demo status: ${d.name}`,
        detail: `Demo on ${d.date} (${d.time || 'time TBD'}) is still marked Scheduled.`,
        category: 'Demo Follow-up',
        priority: 'High',
        linkedTable: 'demos',
        linkedId: d.id,
        linkedName: d.name,
        targetPage: 'Demos',
        actionLabel: 'Update status',
      });
    } else if (d.status === 'Scheduled' && !d.teacher) {
      alerts.push({
        id: `AUTO-DEMO-TEA-${d.id}`,
        title: `Assign teacher for demo: ${d.name}`,
        detail: `${d.date} ${d.time || ''} PKT · ${d.course || 'Trial class'}`,
        category: 'Demo Follow-up',
        priority: d.date >= refDate ? 'Urgent' : 'High',
        linkedTable: 'demos',
        linkedId: d.id,
        linkedName: d.name,
        targetPage: 'Demos',
        actionLabel: 'Assign demo',
      });
    } else if (d.status === 'Done' && d.enrollment === 'Pending') {
      alerts.push({
        id: `AUTO-DEMO-ENR-${d.id}`,
        title: `Enrollment follow-up after demo: ${d.name}`,
        detail: `${d.teacher || 'Teacher'} completed demo on ${d.date}. ${d.notes || 'Confirm enrollment or payment.'}`,
        category: 'Demo Follow-up',
        priority: 'Medium',
        linkedTable: 'demos',
        linkedId: d.id,
        linkedName: d.name,
        targetPage: 'Demos',
        actionLabel: 'Follow up',
      });
    }
  }

  // 4. Overdue unmarked sessions & unreviewed attendance
  const overdue = getOverdueSessions(data, refDate);
  if (overdue.length > 0) {
    alerts.push({
      id: 'AUTO-ATT-OVERDUE',
      title: `Mark ${overdue.length} unmarked past class${overdue.length === 1 ? '' : 'es'}`,
      detail: `Oldest unmarked class: ${overdue[overdue.length - 1]?.name} (${overdue[overdue.length - 1]?.date}).`,
      category: 'Attendance',
      priority: overdue.length >= 10 ? 'Urgent' : 'High',
      linkedTable: 'sessions',
      linkedId: overdue[0]?.id || '',
      linkedName: overdue[0]?.name || '',
      targetPage: 'Attendance',
      actionLabel: 'Mark attendance',
    });
  }

  const unreviewed = (data?.sessions || []).filter(
    (s) => !s.cancelled && (MARK_SET.has(s.studentMark) || MARK_SET.has(s.teacherMark)) && !s.reviewed
  );
  if (unreviewed.length > 0) {
    alerts.push({
      id: 'AUTO-ATT-REVIEW',
      title: `Confirm attendance for ${unreviewed.length} marked class${unreviewed.length === 1 ? '' : 'es'}`,
      detail: unreviewed.map((s) => `${s.name} (${s.date})`).slice(0, 3).join(', '),
      category: 'Attendance',
      priority: 'Medium',
      linkedTable: 'sessions',
      linkedId: unreviewed[0]?.id || '',
      linkedName: unreviewed[0]?.name || '',
      targetPage: 'Attendance',
      actionLabel: 'Review attendance',
    });
  }

  // 5. Missed regular classes that still need a coverup class. One alert per
  // missed class (not per student) so each leftover class gets its own task.
  for (const { student, missedSession } of getAllCoverupOverview(data).needsCoverup) {
    alerts.push({
      id: `AUTO-COVERUP-${student.id}-${missedSession.id}`,
      title: `Schedule coverup for ${student.name}`,
      detail: `Missed class on ${missedSession.date || 'date TBD'}${
        missedSession.time ? ` at ${missedSession.time} PKT` : ''
      }${missedSession.teacher ? ` with ${missedSession.teacher}` : ''} (${coverupReasonFor(missedSession)}).`,
      category: 'Attendance',
      priority: 'High',
      linkedTable: 'sessions',
      linkedId: missedSession.id || '',
      linkedName: student.name,
      targetPage: 'Attendance',
      actionLabel: 'Schedule coverup',
    });
  }

  // 6. Blocked overlap sessions
  const blocked = (data?.sessions || []).filter(
    (s) => !s.cancelled && /blocked|overlap/i.test(s.bookingCheck || '')
  );
  if (blocked.length > 0) {
    alerts.push({
      id: 'AUTO-SESS-OVERLAP',
      title: `Fix ${blocked.length} overlapping class time${blocked.length === 1 ? '' : 's'}`,
      detail: blocked.map((s) => `${s.name} (${s.date} ${s.time || ''})`).slice(0, 3).join(', '),
      category: 'Timetable',
      priority: 'High',
      linkedTable: 'sessions',
      linkedId: blocked[0]?.id || '',
      linkedName: blocked[0]?.name || '',
      targetPage: 'Attendance',
      actionLabel: 'Check overlaps',
    });
  }

  // 7. Enrolled students / Active teachers with no Zoom account assigned.
  // Mirrors the persisted AUTO-ZOOM-STU-*/AUTO-ZOOM-TEA-* tasks exactly
  // (same id, title, category, linked person) so Tasks dedupes them.
  const missingZoom = getMissingZoomAssignments(data);
  for (const stu of missingZoom.students) {
    const stuHasActiveSlot = (data?.slots || []).some(
      (sl) =>
        sl.status === 'Active' &&
        (sl.studentId === stu.id || normalize(sl.studentName) === normalize(stu.name))
    );
    alerts.push({
      id: `AUTO-ZOOM-STU-${stu.id}`,
      title: `Assign Zoom account to ${stu.name}`,
      detail: `${stu.teacher ? `Teacher: ${stu.teacher} · ` : ''}${stu.course || 'Course not set'} — no Zoom account email assigned yet. Add it on the student profile or in Zoom Accounts.`,
      category: 'Zoom & Setup',
      priority: stuHasActiveSlot ? 'High' : 'Medium',
      linkedTable: 'students',
      linkedId: stu.id,
      linkedName: stu.name,
      targetPage: 'Zoom Accounts',
      actionLabel: 'Assign Zoom',
    });
  }
  for (const tea of missingZoom.teachers) {
    const teaHasActiveSlot = (data?.slots || []).some(
      (sl) => sl.status === 'Active' && normalize(sl.teacher) === normalize(tea.name)
    );
    alerts.push({
      id: `AUTO-ZOOM-TEA-${tea.id}`,
      title: `Assign Zoom account to ${tea.name}`,
      detail: `${tea.subjects || 'Subjects not set'} — no Zoom account email assigned yet. Add it on the teacher profile or in Zoom Accounts.`,
      category: 'Zoom & Setup',
      priority: teaHasActiveSlot ? 'High' : 'Medium',
      linkedTable: 'teachers',
      linkedId: tea.id,
      linkedName: tea.name,
      targetPage: 'Zoom Accounts',
      actionLabel: 'Assign Zoom',
    });
  }

  const rank = { Urgent: 0, High: 1, Medium: 2, Low: 3 };
  return alerts.sort((a, b) => (rank[a.priority] ?? 9) - (rank[b.priority] ?? 9));
}

export function getDayActivity(date = todayISO(), data = {}) {
  const classes = getDaySessions(date, data);
  const demos = (data?.demos || []).filter((d) => d.date === date && d.status !== 'Cancelled');
  const events = (data?.events || []).filter((e) => e.date === date && e.status !== 'Cancelled');

  const items = [
    ...classes.map((s) => ({
      uid: `cl-${date}-${s.id}`,
      layer: 'classes',
      sourceTable: 'sessions',
      sourceId: s.id,
      kind: s.type === 'Coverup' ? 'coverup' : s.type === 'Demo' ? 'demo' : 'class',
      badgeLabel: s.type === 'Coverup' ? 'Coverup Class' : s.type === 'Demo' ? 'Demo Class' : 'Regular Class',
      category: s.type === 'Coverup' ? 'Coverup Class' : s.type === 'Demo' ? 'Demo Class' : 'Regular Class',
      title: sessionStudentName(s),
      subtitle: s.teacher ? `Teacher: ${s.teacher}` : 'Teacher unassigned',
      date,
      time: s.time || '',
      end: s.end || '',
      allDay: !s.time,
      status: s.studentMark || (s.template ? 'Scheduled' : s.status || 'Scheduled'),
      teacher: s.teacher || '',
      student: sessionStudentName(s),
      link: '',
      raw: s,
    })),
    ...demos.map((dm) => ({
      uid: `dm-${dm.id}`,
      layer: 'demos',
      sourceTable: 'demos',
      sourceId: dm.id,
      kind: 'demo',
      badgeLabel: 'Demo Class',
      category: 'Demo Class',
      title: dm.name,
      subtitle: [
        dm.course || 'Trial class',
        dm.teacher || dm.backup1 ? `Teacher: ${dm.teacher || dm.backup1}` : '',
      ]
        .filter(Boolean)
        .join(' · '),
      date,
      time: dm.time || '',
      end: dm.end || '',
      allDay: !dm.time,
      status: dm.status || 'Scheduled',
      teacher: dm.teacher || dm.backup1 || '',
      student: dm.name,
      link: '',
      raw: dm,
    })),
    ...events.map((ev) => ({
      uid: `ev-${ev.id}`,
      layer: 'events',
      sourceTable: 'events',
      sourceId: ev.id,
      kind: 'event',
      badgeLabel: ev.category || 'Academy Event',
      category: ev.category || 'Academy Event',
      title: ev.title,
      subtitle: ev.location || ev.attendees || ev.category || 'Academy Event',
      date,
      time: ev.allDay ? '' : ev.time || '',
      end: ev.allDay ? '' : ev.end || '',
      allDay: Boolean(ev.allDay),
      status: ev.status || 'Scheduled',
      teacher: ev.teacher || '',
      student: ev.student || '',
      link: ev.link || '',
      raw: ev,
    })),
  ].sort((a, b) =>
    a.allDay === b.allDay ? (a.time || '').localeCompare(b.time || '') : a.allDay ? -1 : 1
  );

  return {
    date,
    classes,
    demos,
    events,
    items,
    total: items.length,
  };
}

export function getCalendarEvents(data, { startDate, endDate, layers } = {}) {
  const activeLayers = layers || { events: true, demos: true, classes: true, tasks: true };
  const inRange = (d) => (!startDate || d >= startDate) && (!endDate || d <= endDate);
  const items = [];

  if (activeLayers.events) {
    for (const ev of data?.events || []) {
      if (!ev.date || ev.status === 'Cancelled' || !inRange(ev.date)) continue;
      items.push({
        uid: `ev-${ev.id}`,
        layer: 'events',
        sourceTable: 'events',
        sourceId: ev.id,
        kind: 'event',
        badgeLabel: ev.category || 'Academy Event',
        title: ev.title,
        subtitle: ev.location || ev.attendees || ev.category,
        category: ev.category || 'Academy Event',
        date: ev.date,
        time: ev.allDay ? '' : ev.time || '',
        end: ev.allDay ? '' : ev.end || '',
        allDay: Boolean(ev.allDay),
        status: ev.status || 'Scheduled',
        teacher: ev.teacher || '',
        student: ev.student || '',
        link: ev.link || '',
        raw: ev,
      });
    }
  }

  if (activeLayers.demos) {
    for (const dm of data?.demos || []) {
      if (!dm.date || dm.status === 'Cancelled' || !inRange(dm.date)) continue;
      items.push({
        uid: `dm-${dm.id}`,
        layer: 'demos',
        sourceTable: 'demos',
        sourceId: dm.id,
        kind: 'demo',
        badgeLabel: 'Demo Class',
        title: `Demo: ${dm.name}`,
        subtitle: dm.course || 'Trial class',
        category: 'Demo Class',
        date: dm.date,
        time: dm.time || '',
        end: dm.end || '',
        allDay: !dm.time,
        status: dm.status || 'Scheduled',
        teacher: dm.teacher || dm.backup1 || '',
        student: dm.name,
        link: '',
        raw: dm,
      });
    }
  }

  if (activeLayers.tasks) {
    for (const t of data?.tasks || []) {
      if (!t.dueDate || t.status === 'Done' || !inRange(t.dueDate)) continue;
      items.push({
        uid: `tk-${t.id}`,
        layer: 'tasks',
        sourceTable: 'tasks',
        sourceId: t.id,
        kind: 'task',
        badgeLabel: 'Task',
        title: `Task: ${t.title}`,
        subtitle: `${t.priority} · ${t.category}`,
        category: 'Task Due',
        date: t.dueDate,
        time: t.dueTime || '',
        end: '',
        allDay: !t.dueTime,
        status: t.priority || t.status,
        teacher: t.assignee || '',
        student: t.linkedName || '',
        link: '',
        raw: t,
      });
    }
  }

  if (activeLayers.classes && startDate && endDate) {
    let cursor = startDate;
    let guard = 0;
    while (cursor <= endDate && guard < 90) {
      const daySessions = getDaySessions(cursor, data);
      for (const s of daySessions) {
        items.push({
          uid: `cl-${cursor}-${s.id}`,
          layer: 'classes',
          sourceTable: 'sessions',
          sourceId: s.id,
          kind: s.type === 'Coverup' ? 'coverup' : 'class',
          badgeLabel: s.type === 'Coverup' ? 'Coverup Class' : 'Regular Class',
          title: `${s.type === 'Coverup' ? 'Coverup' : 'Class'}: ${sessionStudentName(s)}`,
          subtitle: s.teacher || 'Teacher unassigned',
          category: s.type === 'Coverup' ? 'Coverup Class' : 'Regular Class',
          date: cursor,
          time: s.time || '',
          end: s.end || '',
          allDay: !s.time,
          status: s.studentMark || (s.template ? 'Scheduled' : s.status || 'Scheduled'),
          teacher: s.teacher || '',
          student: sessionStudentName(s),
          link: '',
          raw: s,
        });
      }
      cursor = shiftDate(cursor, 1);
      guard++;
    }
  }

  return items.sort(
    (a, b) =>
      (a.date || '').localeCompare(b.date || '') ||
      (a.allDay === b.allDay ? (a.time || '').localeCompare(b.time || '') : a.allDay ? -1 : 1)
  );
}

function checkBookingConflict(data, table, clean, existingId, oldRecord = null) {
  if (['demos', 'sessions', 'slots', 'students'].includes(table)) {
    const sharedErr = validateSharedIntent(clean);
    if (sharedErr) return sharedErr;
  }

  // Existing bookings keep their saved state when only unrelated fields are
  // edited — teacher hours and overlaps are still reported via Issues.
  const timingUnchanged = (fields) =>
    Boolean(
      oldRecord &&
        fields.every((f) => String(clean[f] ?? oldRecord[f] ?? '') === String(oldRecord[f] ?? ''))
    );

  const hoursErrorFor = (avail, teacherName) => {
    if (avail?.hoursViolation) return avail.hoursViolation;
    return null;
  };

  if (table === 'demos') {
    if (clean.status === 'Cancelled') return null;
    if (oldRecord && ['Not joining', 'No show', 'Reschedule', 'Unsuccessful', 'Done', 'Successful'].includes(clean.status)) {
      const timingChanged =
        normalize(clean.teacher) !== normalize(oldRecord.teacher) ||
        (clean.date || '') !== (oldRecord.date || '') ||
        (clean.time || '') !== (oldRecord.time || '') ||
        (clean.end || '') !== (oldRecord.end || '');
      if (!timingChanged) return null;
    }

    if (clean.date && clean.time) {
      if (clean.teacher) {
        const avail = checkTeacherAvailability(
          data,
          clean.teacher,
          clean.date,
          clean.time,
          clean.end,
          existingId || '',
          { bookingKind: 'demo', excludeTable: 'demos', candidateRecord: clean }
        );
        const hErr = hoursErrorFor(avail, clean.teacher);
        if (hErr) return hErr;
        if (!avail.available) {
          const first = avail.conflict;
          const gapNote = first.isBufferOverlap ? ' (1-hour scheduling gap required between bookings)' : '';
          const hint = avail.canFreeByAbsence
            ? ' If the student is not taking class on that date, mark their attendance Absent or Excused first to assign this demo.'
            : '';
          return `Teacher ${clean.teacher} already has a ${first.kind.toLowerCase()} (${first.label}) at ${first.time} on ${clean.date}${gapNote}.${hint}`;
        }
      }

      const personNorm = normalize(clean.name);
      const range = getTimeRange(clean.time, clean.end, 30);
      if (personNorm && range.start != null) {
        const stuClash = [
          ...(data.demos || [])
            .filter((d) => d.id !== existingId && d.status !== 'Cancelled' && d.date === clean.date && d.time)
            .map((d) => ({ label: d.name, time: d.time, end: d.end, duration: 30 })),
          ...(data.sessions || [])
            .filter((s) => !s.cancelled && s.date === clean.date && s.time)
            .map((s) => ({ label: sessionStudentName(s), time: s.time, end: s.end, duration: s.duration })),
        ].find((x) => {
          if (normalize(x.label) !== personNorm) return false;
          const r = getTimeRange(x.time, x.end, x.duration || 30);
          return rangesOverlap(range.start, range.end, r.start, r.end);
        });
        if (stuClash) {
          return `Student ${clean.name} already has a class or demo at ${stuClash.time} on ${clean.date}.`;
        }
      }
    }
    return null;
  }

  if (table === 'sessions') {
    if (clean.cancelled || isAbsenceMark(clean.studentMark)) return null;
    // Existing bookings keep their saved state when only unrelated fields are
    // edited (marks, notes, reviewed…). Re-validating an old class here could
    // block marking attendance because of a historical overlap or a teacher
    // hours change that happened after the booking. Moving/rescheduling still
    // runs every check.
    if (oldRecord && timingUnchanged(['teacher', 'date', 'time', 'end', 'duration'])) {
      return null;
    }
    if (clean.date && clean.time) {
      if (clean.teacher) {
        const kind = clean.type === 'Demo' ? 'demo' : clean.type === 'Coverup' ? 'coverup' : 'class';
        const avail = checkTeacherAvailability(
          data,
          clean.teacher,
          clean.date,
          clean.time,
          clean.end,
          existingId || '',
          {
            bookingKind: kind,
            excludeTable: 'sessions',
            excludeStudentId: clean.student || oldRecord?.student || '',
            excludeStudentName: clean.name || oldRecord?.name || '',
            duration: Number(clean.duration) || 30,
            ignoreCompletedSameStudentDemo: kind === 'class',
            candidateRecord: clean,
          }
        );
        const hErr = hoursErrorFor(avail, clean.teacher);
        if (hErr) return hErr;
        if (!avail.available) {
          const first = avail.conflict;
          const gapNote = first.isBufferOverlap ? ' (1-hour scheduling gap required between bookings)' : '';
          return `Teacher ${clean.teacher} already has a ${first.kind.toLowerCase()} (${first.label}) at ${first.time} on ${clean.date}${gapNote}.`;
        }
      }
    }
    return null;
  }

  if (table === 'slots') {
    const effStatus = clean.status || oldRecord?.status || 'Active';
    if (['Paused', 'Closed'].includes(effStatus)) return null;
    if (clean.teacher && clean.weekday && clean.time) {
      const wk = checkTeacherWeeklyAvailability(
        data,
        clean.teacher,
        [clean.weekday],
        clean.time,
        Number(clean.duration) || 30,
        {
          excludeSlotId: existingId || '',
          excludeStudentId: clean.studentId || oldRecord?.studentId || '',
          excludeStudentName: clean.studentName || oldRecord?.studentName || '',
          effectiveFrom: clean.from || '',
          effectiveUntil: clean.until || '',
          candidateRecord: clean,
        }
      );
      const hErr = hoursErrorFor(wk, clean.teacher);
      if (hErr) return hErr;
      if (!wk.available) {
        const first = wk.conflict;
        const gapNote = first.isBufferOverlap ? ' (1-hour scheduling gap required)' : '';
        return `Schedule conflict: ${first.label} already has a ${first.kind.toLowerCase()} with ${clean.teacher} on ${first.weekday}${
          first.date ? ` (${first.date})` : ''
        } at ${first.time}${gapNote}.`;
      }
    }
    return null;
  }

  if (table === 'students') {
    const effStatus = clean.status || oldRecord?.status || 'Enrolled';
    if (['Paused', 'Withdrawn', 'Follow-up'].includes(effStatus)) return null;
    const effTeacher = clean.teacher ?? oldRecord?.teacher ?? '';
    const effTime = clean.time ?? oldRecord?.time ?? '';
    let targetDays = parseWeekdays(clean.days ?? oldRecord?.days ?? '');
    if (targetDays.length === 0) {
      const stuId = existingId || clean.id || '';
      const stuName = clean.name || oldRecord?.name || '';
      targetDays = [
        ...new Set(
          (data.slots || [])
            .filter(
              (sl) =>
                ['Active', 'Review'].includes(sl.status) &&
                isSameStudentEntity(stuId, stuName, sl.studentId, sl.studentName)
            )
            .map((sl) => sl.weekday)
            .filter(Boolean)
        ),
      ];
    }
    if (effTeacher && effTime && targetDays.length > 0) {
      const wk = checkTeacherWeeklyAvailability(data, effTeacher, targetDays, effTime, 30, {
        excludeStudentId: existingId || clean.id || '',
        excludeStudentName: clean.name || oldRecord?.name || '',
        effectiveFrom: clean.joined || oldRecord?.joined || '',
        ignoreSameStudentSlots: true,
        candidateRecord: clean,
      });

      // Per-day override: if every class day that falls outside the teacher's
      // hours already has its own fitting time saved (dayTimes or an existing
      // slot), the single shared class time must not block the save — the
      // saved per-day slots are what actually run.
      const savedDayTimes =
        clean.dayTimes && typeof clean.dayTimes === 'object' && !Array.isArray(clean.dayTimes)
          ? clean.dayTimes
          : oldRecord?.dayTimes && typeof oldRecord.dayTimes === 'object' && !Array.isArray(oldRecord.dayTimes)
            ? oldRecord.dayTimes
            : null;
      const existingSlotTimeByDay = new Map();
      for (const sl of data.slots || []) {
        if (
          ['Active', 'Review'].includes(sl.status) &&
          sl.weekday &&
          sl.time &&
          isSameStudentEntity(existingId || clean.id || '', clean.name || oldRecord?.name || '', sl.studentId, sl.studentName)
        ) {
          existingSlotTimeByDay.set(sl.weekday, sl.time);
        }
      }
      const allDaysFitPerDay = targetDays.every((day) => {
        const tm = (savedDayTimes && savedDayTimes[day]) || existingSlotTimeByDay.get(day);
        if (!tm) return false;
        return !checkTeacherHoursForDay(data, effTeacher, day, tm, '', 30).outside;
      });
      const hErr = hoursErrorFor(wk, effTeacher);
      if (hErr && !allDaysFitPerDay) return hErr;
      if (allDaysFitPerDay) {
        // Fall through to the per-day conflict check below.
      } else if (!wk.available) {
        const details = wk.conflicts
          .slice(0, 3)
          .map(
            (c) =>
              `${c.weekday}${c.date ? ` (${c.date})` : ''} at ${c.time} with ${c.label}${
                c.isBufferOverlap ? ' (within 1-hr gap)' : ''
              }`
          )
          .join('; ');
        return `Teacher ${effTeacher} has a schedule conflict: ${details}.`;
      }

      // Per-day class times (student.dayTimes): each weekday can run at its
      // own time — e.g. Monday 3 PM and Tuesday 6 PM with the same teacher.
      const dayTimes =
        clean.dayTimes && typeof clean.dayTimes === 'object' && !Array.isArray(clean.dayTimes)
          ? clean.dayTimes
          : oldRecord?.dayTimes && typeof oldRecord.dayTimes === 'object' && !Array.isArray(oldRecord.dayTimes)
            ? oldRecord.dayTimes
            : null;
      if (dayTimes) {
        for (const day of targetDays) {
          const tm = dayTimes[day];
          if (!tm) continue;
          const dayWk = checkTeacherWeeklyAvailability(data, effTeacher, [day], tm, 30, {
            excludeStudentId: existingId || clean.id || '',
            excludeStudentName: clean.name || oldRecord?.name || '',
            effectiveFrom: clean.joined || oldRecord?.joined || '',
            ignoreSameStudentSlots: true,
            candidateRecord: clean,
          });
          const dErr = hoursErrorFor(dayWk, effTeacher);
          if (dErr) return dErr;
          if (!dayWk.available) {
            const details = dayWk.conflicts
              .slice(0, 2)
              .map((c) => `${c.weekday} at ${c.time} with ${c.label}${c.isBufferOverlap ? ' (within 1-hr gap)' : ''}`)
              .join('; ');
            return `Teacher ${effTeacher} has a schedule conflict: ${details}.`;
          }
        }
      }
    }
    return null;
  }

  if (table === 'intake') {
    const isEnrolled = clean.rosterStatus === 'Enrolled' || clean.enrollmentRequest === 'Enrolled';
    if (isEnrolled && clean.teacher) {
      const existingStu = findStudentFor(data.students || [], clean.id || clean.name);
      if (existingStu && !['Paused', 'Withdrawn', 'Follow-up'].includes(existingStu.status)) {
        const effTime = existingStu.time || '';
        const targetDays = parseWeekdays(existingStu.days).length
          ? parseWeekdays(existingStu.days)
          : [
              ...new Set(
                (data.slots || [])
                  .filter(
                    (sl) =>
                      ['Active', 'Review'].includes(sl.status) &&
                      isSameStudentEntity(existingStu.id, existingStu.name, sl.studentId, sl.studentName)
                  )
                  .map((sl) => sl.weekday)
                  .filter(Boolean)
              ),
            ];
        if (effTime && targetDays.length > 0) {
          const wk = checkTeacherWeeklyAvailability(data, clean.teacher, targetDays, effTime, 30, {
            excludeStudentId: existingStu.id,
            excludeStudentName: existingStu.name,
            effectiveFrom: clean.joined || existingStu.joined || '',
            ignoreSameStudentSlots: true,
          });
          const hErr = hoursErrorFor(wk, clean.teacher);
          if (hErr) return hErr;
          if (!wk.available) {
            const details = wk.conflicts
              .slice(0, 3)
              .map((c) => `${c.weekday}${c.date ? ` (${c.date})` : ''} at ${c.time} with ${c.label}`)
              .join('; ');
            return `Teacher ${clean.teacher} has a schedule conflict: ${details}.`;
          }
        }
      }
    }
  }

  return null;
}

function syncZoomBinding(next, personName, personType, zoomEmail, meetingLink) {
  const email = String(zoomEmail || '').trim();
  if (!email || !email.includes('@')) return;
  const zIdx = next.zoom.findIndex((z) => normalize(z.id) === normalize(email));
  if (zIdx >= 0) {
    next.zoom[zIdx] = {
      ...next.zoom[zIdx],
      person: personName || next.zoom[zIdx].person,
      type: personType || next.zoom[zIdx].type,
      status: personName ? 'Assigned' : next.zoom[zIdx].status,
      meeting: meetingLink || next.zoom[zIdx].meeting || '',
    };
  } else {
    // A student/teacher was given a Zoom email that is not in the Zoom
    // Accounts list yet - add it so the account is never silently lost.
    next.zoom.push({
      id: email,
      person: personName || '',
      type: personType || 'Student',
      status: personName ? 'Assigned' : 'Available',
      source: 'Auto-linked',
      meeting: meetingLink || '',
      notes: '',
    });
  }
}

const ZOOM_ROLE_WORDS = new Set(['student', 'teacher', 'tutor', 'admin', 'test', 'academy']);
const ZOOM_TITLE_PREFIXES = new Set([
  'hafiz',
  'hafiza',
  'qari',
  'qaria',
  'ustadh',
  'ustadha',
  'maulana',
  'sir',
  'miss',
  'ms',
  'mr',
  'dr',
  'sister',
  'brother',
]);
const VALID_ZOOM_STATUSES = new Map([
  ['assigned', 'Assigned'],
  ['available', 'Available'],
  ['active', 'Active'],
  ['inactive', 'Inactive'],
]);
const VALID_ZOOM_TYPES = new Map([
  ['admin', 'Admin'],
  ['teacher', 'Teacher'],
  ['student', 'Student'],
  ['test', 'Test'],
]);

function zoomNameTokens(value) {
  const tokens = String(value || '')
    .replace(/\([^)]*\)/g, ' ')
    .split(/[^a-z0-9]+/i)
    .map((t) => t.toLowerCase())
    .filter((t) => t && !ZOOM_ROLE_WORDS.has(t));
  const withoutTitles = tokens.filter((t) => !ZOOM_TITLE_PREFIXES.has(t));
  return withoutTitles.length ? withoutTitles : tokens;
}

function inferZoomTypeFromEmail(email) {
  const local = String(email || '').trim().toLowerCase().split('@')[0] || '';
  if (/^(tutor|teacher)/.test(local)) return 'Teacher';
  if (/^student/.test(local)) return 'Student';
  if (/^admin/.test(local)) return 'Admin';
  if (/^test/.test(local)) return 'Test';
  return '';
}

function editDistance(a, b) {
  const s = String(a || '');
  const t = String(b || '');
  if (!s) return t.length;
  if (!t) return s.length;
  let prev = Array.from({ length: t.length + 1 }, (_, i) => i);
  for (let i = 1; i <= s.length; i++) {
    const cur = [i];
    for (let j = 1; j <= t.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (s[i - 1] === t[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[t.length];
}

function tokenSimilarity(a, b) {
  if (a === b) return 1;
  const dist = editDistance(a, b);
  const maxLen = Math.max(a.length, b.length);
  const score = maxLen ? 1 - dist / maxLen : 0;
  return score >= 0.8 ? score : 0;
}

// Names in the Zoom list are often written loosely ("Student Lisa Ahmad",
// "Sami-ul-Islam") while the academy record says "Lisa ahmed" or
// "Samiul Islam Ridwan". Match conservatively so a wrong student is never
// assigned: partial or ambiguous names stay unmatched for the admin to fix.
function zoomNameSimilarity(a, b) {
  const ta = zoomNameTokens(a);
  const tb = zoomNameTokens(b);
  if (!ta.length || !tb.length) return 0;
  let matched = 0;
  for (const token of ta) {
    let best = 0;
    for (const other of tb) best = Math.max(best, tokenSimilarity(token, other));
    matched += best;
  }
  let matchedReverse = 0;
  for (const token of tb) {
    let best = 0;
    for (const other of ta) best = Math.max(best, tokenSimilarity(token, other));
    matchedReverse += best;
  }
  const precision = matchedReverse / tb.length;
  const recall = matched / ta.length;
  if (!precision || !recall) return 0;
  return (2 * precision * recall) / (precision + recall);
}

function bestZoomPersonMatch(people, name) {
  const query = String(name || '').trim();
  if (!query) return null;
  const ranked = (people || [])
    .map((person) => ({ person, score: zoomNameSimilarity(query, person.name) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  if (!ranked.length) return null;
  const best = ranked[0];
  const second = ranked[1]?.score || 0;
  if (best.score < 0.85) return null;
  if (best.score - second < 0.05) return null; // ambiguous between two people
  return best.person;
}

function resolveZoomEntryTarget(next, entry) {
  const explicitStudent = entry.student || entry.studentName;
  const explicitTeacher = entry.teacher || entry.teacherName;
  const personName = entry.person || entry.name || '';
  const typeNorm = String(entry.type || '').trim().toLowerCase();
  const email = String(entry.email || entry.id || entry.zoom || '').trim();
  const inferredType = inferZoomTypeFromEmail(email).toLowerCase();

  if (explicitStudent) {
    const match = bestZoomPersonMatch(next.students, explicitStudent);
    return match ? { kind: 'Student', person: match } : null;
  }
  if (explicitTeacher) {
    const match = bestZoomPersonMatch(next.teachers, explicitTeacher);
    return match ? { kind: 'Teacher', person: match } : null;
  }
  if (personName && typeNorm === 'student') {
    const match = bestZoomPersonMatch(next.students, personName);
    return match ? { kind: 'Student', person: match } : null;
  }
  if (personName && typeNorm === 'teacher') {
    const match = bestZoomPersonMatch(next.teachers, personName);
    return match ? { kind: 'Teacher', person: match } : null;
  }
  if (personName && !typeNorm) {
    if (inferredType === 'teacher') {
      const match = bestZoomPersonMatch(next.teachers, personName);
      if (match) return { kind: 'Teacher', person: match };
    } else if (inferredType === 'student') {
      const match = bestZoomPersonMatch(next.students, personName);
      if (match) return { kind: 'Student', person: match };
    }
  }
  return null;
}

// Bulk Zoom assignment used by the SYB Agent: one compact action updates
// students/teachers and adds any missing Zoom account in the same step.
export function assignZoomAccounts(data, entries = []) {
  const next = cloneData(data);
  const details = [];
  const unmatched = [];
  const seen = new Set();
  const claimed = new Set();
  let linkedStudents = 0;
  let linkedTeachers = 0;
  let created = 0;
  let updated = 0;

  for (const entry of Array.isArray(entries) ? entries : []) {
    const email = String(entry?.email || entry?.id || entry?.zoom || '').trim();
    if (!email || !email.includes('@') || seen.has(normalize(email))) continue;
    seen.add(normalize(email));

    const resolved = resolveZoomEntryTarget(next, entry);
    const claimKey = resolved ? `${resolved.kind}:${resolved.person.id}` : '';
    // A person must never receive two accounts from the same list.
    const target = claimKey && !claimed.has(claimKey) ? resolved : null;
    if (claimKey && target) claimed.add(claimKey);

    const hintedType = VALID_ZOOM_TYPES.get(String(entry.type || '').trim().toLowerCase()) || '';
    const inferredType = inferZoomTypeFromEmail(email);
    const typeLabel =
      target?.kind ||
      hintedType ||
      (entry.teacher || entry.teacherName
        ? 'Teacher'
        : entry.student || entry.studentName
          ? 'Student'
          : inferredType || 'Student');
    const personName =
      target?.person?.name || String(entry.person || entry.name || entry.student || entry.teacher || '').trim();
    const validEntryStatus =
      VALID_ZOOM_STATUSES.get(String(entry.status || '').trim().toLowerCase()) || '';
    const cleanNotes = String(entry.notes || '').trim();
    const zIdx = next.zoom.findIndex((z) => normalize(z.id) === normalize(email));

    if (zIdx >= 0) {
      const cur = next.zoom[zIdx];
      const nextZoomRow = {
        ...cur,
        person: personName || cur.person || '',
        type: target?.kind || hintedType || cur.type || typeLabel,
        status: target ? 'Assigned' : validEntryStatus || cur.status || (personName ? 'Assigned' : 'Available'),
        ...(entry.meeting ? { meeting: entry.meeting } : {}),
        ...(cleanNotes ? { notes: cleanNotes } : {}),
      };
      delete nextZoomRow.password;
      next.zoom[zIdx] = nextZoomRow;
      updated += 1;
    } else {
      const nextZoomRow = {
        id: email,
        person: personName,
        type: typeLabel,
        status: target ? 'Assigned' : validEntryStatus || (personName ? 'Assigned' : 'Available'),
        source: 'Zoom list',
        meeting: entry.meeting || '',
        notes: cleanNotes,
      };
      next.zoom.push(nextZoomRow);
      created += 1;
    }

    if (target?.kind === 'Student') {
      const stu = target.person;
      const before = stu.zoom || '';
      next.students = next.students.map((s) => (s.id === stu.id ? { ...s, zoom: email } : s));
      next.intake = next.intake.map((row) =>
        row.id === stu.id || normalize(row.name) === normalize(stu.name) ? { ...row, zoom: email } : row
      );
      linkedStudents += 1;
      details.push(
        `Assign ${email} to student ${stu.name}${before && before !== email ? ` (was ${before})` : ''}`
      );
    } else if (target?.kind === 'Teacher') {
      const teacher = target.person;
      const before = teacher.zoom || '';
      next.teachers = next.teachers.map((t) => (t.id === teacher.id ? { ...t, zoom: email } : t));
      linkedTeachers += 1;
      details.push(
        `Assign ${email} to teacher ${teacher.name}${before && before !== email ? ` (was ${before})` : ''}`
      );
    } else {
      details.push(`${zIdx >= 0 ? 'Update' : 'Add'} Zoom account ${email}${personName ? ` (${personName})` : ''}`);
      if (entry.student || entry.studentName || entry.teacher || entry.teacherName) {
        unmatched.push(
          `${entry.student || entry.studentName || entry.teacher || entry.teacherName} (${email})`
        );
      }
    }
  }

  if (!details.length) {
    return { ok: false, data, summary: 'No valid Zoom account emails were provided.', details: [] };
  }

  // Refresh auto-tasks so AUTO-ZOOM-STU-*/AUTO-ZOOM-TEA-* tasks for people
  // who just got an account resolve to Done in this same save.
  syncEnrollmentAndDemoTasks(next);

  const linked = [];
  if (linkedStudents) linked.push(`${linkedStudents} student${linkedStudents === 1 ? '' : 's'}`);
  if (linkedTeachers) linked.push(`${linkedTeachers} teacher${linkedTeachers === 1 ? '' : 's'}`);
  const summary = `Zoom accounts saved: ${created} added, ${updated} updated${
    linked.length ? `, linked to ${linked.join(' and ')}` : ''
  }.${unmatched.length ? ` Could not match: ${unmatched.join(', ')}.` : ''}`;

  return { ok: true, data: next, summary, details };
}

function recomputeStudentDaysFromSlots(next, studentId, studentName) {
  const sIdx = next.students.findIndex(
    (s) => (studentId && s.id === studentId) || normalize(s.name) === normalize(studentName)
  );
  if (sIdx < 0) return;
  const stu = next.students[sIdx];
  const usableSlots = next.slots.filter(
    (sl) =>
      !['Paused', 'Closed'].includes(sl.status) &&
      ((studentId && sl.studentId === stu.id) || normalize(sl.studentName) === normalize(stu.name))
  );
  if (usableSlots.length > 0) {
    const daysOrdered = [...new Set(usableSlots.map((sl) => sl.weekday).filter(Boolean))].sort(
      (a, b) => WEEKDAYS.indexOf(a) - WEEKDAYS.indexOf(b)
    );
    next.students[sIdx] = {
      ...stu,
      days: daysOrdered.join(', '),
      time: usableSlots[0].time || stu.time || '',
      teacher: usableSlots[0].teacher || stu.teacher || '',
    };
  }
}

// Person details shared by a demo and the student enrolled from it. Whenever
// either record is saved, the linked copy mirrors these fields so the demo
// never keeps stale or missing info after an enrollment. Demo-only fields
// (date, time, end, status, enrollment decision, response/backup teachers,
// source) are deliberately excluded.
const STUDENT_DEMO_SHARED_FIELDS = [
  'name',
  'contact',
  'whatsapp',
  'email',
  'age',
  'parent',
  'course',
  'teacher',
  'plan',
  'days',
  'fee',
  'paymentAmount',
  'currency',
  'fxRateToPKR',
  'payment',
  'paymentProof',
  'followup',
  'relatedTo',
  'relationType',
  'studyTogether',
  'sharedConfirmed',
  'relationNotes',
  'notes',
  'paymentProofLabel',
  'paymentDate',
  'country',
];

export function upsertRecord(data, table, record) {
  if (!ENTITY_KEYS.includes(table)) {
    return { ok: false, error: `Unknown table: ${table}` };
  }

  const next = cloneData(data);
  const existingId = record?._existing || null;
  const clean = { ...record };
  delete clean._existing;
  const actor = clean._actor || null;
  delete clean._actor;

  if (table === 'demos') {
    for (const n of [1, 2, 3]) {
      if (clean[`response${n}`] === 'Confirmed' && clean[`backup${n}`] && !clean.teacher) {
        clean.teacher = clean[`backup${n}`];
      }
    }
  }

  const oldRecord = existingId ? next[table].find((x) => x.id === existingId) : null;
  let movedToFollowUp = false;

  if (table === 'sessions') {
    // Validate and normalize before anything reads these values. Bad data from
    // a form, the AI or an import used to slip through and either bypass every
    // time check or silently vanish on the next load.
    for (const field of ['studentMark', 'teacherMark']) {
      if (clean[field] !== undefined && clean[field] !== '' && !MARK_SET.has(clean[field])) {
        return {
          ok: false,
          error: `Invalid attendance "${clean[field]}". Choose Present, Absent or Excused.`,
        };
      }
    }
    if (clean.reviewed !== undefined) {
      clean.reviewed = clean.reviewed === true || clean.reviewed === 'true';
    }
    if (clean.conducted !== undefined) {
      clean.conducted = clean.conducted === true || clean.conducted === 'true';
    }
    if (clean.date) {
      const normalizedDate = normalizeDateString(clean.date);
      if (!normalizedDate) return { ok: false, error: 'Enter a valid class date.' };
      clean.date = normalizedDate;
    }
    for (const field of ['time', 'end']) {
      if (!clean[field]) continue;
      const normalizedTime = normalizeTimeString(clean[field]);
      if (!normalizedTime) {
        return { ok: false, error: `"${clean[field]}" is not a valid time. Use HH:MM (PKT).` };
      }
      clean[field] = normalizedTime;
    }
    if (clean.duration !== undefined && clean.duration !== '') {
      const duration = Number(clean.duration);
      if (!Number.isFinite(duration) || duration <= 0) {
        return { ok: false, error: 'Class duration must be a positive number of minutes.' };
      }
      clean.duration = Math.min(600, Math.round(duration));
    }

    // Enrollment/attendance tracking starts exactly on the student's joining
    // date: never create or move a class before it. Editing an old legacy row
    // in place is still allowed so it can be repaired.
    const joinedStudent = findStudentFor(
      next.students,
      clean.student || clean.name || oldRecord?.student || oldRecord?.name
    );
    const effectiveDate = clean.date ?? oldRecord?.date ?? '';
    const effectiveType = clean.type ?? oldRecord?.type ?? 'Class';
    if (
      joinedStudent?.joined &&
      effectiveDate &&
      effectiveDate < joinedStudent.joined &&
      effectiveType !== 'Demo'
    ) {
      const dateChanged =
        !oldRecord || String(clean.date ?? oldRecord.date ?? '') !== String(oldRecord.date ?? '');
      if (dateChanged) {
        return {
          ok: false,
          error: `This class is before ${joinedStudent.name}'s joining date (${joinedStudent.joined}). Attendance starts on the joining date.`,
        };
      }
    }

    // Attendance can only be recorded once the class has started. Notes,
    // teacher or other details can still be edited on a future class.
    const effective = { ...oldRecord, ...clean };
    const attendanceTouched =
      Boolean(clean.studentMark || clean.teacherMark) ||
      clean.conducted === true ||
      clean.reviewed === true;
    if (attendanceTouched && !effective.cancelled && !isSessionDue(effective)) {
      return { ok: false, error: notDueError };
    }

    // Confirming from the record form follows the same rule as the Confirm
    // button: both marks must already exist.
    if (clean.reviewed === true && oldRecord?.reviewed !== true) {
      const effectiveType = clean.type ?? oldRecord?.type ?? 'Class';
      const studentMark = clean.studentMark ?? oldRecord?.studentMark ?? '';
      const teacherMark = clean.teacherMark ?? oldRecord?.teacherMark ?? '';
      if (!MARK_SET.has(studentMark) || (effectiveType !== 'Demo' && !MARK_SET.has(teacherMark))) {
        return {
          ok: false,
          error:
            effectiveType === 'Demo'
              ? 'Mark student attendance before confirming this demo.'
              : 'Mark both student and teacher attendance before confirming this class.',
        };
      }
    }

    // Confirmed attendance is locked everywhere (forms, AI actions, bulk
    // edits). Reopen first, then edit in a separate save.
    if (oldRecord?.reviewed) {
      const lockedChange = [
        'studentMark',
        'teacherMark',
        'conducted',
        'date',
        'time',
        'end',
        'teacher',
        'student',
        'cancelled',
      ].some((field) => clean[field] !== undefined && clean[field] !== oldRecord[field]);
      if (lockedChange) {
        return {
          ok: false,
          error:
            'Attendance for this class is confirmed and locked. Reopen the confirmation first, then edit it.',
        };
      }
    }

    // Monthly class quota / fee pause: a paused student's new attendance is
    // refused through the record form too (notes and fixes to existing
    // conducted classes stay allowed).
    const newAttendance = !oldRecord
      ? attendanceTouched
      : ['studentMark', 'teacherMark'].some(
          (f) => clean[f] !== undefined && String(clean[f] ?? '') !== String(oldRecord[f] ?? '')
        ) ||
        (clean.conducted === true && oldRecord.conducted !== true) ||
        (clean.reviewed === true && oldRecord.reviewed !== true);
    if (newAttendance && !effective.cancelled) {
      const quotaBlock = getSessionQuotaBlock(next, effective, oldRecord);
      if (quotaBlock) return { ok: false, error: quotaBlock };
    }
  }

  if (table === 'students') {
    const effStatus = clean.status ?? oldRecord?.status ?? 'Enrolled';
    const effPayment = clean.payment ?? oldRecord?.payment ?? 'Pending';
    if (!existingId && effStatus === 'Enrolled' && !isPaymentConfirmed(effPayment)) {
      clean.status = 'Follow-up';
      movedToFollowUp = true;
    } else if (existingId && oldRecord?.status === 'Follow-up' && clean.status === 'Enrolled' && !isPaymentConfirmed(effPayment)) {
      return { ok: false, error: 'Confirm payment as Paid or Free before enrolling this student into Students.' };
    }
  }

  if (table === 'intake') {
    const effRoster = clean.rosterStatus ?? oldRecord?.rosterStatus ?? 'Lead';
    const effReq = clean.enrollmentRequest ?? oldRecord?.enrollmentRequest ?? 'Pending';
    const effPayment = clean.payment ?? oldRecord?.payment ?? 'Pending';
    if ((effRoster === 'Enrolled' || effReq === 'Enrolled') && !isPaymentConfirmed(effPayment)) {
      const existingStu = findStudentFor(next.students, existingId || clean.id || clean.name);
      if (!(existingStu && existingStu.status === 'Enrolled' && studentHasActiveSlots(next, existingStu))) {
        clean.rosterStatus = 'Follow-up';
        clean.enrollmentRequest = 'Pending';
        movedToFollowUp = true;
      }
    }
  }

  const conflict = checkBookingConflict(next, table, clean, existingId, oldRecord);
  if (conflict) {
    return { ok: false, error: conflict };
  }

  if (table === 'sessions' && clean.type === 'Coverup' && !clean.cancelled) {
    const stu = findStudentFor(next.students, clean.student || clean.name);
    const sId = stu?.id || clean.student || '';
    const sName = stu?.name || clean.name || '';

    // A linked coverup must point at a real missed class of the same student.
    if (clean.makeupForSessionId || clean.makeupForDate) {
      const missed = (next.sessions || []).find(
        (ss) =>
          ss.id !== existingId &&
          ss.type !== 'Coverup' &&
          (clean.makeupForSessionId
            ? ss.id === clean.makeupForSessionId
            : ss.date === clean.makeupForDate &&
              isSameStudentEntity(sId, sName, ss.student, sessionStudentName(ss)))
      );
      if (!missed) {
        return {
          ok: false,
          error: 'The missed class for this coverup could not be found. Open the student calendar and schedule it from the missed class.',
        };
      }
      if (!isSameStudentEntity(sId, sName, missed.student, sessionStudentName(missed))) {
        return { ok: false, error: 'A coverup must be for the same student as the missed class.' };
      }
      if (!isCoverupEligible(missed)) {
        return {
          ok: false,
          error: 'That class was conducted (or has not happened yet), so it cannot be covered. Only a missed class can be rescheduled.',
        };
      }
      if (clean.date && missed.date && clean.date < missed.date) {
        return { ok: false, error: 'A coverup cannot be scheduled before the class it covers.' };
      }
    }

    const duplicateCoverup = (next.sessions || []).find(
      (ss) =>
        ss.id !== existingId &&
        !ss.cancelled &&
        ss.type === 'Coverup' &&
        !isAbsenceMark(ss.studentMark) &&
        ((clean.makeupForSessionId && ss.makeupForSessionId === clean.makeupForSessionId) ||
          (clean.makeupForDate && ss.makeupForDate === clean.makeupForDate)) &&
        isSameStudentEntity(sId, sName, ss.student, sessionStudentName(ss))
    );
    if (duplicateCoverup) {
      return {
        ok: false,
        error: `A coverup class is already scheduled on ${duplicateCoverup.date} (${duplicateCoverup.time || 'time TBD'}). Cancel or reschedule it first.`,
      };
    }
  }

  const today = todayISO();

  if (table === 'sessions') {
    const stu = findStudentFor(next.students, clean.student || clean.name);
    if (stu) {
      clean.student = stu.id;
      clean.name = stu.name;
    }
    clean.reviewed = Boolean(clean.reviewed);
    clean.conducted = resolveSessionConducted(clean, clean.conducted);
    clean.status = deriveSessionStatus(clean);
  }

  if (table === 'slots') {
    const stu = findStudentFor(next.students, clean.studentId || clean.studentName);
    if (stu) {
      clean.studentId = stu.id;
      clean.studentName = stu.name;
    }
    clean.duration = Number(clean.duration) || 30;
    clean.status = clean.status || 'Active';
  }

  if (table === 'tasks') {
    clean.category = clean.category || 'Operations';
    clean.priority = clean.priority || 'Medium';
    clean.status = clean.status || 'To Do';
    clean.checklist = Array.isArray(clean.checklist) ? clean.checklist : [];
    if (clean.status === 'Done' && !clean.completedAt) clean.completedAt = today;
    if (clean.status !== 'Done') clean.completedAt = '';
  }

  if (table === 'events') {
    clean.category = clean.category || 'Academy Event';
    clean.status = clean.status || 'Scheduled';
    clean.allDay = Boolean(clean.allDay);
  }

  if (table === 'teachers') {
    // Weekly working hours are saved as a structured per-day map; the free-text
    // availability note stays as a human-readable backup. Normalize on save so
    // every booking check reads clean { from, to } hours (or null = day off).
    const normalizedHours = normalizeWeeklyHours(clean.weeklyHours) || normalizeWeeklyHours(clean.availability);
    if (normalizedHours) {
      clean.weeklyHours = normalizedHours;
      const derived = formatWeeklyHours(normalizedHours);
      if (derived) clean.availability = derived;
    } else {
      delete clean.weeklyHours;
    }
  }

  if (table === 'students') {
    const dt =
      clean.dayTimes && typeof clean.dayTimes === 'object' && !Array.isArray(clean.dayTimes) ? clean.dayTimes : null;
    if (dt) {
      const cleaned = {};
      for (const day of WEEKDAYS) {
        if (dt[day]) cleaned[day] = dt[day];
      }
      if (Object.keys(cleaned).length) clean.dayTimes = cleaned;
      else delete clean.dayTimes;
    }
  }

  let saved;

  if (existingId && oldRecord) {
    saved = { ...oldRecord, ...clean };
    next[table] = next[table].map((x) => (x.id === existingId ? saved : x));
  } else {
    const prefixMap = {
      intake: 'P',
      students: 'P',
      demos: 'D',
      leads: 'L',
      sessions: 'S',
      slots: 'W',
      teachers: 'Tutor',
      tasks: 'T',
      events: 'E',
    };
    const prefix = prefixMap[table] || 'ID';
    saved = { ...clean, id: clean.id || genId(prefix) };
    next[table] = [saved, ...next[table]];
  }

  if (table === 'sessions') {
    const logPatch = {};
    for (const field of ATTENDANCE_LOG_FIELDS) {
      if (String(saved[field] ?? '') !== String(oldRecord?.[field] ?? '')) logPatch[field] = saved[field];
    }
    saved.attendanceLog = attendanceLogFor(oldRecord || {}, logPatch, actor);
    if (Object.keys(logPatch).length) saved.attendanceUpdatedAt = new Date().toISOString();

    // Moving a missed class must keep its coverups linked to the new date.
    if (oldRecord?.date && saved.date !== oldRecord.date) {
      next.sessions = next.sessions.map((coverup) => {
        if (coverup.type !== 'Coverup') return coverup;
        if (!isSameStudentEntity(saved.student, saved.name, coverup.student, coverup.name)) return coverup;
        if (coverup.makeupForSessionId === saved.id) {
          return { ...coverup, makeupForDate: saved.date };
        }
        if (!coverup.makeupForSessionId && coverup.makeupForDate === oldRecord.date) {
          return { ...coverup, makeupForDate: saved.date };
        }
        return coverup;
      });
    }
  }

  // Payment fields are normalized once here (plain amounts + one currency
  // per record) so every cascade below copies clean values to linked rows.
  if (['students', 'demos', 'intake'].includes(table)) {
    saved = normalizePaymentFields(saved);
    next[table] = next[table].map((x) => (x.id === saved.id ? saved : x));
  }

  // --- Relational Cascades ---
  if (table === 'students') {
    const oldNameNorm = normalize(oldRecord?.name);
    const newName = saved.name;

    if (oldRecord && oldNameNorm && normalize(newName) !== oldNameNorm) {
      next.slots = next.slots.map((sl) =>
        sl.studentId === saved.id || normalize(sl.studentName) === oldNameNorm
          ? { ...sl, studentId: saved.id, studentName: newName }
          : sl
      );
      next.sessions = next.sessions.map((ss) =>
        ss.student === saved.id || normalize(ss.name) === oldNameNorm
          ? { ...ss, student: saved.id, name: newName }
          : ss
      );
      next.demos = next.demos.map((dm) =>
        normalize(dm.name) === oldNameNorm ? { ...dm, name: newName } : dm
      );
      next.zoom = next.zoom.map((z) =>
        z.type === 'Student' && normalize(z.person) === oldNameNorm ? { ...z, person: newName } : z
      );
      next.tasks = next.tasks.map((tk) =>
        tk.linkedId === saved.id || normalize(tk.linkedName) === oldNameNorm
          ? { ...tk, linkedName: newName }
          : tk
      );
      next.events = next.events.map((ev) =>
        normalize(ev.student) === oldNameNorm ? { ...ev, student: newName } : ev
      );
    }

    const isStopped = ['Paused', 'Withdrawn', 'Follow-up'].includes(saved.status);
    if (isStopped) {
      next.slots = next.slots.map((sl) =>
        (sl.studentId === saved.id || normalize(sl.studentName) === normalize(saved.name)) &&
        sl.status !== 'Closed'
          ? { ...sl, status: 'Paused' }
          : sl
      );
      if (saved.status === 'Withdrawn') {
        next.sessions = next.sessions.filter(
          (ss) =>
            !(
              (ss.student === saved.id || normalize(ss.name) === normalize(saved.name)) &&
              ss.date >= today &&
              !MARK_SET.has(ss.studentMark) &&
              !MARK_SET.has(ss.teacherMark)
            )
        );
      }
    } else if (oldRecord && ['Paused', 'Withdrawn', 'Follow-up'].includes(oldRecord.status) && saved.status === 'Enrolled') {
      next.slots = next.slots.map((sl) =>
        (sl.studentId === saved.id || normalize(sl.studentName) === normalize(saved.name)) &&
        sl.status === 'Paused'
          ? { ...sl, status: 'Active' }
          : sl
      );
    }

    const targetDays = parseWeekdays(saved.days);
    const dayTimes =
      saved.dayTimes && typeof saved.dayTimes === 'object' && !Array.isArray(saved.dayTimes)
        ? saved.dayTimes
        : null;
    const stuSlots = next.slots.filter(
      (sl) =>
        (sl.studentId === saved.id || normalize(sl.studentName) === normalize(saved.name)) &&
        sl.status !== 'Closed'
    );

    if (targetDays.length > 0 && (saved.time || stuSlots.length > 0)) {
      const targetTime = saved.time || stuSlots[0]?.time || '';
      const targetTeacher = saved.teacher || stuSlots[0]?.teacher || '';
      const slotStatus = isStopped ? 'Paused' : 'Active';

      for (const day of targetDays) {
        const dayTime = (dayTimes && dayTimes[day]) || saved.time || '';
        const existingSlot = next.slots.find(
          (sl) =>
            (sl.studentId === saved.id || normalize(sl.studentName) === normalize(saved.name)) &&
            sl.weekday === day &&
            sl.status !== 'Closed'
        );
        if (existingSlot) {
          existingSlot.studentId = saved.id;
          existingSlot.studentName = saved.name;
          if (saved.teacher) existingSlot.teacher = saved.teacher;
          if (dayTime) existingSlot.time = dayTime;
          if (saved.relatedTo !== undefined) existingSlot.relatedTo = saved.relatedTo || '';
          if (saved.relationType !== undefined) existingSlot.relationType = saved.relationType || '';
          if (saved.studyTogether !== undefined) existingSlot.studyTogether = Boolean(saved.studyTogether);
          if (saved.relationNotes !== undefined) existingSlot.relationNotes = saved.relationNotes || '';
          if (saved.sharedConfirmed !== undefined) existingSlot.sharedConfirmed = Boolean(saved.sharedConfirmed);
          if (existingSlot.status !== 'Review' || (saved.teacher && saved.time)) {
            existingSlot.status = slotStatus;
          }
        } else if (targetTime && !isStopped) {
          next.slots.push({
            id: genId('W'),
            studentId: saved.id,
            studentName: saved.name,
            teacher: targetTeacher,
            weekday: day,
            time: dayTime || targetTime,
            duration: 30,
            status: slotStatus,
            from: saved.joined || today,
            until: '',
            relatedTo: saved.relatedTo || '',
            relationType: saved.relationType || '',
            studyTogether: Boolean(saved.studyTogether),
            relationNotes: saved.relationNotes || '',
            sharedConfirmed: Boolean(saved.sharedConfirmed),
          });
        }
      }

      if (oldRecord && oldRecord.days !== saved.days) {
        for (const sl of next.slots) {
          if (
            (sl.studentId === saved.id || normalize(sl.studentName) === normalize(saved.name)) &&
            sl.status !== 'Closed' &&
            !targetDays.includes(sl.weekday)
          ) {
            sl.status = 'Paused';
          }
        }
      }
    } else if (stuSlots.length > 0 && (saved.teacher || saved.time)) {
      for (const sl of next.slots) {
        if (
          (sl.studentId === saved.id || normalize(sl.studentName) === normalize(saved.name)) &&
          sl.status !== 'Closed'
        ) {
          if (saved.teacher) sl.teacher = saved.teacher;
          const slDayTime = dayTimes && sl.weekday ? dayTimes[sl.weekday] : '';
          if (slDayTime) sl.time = slDayTime;
          else if (saved.time) sl.time = saved.time;
        }
      }
    }

    // Each class day's own time (dayTimes or its weekly slot) so editing a
    // student never flattens future attendance rows back to the shared time.
    const slotTimeByDay = new Map();
    for (const sl of next.slots) {
      if (
        sl.weekday &&
        sl.time &&
        sl.status !== 'Closed' &&
        (sl.studentId === saved.id || normalize(sl.studentName) === normalize(saved.name))
      ) {
        slotTimeByDay.set(sl.weekday, sl.time);
      }
    }
    next.sessions = next.sessions.map((ss) => {
      if (
        (ss.student === saved.id || normalize(ss.name) === normalize(saved.name)) &&
        ss.date >= today &&
        !MARK_SET.has(ss.studentMark) &&
        !MARK_SET.has(ss.teacherMark)
      ) {
        // A coverup or demo keeps its deliberately chosen time; a regular
        // class follows its weekday's time (falling back to the shared time).
        const fixedTime = ss.type === 'Coverup' || ss.makeupForDate || ss.makeupForSessionId || ss.type === 'Demo' || ss.demoId;
        const ssDay = weekdayOfDate(ss.date);
        const dayTime = fixedTime ? '' : (dayTimes && ssDay && dayTimes[ssDay]) || slotTimeByDay.get(ssDay) || '';
        return {
          ...ss,
          student: saved.id,
          name: saved.name,
          teacher: saved.teacher || ss.teacher,
          time: fixedTime ? ss.time : dayTime || saved.time || ss.time,
          relatedTo: saved.relatedTo ?? ss.relatedTo ?? '',
          relationType: saved.relationType ?? ss.relationType ?? '',
          studyTogether: saved.studyTogether ?? ss.studyTogether ?? false,
          relationNotes: saved.relationNotes ?? ss.relationNotes ?? '',
          sharedConfirmed: saved.sharedConfirmed ?? ss.sharedConfirmed ?? false,
        };
      }
      return ss;
    });

    syncZoomBinding(next, saved.name, 'Student', saved.zoom, saved.link);

    // Sync students -> demos & leads (including Follow-up -> Enrolled transition)
    const promotedFromFollowUp = oldRecord?.status === 'Follow-up' && saved.status === 'Enrolled';
    const savedNameNorm = normalize(saved.name);
    // A demo already claimed by another student (sourceDemoId) is that other
    // person's record - never overwrite it just because the names match.
    const claimedByOtherStudent = (demoId) =>
      next.students.some((s) => s.id !== saved.id && s.sourceDemoId === demoId);
    next.demos = next.demos.map((dm) => {
      const nameMatch =
        (oldNameNorm && normalize(dm.name) === oldNameNorm) ||
        (savedNameNorm && normalize(dm.name) === savedNameNorm);
      const matched =
        (saved.sourceDemoId && dm.id === saved.sourceDemoId) ||
        (nameMatch && !claimedByOtherStudent(dm.id));
      if (!matched) return dm;
      // The student is the master copy after enrollment: mirror every shared
      // person field so the demo shows the latest course, teacher, fees,
      // contact, days, plan, notes, ... instead of the enrollment-time values.
      const patch = {};
      for (const field of STUDENT_DEMO_SHARED_FIELDS) {
        if (saved[field] !== undefined) patch[field] = saved[field];
      }
      const promoted =
        promotedFromFollowUp && dm.status !== 'Cancelled' && dm.status !== 'Not joining';
      return {
        ...dm,
        ...patch,
        ...(promoted ? { status: 'Successful', enrollment: 'Enrolled' } : {}),
      };
    });

    next.leads = next.leads.map((ld) => {
      const matched =
        (saved.sourceLeadId && ld.id === saved.sourceLeadId) ||
        (oldNameNorm && normalize(ld.name) === oldNameNorm) ||
        normalize(ld.name) === normalize(saved.name);
      if (!matched) return ld;
      return {
        ...ld,
        name: saved.name,
        teacher: saved.teacher || ld.teacher,
        contact: saved.contact || ld.contact,
        whatsapp: saved.whatsapp || ld.whatsapp,
        ...(promotedFromFollowUp ? { status: 'Converted' } : {}),
      };
    });

    // Sync students -> intake
    const stuIntakeIdx = next.intake.findIndex(
      (i) => i.id === saved.id || normalize(i.name) === normalize(saved.name)
    );
    const intakePatch = {
      name: saved.name,
      course: saved.course || '',
      teacher: saved.teacher || '',
      joined: saved.joined || '',
      payment: saved.payment || 'Pending',
      paymentAmount: saved.paymentAmount || '',
      currency: saved.currency || '',
      fxRateToPKR: saved.fxRateToPKR || '',
      paymentDate: saved.paymentDate || '',
      paymentProof: saved.paymentProof || '',
      paymentProofLabel: saved.paymentProofLabel || '',
      contact: saved.contact || '',
      whatsapp: saved.whatsapp || '',
      email: saved.email || '',
      age: saved.age || '',
      plan: saved.plan || '',
      days: saved.days || '',
      fee: saved.fee || '',
      zoom: saved.zoom || '',
      link: saved.link || '',
      webAccount: saved.webAccount || '',
      roll: saved.roll || '',
      followup: saved.followup || '',
      parent: saved.parent || '',
      country: saved.country || '',
      notes: saved.notes || '',
      relatedTo: saved.relatedTo || '',
      relationType: saved.relationType || '',
      studyTogether: Boolean(saved.studyTogether),
      relationNotes: saved.relationNotes || '',
      sharedConfirmed: Boolean(saved.sharedConfirmed),
      rosterStatus: saved.status === 'Enrolled' ? 'Enrolled' : saved.status === 'Follow-up' ? 'Follow-up' : 'Lead',
      enrollmentRequest: saved.status === 'Enrolled' ? 'Enrolled' : saved.status === 'Withdrawn' ? 'Refused' : 'Pending',
    };
    if (stuIntakeIdx >= 0) {
      next.intake[stuIntakeIdx] = {
        ...next.intake[stuIntakeIdx],
        ...intakePatch,
        needsAttention: computeIntakeAttention({ ...next.intake[stuIntakeIdx], ...intakePatch }, next),
      };
    } else {
      next.intake.unshift({
        id: saved.id,
        route: 'Direct',
        ...intakePatch,
        needsAttention: computeIntakeAttention({ id: saved.id, ...intakePatch }, next),
      });
    }
  }

  if (table === 'intake') {
    const isEnrolled = saved.rosterStatus === 'Enrolled' || saved.enrollmentRequest === 'Enrolled';
    saved.needsAttention = computeIntakeAttention(saved, next);
    if (isEnrolled) {
      const sIdx = next.students.findIndex(
        (s) => s.id === saved.id || normalize(s.name) === normalize(saved.name)
      );
      const stuPatch = {
        id: saved.id,
        name: saved.name,
        course: saved.course || '',
        teacher: saved.teacher || '',
        joined: saved.joined || today,
        status: 'Enrolled',
        contact: saved.contact || '',
        whatsapp: saved.whatsapp || '',
        email: saved.email || '',
        age: saved.age || '',
        parent: saved.parent || '',
        country: saved.country || '',
        plan: saved.plan || '',
        days: saved.days || '',
        fee: saved.fee || '',
        payment:
          saved.payment === 'Paid'
            ? 'Paid'
            : saved.payment === 'Free'
              ? 'Free'
              : saved.payment === 'Pending'
                ? 'Pending'
                : 'Due',
        paymentAmount: saved.paymentAmount || '',
        currency: saved.currency || '',
        fxRateToPKR: saved.fxRateToPKR || '',
        paymentDate: saved.paymentDate || '',
        paymentProof: saved.paymentProof || '',
        paymentProofLabel: saved.paymentProofLabel || '',
        zoom: saved.zoom || '',
        link: saved.link || '',
        webAccount: saved.webAccount || '',
        roll: saved.roll || '',
        notes: saved.notes || '',
      };
      if (sIdx >= 0) {
        next.students[sIdx] = { ...next.students[sIdx], ...stuPatch };
      } else {
        next.students.unshift(stuPatch);
      }

      const targetStu = sIdx >= 0 ? next.students[sIdx] : next.students[0];
      const intakeDays = parseWeekdays(saved.days || targetStu.days);
      if (saved.teacher || intakeDays.length > 0) {
        for (const sl of next.slots) {
          if (
            (sl.studentId === targetStu.id || normalize(sl.studentName) === normalize(targetStu.name)) &&
            sl.status !== 'Closed'
          ) {
            if (saved.teacher) sl.teacher = saved.teacher;
            sl.studentId = targetStu.id;
            sl.studentName = targetStu.name;
          }
        }
        if (intakeDays.length > 0 && targetStu.time) {
          for (const day of intakeDays) {
            const hasDay = next.slots.some(
              (sl) =>
                (sl.studentId === targetStu.id || normalize(sl.studentName) === normalize(targetStu.name)) &&
                sl.weekday === day &&
                sl.status !== 'Closed'
            );
            if (!hasDay) {
              next.slots.push({
                id: genId('W'),
                studentId: targetStu.id,
                studentName: targetStu.name,
                teacher: saved.teacher || targetStu.teacher || '',
                weekday: day,
                time: targetStu.time,
                duration: 30,
                status: 'Active',
                from: targetStu.joined || today,
                until: '',
              });
            }
          }
        }
        next.sessions = next.sessions.map((ss) => {
          if (
            (ss.student === targetStu.id || normalize(ss.name) === normalize(targetStu.name)) &&
            ss.date >= today &&
            !MARK_SET.has(ss.studentMark) &&
            !MARK_SET.has(ss.teacherMark)
          ) {
            return {
              ...ss,
              student: targetStu.id,
              name: targetStu.name,
              teacher: saved.teacher || ss.teacher,
            };
          }
          return ss;
        });
      }
      syncZoomBinding(next, targetStu.name, 'Student', targetStu.zoom, targetStu.link);
      saved.needsAttention = computeIntakeAttention(saved, next);
    } else if (saved.rosterStatus === 'Follow-up') {
      const sIdx = next.students.findIndex(
        (s) => s.id === saved.id || normalize(s.name) === normalize(saved.name)
      );
      const stuPatch = {
        id: saved.id,
        name: saved.name,
        course: saved.course || '',
        teacher: saved.teacher || '',
        joined: saved.joined || '',
        status: 'Follow-up',
        contact: saved.contact || '',
        whatsapp: saved.whatsapp || '',
        email: saved.email || '',
        age: saved.age || '',
        parent: saved.parent || '',
        country: saved.country || '',
        plan: saved.plan || '',
        days: saved.days || '',
        fee: saved.fee || '',
        payment: saved.payment || 'Pending',
        paymentAmount: saved.paymentAmount || '',
        currency: saved.currency || '',
        fxRateToPKR: saved.fxRateToPKR || '',
        paymentDate: saved.paymentDate || '',
        paymentProof: saved.paymentProof || '',
        followup: saved.followup || '',
        notes: saved.notes || '',
      };
      if (sIdx >= 0) {
        next.students[sIdx] = { ...next.students[sIdx], ...stuPatch };
      } else {
        next.students.unshift(stuPatch);
      }
      next.slots = next.slots.map((sl) =>
        (sl.studentId === saved.id || normalize(sl.studentName) === normalize(saved.name)) && sl.status !== 'Closed'
          ? { ...sl, status: 'Paused' }
          : sl
      );
      saved.needsAttention = computeIntakeAttention(saved, next);
    }
  }

  if (table === 'slots') {
    recomputeStudentDaysFromSlots(next, saved.studentId, saved.studentName);
    const linkedStu = findStudentFor(next.students, saved.studentId || saved.studentName);
    next.intake = next.intake.map((i) => {
      if (i.id !== saved.studentId && normalize(i.name) !== normalize(saved.studentName)) return i;
      const updated = {
        ...i,
        teacher: linkedStu?.teacher || saved.teacher || i.teacher || '',
        days: linkedStu?.days || i.days || '',
      };
      return { ...updated, needsAttention: computeIntakeAttention(updated, next) };
    });
    next.sessions = next.sessions.map((ss) => {
      if (ss.date < today || MARK_SET.has(ss.studentMark) || MARK_SET.has(ss.teacherMark)) return ss;
      const d = new Date(`${ss.date}T12:00:00`);
      const wd = Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en', { weekday: 'long' });
      const matchesStu =
        (saved.studentId && ss.student === saved.studentId) ||
        normalize(ss.name) === normalize(saved.studentName);
      if (matchesStu && wd === saved.weekday) {
        return {
          ...ss,
          teacher: saved.teacher || ss.teacher,
          time: saved.time || ss.time,
          duration: saved.duration || ss.duration,
          bookingCheck: saved.status === 'Active' ? 'Booked' : ss.bookingCheck,
        };
      }
      return ss;
    });
  }

  if (table === 'teachers') {
    const oldNorm = normalize(oldRecord?.name);
    const newName = saved.name;
    if (oldRecord && oldNorm && normalize(newName) !== oldNorm) {
      next.students = next.students.map((st) =>
        normalize(st.teacher) === oldNorm ? { ...st, teacher: newName } : st
      );
      next.slots = next.slots.map((sl) =>
        normalize(sl.teacher) === oldNorm ? { ...sl, teacher: newName } : sl
      );
      next.sessions = next.sessions.map((ss) =>
        normalize(ss.teacher) === oldNorm ? { ...ss, teacher: newName } : ss
      );
      next.leads = next.leads.map((ld) =>
        normalize(ld.teacher) === oldNorm ? { ...ld, teacher: newName } : ld
      );
      next.demos = next.demos.map((dm) => ({
        ...dm,
        teacher: normalize(dm.teacher) === oldNorm ? newName : dm.teacher,
        backup1: normalize(dm.backup1) === oldNorm ? newName : dm.backup1,
        backup2: normalize(dm.backup2) === oldNorm ? newName : dm.backup2,
        backup3: normalize(dm.backup3) === oldNorm ? newName : dm.backup3,
      }));
      next.zoom = next.zoom.map((z) =>
        z.type === 'Teacher' && normalize(z.person) === oldNorm ? { ...z, person: newName } : z
      );
      next.tasks = next.tasks.map((tk) =>
        normalize(tk.assignee) === oldNorm ? { ...tk, assignee: newName } : tk
      );
      next.events = next.events.map((ev) =>
        normalize(ev.teacher) === oldNorm ? { ...ev, teacher: newName } : ev
      );
      next.intake = next.intake.map((row) => {
        if (normalize(row.teacher) !== oldNorm) return row;
        const updated = { ...row, teacher: newName };
        return { ...updated, needsAttention: computeIntakeAttention(updated, next) };
      });
    }
    syncZoomBinding(next, saved.name, 'Teacher', saved.zoom, saved.link);
  }

  if (table === 'demos') {
    const dNorm = normalize(saved.name);

    // The demo and the enrolled student are the same person: a corrected
    // number must reach the student record too, not just the demo. Only
    // propagate fields that actually changed, so unrelated edits never
    // overwrite a student's own number.
    // Every shared field the admin actually changed on the demo is pushed to
    // the linked student (age, email, parent, course, fee, plan, payment,
    // name, notes ...) so a later student save can never overwrite it with
    // stale data. Goes through upsertRecord so rename cascades, slots and
    // conflict checks all run.
    if (oldRecord) {
      const linkedStudent =
        findStudentForDemo(next.students || [], oldRecord) || findStudentForDemo(next.students || [], saved);
      if (linkedStudent && (!linkedStudent.sourceDemoId || linkedStudent.sourceDemoId === saved.id)) {
        const stuPatch = {};
        for (const field of STUDENT_DEMO_SHARED_FIELDS) {
          if (saved[field] === undefined) continue;
          if (String(saved[field] ?? '') === String(oldRecord[field] ?? '')) continue;
          if (String(saved[field] ?? '') === String(linkedStudent[field] ?? '')) continue;
          // Never blank out a student's value because the demo field was cleared.
          if (saved[field] === '' && linkedStudent[field]) continue;
          stuPatch[field] = saved[field];
        }
        if (Object.keys(stuPatch).length) {
          const stuRes = upsertRecord(next, 'students', {
            ...stuPatch,
            _existing: linkedStudent.id,
            sourceDemoId: linkedStudent.sourceDemoId || saved.id,
          });
          if (!stuRes.ok) return { ok: false, error: `Demo not saved - the linked student could not be updated: ${stuRes.error}` };
          Object.assign(next, stuRes.data);
          saved = next.demos.find((d) => d.id === saved.id) || saved;
        }
      }
    }

    const leadIdx = next.leads.findIndex(
      (l) =>
        l.demoId === saved.id ||
        (dNorm && normalize(l.name) === dNorm) ||
        (saved.contact && l.contact === saved.contact)
    );
    if (leadIdx >= 0) {
      const targetStatus =
        saved.enrollment === 'Enrolled'
          ? 'Converted'
          : saved.status === 'Not joining'
            ? 'Not Interested'
            : 'Demo Booked';
      next.leads[leadIdx] = {
        ...next.leads[leadIdx],
        status: targetStatus,
        teacher: saved.teacher || next.leads[leadIdx].teacher,
      };
    }

    next.intake = next.intake.map((row) => {
      const matched =
        row.sourceDemoId === saved.id || (dNorm && normalize(row.name) === dNorm);
      if (!matched) return row;
      const updated = {
        ...row,
        teacher: saved.teacher || row.teacher || '',
        course: saved.course || row.course || '',
        contact: saved.contact || row.contact || '',
        whatsapp: saved.whatsapp || row.whatsapp || '',
        age: saved.age || row.age || '',
        fee: saved.fee || row.fee || '',
        paymentAmount: saved.paymentAmount || row.paymentAmount || '',
        currency: saved.currency || row.currency || '',
        fxRateToPKR: saved.fxRateToPKR || row.fxRateToPKR || '',
        plan: saved.plan || row.plan || '',
        days: saved.days || row.days || '',
        followup: saved.followup || row.followup || '',
        email: saved.email || row.email || '',
        parent: saved.parent || row.parent || '',
        notes: saved.notes || row.notes || '',
        payment: isPaymentConfirmed(saved.payment) ? saved.payment : row.payment || 'Pending',
        ...(saved.enrollment === 'Follow-up' && row.rosterStatus !== 'Enrolled'
          ? { rosterStatus: 'Follow-up', enrollmentRequest: 'Pending' }
          : {}),
      };
      return { ...updated, needsAttention: computeIntakeAttention(updated, next) };
    });

    // A demo marked "Enrolled" must always match the Students roster. Editing
    // the enrollment decision on the demo form used to flip the demo badge to
    // Enrolled without ever creating the student. Paid/Free enrolls the
    // student (with weekly class slots); an unpaid decision goes to Follow-ups
    // through the same payment gate as the Enroll button.
    if (saved.enrollment === 'Enrolled') {
      const linkedStu = findStudentForDemo(next.students || [], saved);
      const paidEnough =
        isPaymentConfirmed(saved.payment) || isPaymentConfirmed(linkedStu?.payment);
      // A student already on the roster (or deliberately Paused/Withdrawn) is
      // never re-enrolled or demoted just because a demo was edited.
      const handled = linkedStu && ['Enrolled', 'Paused', 'Withdrawn'].includes(linkedStu.status);
      if (!handled) {
        const res = paidEnough
          ? enrollDemoStudentToRoster(next, saved)
          : moveToFollowUp(next, { demoId: saved.id });
        if (!res.ok) {
          return {
            ok: false,
            error: res.error || 'Could not sync this demo with the Students list.',
          };
        }
        Object.assign(next, res.data);
        saved = next.demos.find((d) => d.id === saved.id) || saved;
        if (!paidEnough) movedToFollowUp = true;
      }
    }
  }

  if (table === 'leads') {
    const oldNorm = normalize(oldRecord?.name);
    const lNorm = normalize(saved.name);
    next.demos = next.demos.map((dm) => {
      const matched =
        (saved.demoId && dm.id === saved.demoId) ||
        (oldNorm && normalize(dm.name) === oldNorm) ||
        (lNorm && normalize(dm.name) === lNorm);
      if (!matched) return dm;
      return {
        ...dm,
        name: saved.name || dm.name,
        contact: saved.contact || dm.contact,
        whatsapp: saved.whatsapp || dm.whatsapp,
        course: saved.course || dm.course,
        teacher: dm.teacher || saved.teacher || '',
      };
    });
    next.intake = next.intake.map((row) => {
      const matched =
        row.sourceLeadId === saved.id ||
        (oldNorm && normalize(row.name) === oldNorm) ||
        (lNorm && normalize(row.name) === lNorm);
      if (!matched) return row;
      const updated = {
        ...row,
        name: saved.name || row.name,
        contact: saved.contact || row.contact,
        whatsapp: saved.whatsapp || row.whatsapp,
        email: saved.email || row.email,
        course: saved.course || row.course,
        teacher: row.teacher || saved.teacher || '',
      };
      return { ...updated, needsAttention: computeIntakeAttention(updated, next) };
    });
  }

  if (table === 'zoom') {
    const pNorm = normalize(saved.person);
    if (saved.type === 'Teacher' && pNorm) {
      next.teachers = next.teachers.map((t) =>
        normalize(t.name) === pNorm
          ? { ...t, zoom: saved.id, link: saved.meeting || t.link }
          : t
      );
    } else if (saved.type === 'Student' && pNorm) {
      next.students = next.students.map((s) =>
        normalize(s.name) === pNorm
          ? { ...s, zoom: saved.id, link: saved.meeting || s.link }
          : s
      );
      next.intake = next.intake.map((row) =>
        normalize(row.name) === pNorm
          ? { ...row, zoom: saved.id, link: saved.meeting || row.link }
          : row
      );
    }
  }

  if (['students', 'demos', 'intake', 'slots'].includes(table)) {
    syncEnrollmentAndDemoTasks(next);
  }

  return { ok: true, data: next, record: saved, movedToFollowUp };
}

export function deleteRecordSynced(data, table, row) {
  const next = cloneData(data);
  const rowId = row?.id;
  next[table] = next[table].filter((x) => x.id !== rowId);
  const today = todayISO();

  if (table === 'students' && row) {
    const sNorm = normalize(row.name);
    next.slots = next.slots.filter(
      (sl) => sl.studentId !== row.id && normalize(sl.studentName) !== sNorm
    );
    next.sessions = next.sessions.filter(
      (ss) =>
        !(
          (ss.student === row.id || normalize(ss.name) === sNorm) &&
          ss.date >= today &&
          !MARK_SET.has(ss.studentMark) &&
          !MARK_SET.has(ss.teacherMark)
        )
    );
    next.zoom = next.zoom.map((z) =>
      z.type === 'Student' && (z.id === row.zoom || normalize(z.person) === sNorm)
        ? { ...z, person: '', status: 'Available' }
        : z
    );
    // A deleted student must not be resurrected on load by a demo that still
    // says Enrolled: record the explicit decision on the linked demo instead.
    next.demos = next.demos.map((d) =>
      d.enrollment === 'Enrolled' &&
      (d.sourceDemoId === row.id || (sNorm && normalize(d.name) === sNorm))
        ? { ...d, enrollment: 'Not enrolled' }
        : d
    );
  }

  if (table === 'slots' && row) {
    recomputeStudentDaysFromSlots(next, row.studentId, row.studentName);
  }

  if (table === 'zoom' && row) {
    const pNorm = normalize(row.person);
    if (row.type === 'Teacher') {
      next.teachers = next.teachers.map((t) =>
        t.zoom === row.id || (pNorm && normalize(t.name) === pNorm) ? { ...t, zoom: '' } : t
      );
    } else if (row.type === 'Student') {
      next.students = next.students.map((s) =>
        s.zoom === row.id || (pNorm && normalize(s.name) === pNorm) ? { ...s, zoom: '' } : s
      );
    }
  }

  if (['students', 'demos', 'slots', 'intake'].includes(table)) {
    syncEnrollmentAndDemoTasks(next);
  }

  return next;
}

const ATTENDANCE_LOG_FIELDS = ['studentMark', 'teacherMark', 'conducted', 'reviewed'];
const actorLabel = (actor) => {
  if (!actor) return 'System';
  if (typeof actor === 'string') return actor;
  return actor.name || actor.email || actor.role || 'System';
};

// Small, bounded audit trail kept on the session itself: who changed what and
// when. It is part of the shared payload, so every admin sees the same history.
function attendanceLogFor(target, patch, actor) {
  const changes = ATTENDANCE_LOG_FIELDS.filter(
    (field) => patch[field] !== undefined && String(patch[field]) !== String(target?.[field] ?? '')
  );
  const previous = Array.isArray(target?.attendanceLog) ? target.attendanceLog : [];
  if (!changes.length) return previous;
  const entry = {
    at: new Date().toISOString(),
    by: actorLabel(actor),
    changes: changes
      .map((field) => `${field}: ${target?.[field] || '—'} → ${patch[field] || '—'}`)
      .join(' · '),
  };
  return [...previous.slice(-19), entry];
}

export function markSessionFields(data, row, patch, actor = null) {
  // Monthly class quota: once a student's classes for this fee cycle are
  // complete and the fee is unpaid, new attendance stays paused. Reopening a
  // confirmation, notes and un-conducting an existing conducted class remain
  // allowed so records can still be corrected.
  const touchesAttendance =
    Boolean(patch?.studentMark || patch?.teacherMark) ||
    patch?.conducted === true ||
    patch?.reviewed === true;
  if (touchesAttendance) {
    const block = getSessionQuotaBlock(data, row);
    if (block) return { data, session: null, error: block };
  }
  const next = cloneData(data);
  const stu = findStudentFor(next.students, row.student || row.name);
  if (row.template) {
    const created = {
      id: genId('S'),
      student: stu?.id || row.student || '',
      name: stu?.name || row.name || '',
      type: row.type || 'Class',
      date: row.date,
      time: row.time || '',
      end: row.end || '',
      duration: Number(row.duration) || 30,
      teacher: row.teacher || '',
      // Keep the link to the weekly class so later slot edits stay in sync.
      slotId: row.slotId || '',
      studentMark: '',
      teacherMark: '',
      conducted: false,
      reviewed: false,
      notes: '',
      ...patch,
    };
    created.conducted = resolveSessionConducted(created, patch.conducted);
    created.status = deriveSessionStatus(created);
    created.attendanceLog = attendanceLogFor(
      {},
      Object.fromEntries(ATTENDANCE_LOG_FIELDS.filter((f) => created[f]).map((f) => [f, created[f]])),
      actor
    );
    if (created.studentMark || created.teacherMark || created.reviewed || created.conducted) {
      created.attendanceUpdatedAt = new Date().toISOString();
    }
    next.sessions = [created, ...next.sessions];
    return { data: next, session: created };
  }

  let updatedSession = null;
  next.sessions = next.sessions.map((s) => {
    // Duplicate IDs (old imports) must never make one click change several
    // classes: only the first matching session is updated.
    if (s.id !== row.id || updatedSession) return s;
    const merged = {
      ...s,
      student: stu?.id || s.student || '',
      name: stu?.name || s.name || '',
      ...patch,
    };
    const explicitCond = Object.prototype.hasOwnProperty.call(patch, 'conducted')
      ? patch.conducted
      : patch.studentMark === 'Present' || patch.teacherMark === 'Present'
        ? true
        : undefined;
    merged.conducted = resolveSessionConducted(merged, explicitCond);
    merged.status = deriveSessionStatus(merged);
    merged.attendanceLog = attendanceLogFor(
      s,
      Object.fromEntries(
        ATTENDANCE_LOG_FIELDS.filter((f) => String(merged[f] ?? '') !== String(s[f] ?? '')).map((f) => [
          f,
          merged[f],
        ])
      ),
      actor
    );
    if (merged.attendanceLog !== s.attendanceLog) {
      // Per-record version used when two admins/tabs edit the same class:
      // the newest edit wins instead of "whoever merged last".
      merged.attendanceUpdatedAt = new Date().toISOString();
    }
    updatedSession = merged;
    return merged;
  });

  return { data: next, session: updatedSession };
}

// An active coverup is one that is neither cancelled nor already marked
// absent/excused. While one exists the missed class must not become payable.
export function activeCoverupForSession(data, session) {
  if (!session || session.type === 'Coverup') return null;
  return (
    (data?.sessions || []).find(
      (c) =>
        c.type === 'Coverup' &&
        !c.cancelled &&
        !isAbsenceMark(c.studentMark) &&
        ((c.makeupForSessionId && c.makeupForSessionId === session.id) ||
          (c.makeupForDate &&
            c.makeupForDate === session.date &&
            isSameStudentEntity(c.student, c.name, session.student, sessionStudentName(session))))
    ) || null
  );
}

const notDueError = 'This class has not started yet. Attendance can be marked after its start time.';

export function markSessionAttendance(data, row, field, value, actor = null) {
  // Confirmed attendance is locked: a confirmed mark must not be silently
  // overwritten. Staff reopen the confirmation first, which is explicit.
  if (row?.reviewed && field !== 'reviewed') {
    return {
      ok: false,
      data,
      error: 'Attendance for this class is confirmed and locked. Reopen the confirmation to change it.',
    };
  }
  const isMarkField = field === 'studentMark' || field === 'teacherMark';
  if (isMarkField && !MARK_SET.has(value)) {
    return { ok: false, data, error: 'Choose Present, Absent or Excused.' };
  }
  // Applies to template rows too: a scheduled class for later today (or a
  // future day) must not be marked before it starts. Non-attendance patches
  // (creating the session from a template) are still allowed.
  if ((isMarkField || field === 'reviewed' || field === 'conducted') && !isSessionDue(row)) {
    return { ok: false, data, error: notDueError };
  }
  const res = markSessionFields(data, row, { [field]: value }, actor);
  if (!res.session) {
    return {
      ok: false,
      data,
      error: res.error || 'This class could not be found. Refresh the page and try again.',
    };
  }
  if (isSessionConducted(res.session) && activeCoverupForSession(data, res.session)) {
    return {
      ok: false,
      data,
      error: 'A coverup class is already scheduled for this missed class. Cancel the coverup before marking the original class conducted.',
    };
  }
  return { ok: true, ...res };
}

export function toggleSessionConducted(data, row, actor = null) {
  if (row?.reviewed) {
    return {
      ok: false,
      data,
      error: 'Attendance for this class is confirmed and locked. Reopen the confirmation to change it.',
    };
  }
  if (row?.template) {
    return {
      ok: false,
      data,
      error: 'Mark student and teacher attendance first, then set this class as conducted.',
    };
  }
  if (!isSessionDue(row)) {
    return { ok: false, data, error: notDueError };
  }
  if (row?.type === 'Demo') {
    return {
      ok: false,
      data,
      error: 'Demo classes are tracked separately and are not marked as payable conducted classes.',
    };
  }
  if (isSessionConducted(row)) {
    const res = markSessionFields(data, row, { conducted: false }, actor);
    return { ok: true, data: res.data, session: res.session, conducted: false };
  }
  if (isAbsenceMark(row?.studentMark) || isAbsenceMark(row?.teacherMark)) {
    return {
      ok: false,
      data,
      error: 'Cannot mark class conducted while student or teacher is Absent or Excused.',
    };
  }
  // Never fabricate marks: Conducted is only possible when both marks are
  // already Present (the teacher actually taught and the student attended).
  if (row?.studentMark !== 'Present' || row?.teacherMark !== 'Present') {
    return {
      ok: false,
      data,
      error: 'Mark both student and teacher attendance as Present before setting the class as conducted.',
    };
  }
  if (activeCoverupForSession(data, row)) {
    return {
      ok: false,
      data,
      error: 'A coverup class is already scheduled for this missed class. Cancel the coverup before marking the original class conducted.',
    };
  }
  const quotaBlock = getSessionQuotaBlock(data, row);
  if (quotaBlock) return { ok: false, data, error: quotaBlock };
  const res = markSessionFields(data, row, { conducted: true }, actor);
  if (!res.session) {
    return {
      ok: false,
      data,
      error: res.error || 'This class could not be found. Refresh the page and try again.',
    };
  }
  return { ok: true, data: res.data, session: res.session, conducted: true };
}

export function toggleSessionReviewed(data, row, actor = null) {
  if (!row) return { ok: false, data, error: 'Class not found.' };
  if (!row.reviewed) {
    if (!isSessionDue(row)) {
      return { ok: false, data, error: notDueError };
    }
    const needsTeacher = row.type !== 'Demo';
    if (!MARK_SET.has(row.studentMark) || (needsTeacher && !MARK_SET.has(row.teacherMark))) {
      return {
        ok: false,
        data,
        error: needsTeacher
          ? 'Mark both student and teacher attendance before confirming this class.'
          : 'Mark student attendance before confirming this demo.',
      };
    }
  }
  const res = markSessionFields(data, row, { reviewed: !row.reviewed }, actor);
  if (!res.session) {
    return {
      ok: false,
      data,
      error: res.error || 'This class could not be found. Refresh the page and try again.',
    };
  }
  return { ok: true, ...res };
}

export function approveReviewSlot(data, slotRow) {
  if (!slotRow) return { ok: false, error: 'Slot not found.' };
  if (!slotRow.teacher || !slotRow.time) {
    return { ok: false, error: 'Assign both a teacher and start time (PKT) before activating this slot.' };
  }
  const res = upsertRecord(data, 'slots', {
    ...slotRow,
    _existing: slotRow.id,
    status: 'Active',
    setupCheck: 'Ready',
  });
  if (!res.ok) return res;

  // Clear "Review weekday" warning on matching sessions
  const next = cloneData(res.data);
  next.sessions = next.sessions.map((ss) =>
    ss.slotId === slotRow.id && /review/i.test(ss.bookingCheck || '')
      ? { ...ss, bookingCheck: 'Booked', bookingReadiness: 'Ready' }
      : ss
  );
  return { ok: true, data: next, slot: res.record };
}

export function toggleTaskStatus(data, taskId, nextStatus) {
  const next = cloneData(data);
  const today = todayISO();
  next.tasks = next.tasks.map((t) => {
    if (t.id !== taskId) return t;
    const status = nextStatus || (t.status === 'Done' ? 'To Do' : 'Done');
    return {
      ...t,
      status,
      completedAt: status === 'Done' ? today : '',
    };
  });
  return next;
}

export function toggleTaskChecklistItem(data, taskId, itemId) {
  const next = cloneData(data);
  next.tasks = next.tasks.map((t) => {
    if (t.id !== taskId) return t;
    return {
      ...t,
      checklist: (t.checklist || []).map((c) => (c.id === itemId ? { ...c, done: !c.done } : c)),
    };
  });
  return next;
}

export function addTaskChecklistItem(data, taskId, text) {
  const cleanText = String(text || '').trim();
  if (!cleanText) return data;
  const next = cloneData(data);
  next.tasks = next.tasks.map((t) => {
    if (t.id !== taskId) return t;
    return {
      ...t,
      checklist: [...(t.checklist || []), { id: genId('C'), text: cleanText, done: false }],
    };
  });
  return next;
}

export function createSessionsForDate(data, date) {
  const next = cloneData(data);
  const dayRows = getDaySessions(date, next).filter((r) => r.template);
  if (!dayRows.length) return { data: next, createdCount: 0 };

  const created = dayRows.map((r) => {
    const stu = findStudentFor(next.students, r.student || r.name);
    return {
      id: genId('S'),
      student: stu?.id || r.student || '',
      name: stu?.name || r.name || '',
      type: 'Class',
      date,
      time: r.time || '',
      duration: Number(r.duration) || 30,
      teacher: r.teacher || '',
      status: 'Pending',
      studentMark: '',
      teacherMark: '',
      reviewed: false,
      notes: '',
    };
  });

  next.sessions = [...created, ...next.sessions];
  return { data: next, createdCount: created.length };
}

export function markAllPresentForDate(data, date, filterTeacher = '') {
  let working = cloneData(data);
  const teacherNorm = normalize(filterTeacher);
  // Only classes that have already started: bulk marking must never mark a
  // future class present (it would become payable before it happened).
  const rows = getDaySessions(date, working).filter(
    (r) => (!teacherNorm || normalize(r.teacher) === teacherNorm) && isSessionDue(r)
  );
  if (!rows.length) return { data: working, updatedCount: 0, skippedPaused: [] };

  const skippedPaused = [];
  let updatedCount = 0;
  // Mark one class at a time so the monthly fee pause is checked against the
  // live count: a student who reaches their monthly quota cannot have further
  // classes marked present until the fee is paid.
  for (const row of rows) {
    const persisted = row.template
      ? null
      : (working.sessions || []).find((s) => s.id === row.id);
    if (persisted?.reviewed) continue;
    if (row.type !== 'Demo') {
      const block = getSessionQuotaBlock(working, row);
      if (block) {
        const stu = findStudentFor(working.students, row.student || row.name);
        const label = stu?.name || sessionStudentName(row);
        if (!skippedPaused.includes(label)) skippedPaused.push(label);
        continue;
      }
    }
    const res = markSessionFields(
      working,
      row,
      { studentMark: 'Present', teacherMark: 'Present', ...(row.type === 'Demo' ? {} : { conducted: true }) },
      { name: 'Mark all present' }
    );
    if (!res.session) {
      if (res.error) {
        const label = sessionStudentName(row);
        if (!skippedPaused.includes(label)) skippedPaused.push(label);
      }
      continue;
    }
    working = res.data;
    updatedCount += 1;
  }

  return { data: working, updatedCount, skippedPaused };
}

// Spreadsheet imports build whole rows directly, so they need the same
// validation as the UI: valid marks, real dates/times, no duplicate IDs or
// exact duplicate classes, no attendance on a future class, and confirmed
// attendance stays locked.
export function sanitizeSessionRows(existingSessions = [], incomingRows = [], data = null) {
  const existingById = new Map((existingSessions || []).map((s) => [s.id, s]));
  const seenIds = new Set();
  const seenKeys = new Set();
  const skipped = [];
  const rows = [];
  const incoming = (incomingRows || []).filter((r) => r && typeof r === 'object');
  const incomingIds = new Set(incoming.map((r) => String(r.id || '').trim()).filter(Boolean));
  // A replace-style import may not contain every confirmed class. Confirmed
  // attendance must never disappear just because it was missing from a sheet.
  const preservedReviewed = (existingSessions || []).filter(
    (s) => s?.reviewed && s.id && !incomingIds.has(s.id)
  );
  for (const raw of [...preservedReviewed, ...incoming]) {
    const row = raw && typeof raw === 'object' ? { ...raw } : null;
    if (!row) continue;
    let id = String(row.id || '').trim() || genId('S');
    if (seenIds.has(id)) id = genId('S');
    seenIds.add(id);
    const date = normalizeDateString(row.date) || '';
    const time = normalizeTimeString(row.time) || '';
    let studentMark = MARK_SET.has(row.studentMark) ? row.studentMark : '';
    let teacherMark = MARK_SET.has(row.teacherMark) ? row.teacherMark : '';
    let reviewed = row.reviewed === true || row.reviewed === 'true';
    let conducted =
      row.conducted === true || row.conducted === 'true'
        ? true
        : row.conducted === false || row.conducted === 'false'
          ? false
          : undefined;
    const old = existingById.get(id);
    if (old?.reviewed) {
      studentMark = old.studentMark;
      teacherMark = old.teacherMark;
      conducted = old.conducted;
      reviewed = true;
      row.date = old.date;
      row.time = old.time;
      row.end = old.end;
      row.teacher = old.teacher;
      row.student = old.student;
      row.name = old.name;
    }
    const clean = {
      ...row,
      id,
      date,
      time,
      end: normalizeTimeString(row.end) || '',
      duration: Number(row.duration) > 0 ? Number(row.duration) : 30,
      studentMark,
      teacherMark,
      reviewed,
    };
    if (conducted !== undefined) clean.conducted = conducted;
    if (!old?.reviewed && (clean.studentMark || clean.teacherMark || clean.reviewed) && !isSessionDue(clean)) {
      clean.studentMark = '';
      clean.teacherMark = '';
      clean.reviewed = false;
      clean.conducted = false;
    }
    // Monthly fee pause: an import cannot mark new attendance for a paused
    // student (already conducted rows stay untouched for corrections).
    if (
      data &&
      !old?.reviewed &&
      !(old && isSessionConducted(old)) &&
      clean.type !== 'Demo' &&
      (clean.studentMark || clean.teacherMark || clean.conducted === true)
    ) {
      const stu = findStudentFor(data.students || [], clean.student || clean.name);
      if (stu && getStudentQuotaStatus(data, stu, todayISO())?.paused) {
        clean.studentMark = '';
        clean.teacherMark = '';
        clean.reviewed = false;
        clean.conducted = false;
      }
    }
    const key = `${normalize(clean.student || clean.name)}|${clean.date}|${clean.time}|${normalize(clean.teacher)}`;
    if (clean.date && seenKeys.has(key)) {
      skipped.push(clean);
      continue;
    }
    seenKeys.add(key);
    rows.push(clean);
  }
  return { rows, skipped };
}

function findStudentForDemo(students, demo) {
  if (!demo) return null;
  return (
    findStudentFor(students || [], demo.name) ||
    (demo.id ? (students || []).find((s) => s.sourceDemoId === demo.id) : null) ||
    null
  );
}

// Creates or promotes the student for a demo that was decided as Enrolled and
// patches the demo itself directly (never through upsertRecord), so callers can
// run it from inside the demos branch without re-entering the demo sync.
function enrollDemoStudentToRoster(data, demo, overrides = {}) {
  const existingStu = findStudentForDemo(data.students || [], demo);
  const effectivePayment =
    overrides.payment ||
    (isPaymentConfirmed(demo.payment)
      ? demo.payment
      : isPaymentConfirmed(existingStu?.payment)
        ? existingStu.payment
        : 'Pending');

  const enrollCurrency =
    normalizeCurrency(overrides.currency || overrides.paymentCurrency || demo.currency || existingStu?.currency) ||
    parseMoneyAmount(overrides.fee || demo.fee || existingStu?.fee).currency ||
    parseMoneyAmount(overrides.paymentAmount || demo.paymentAmount || existingStu?.paymentAmount).currency ||
    DEFAULT_CURRENCY;
  const enrollFxRate = overrides.fxRateToPKR ?? demo.fxRateToPKR ?? existingStu?.fxRateToPKR ?? '';

  const studentPayload = {
    ...(existingStu ? { ...existingStu, _existing: existingStu.id } : {}),
    name: overrides.name || demo.name,
    course: overrides.course || demo.course || '',
    teacher: overrides.teacher || demo.teacher || demo.backup1 || '',
    joined: overrides.joined || existingStu?.joined || todayISO(),
    status: 'Enrolled',
    contact: overrides.contact || demo.contact || '',
    whatsapp: overrides.whatsapp || demo.whatsapp || '',
    email: overrides.email ?? demo.email ?? existingStu?.email ?? '',
    age: overrides.age || demo.age || existingStu?.age || '',
    parent: overrides.parent || demo.parent || existingStu?.parent || '',
    notes: overrides.notes || demo.notes || existingStu?.notes || '',
    country: overrides.country || demo.country || existingStu?.country || '',
    paymentProof: overrides.paymentProof || demo.paymentProof || existingStu?.paymentProof || '',
    paymentProofLabel: overrides.paymentProofLabel || demo.paymentProofLabel || existingStu?.paymentProofLabel || '',
    paymentDate: overrides.paymentDate || demo.paymentDate || existingStu?.paymentDate || '',
    followup: overrides.followup || demo.followup || existingStu?.followup || '',
    days: overrides.days || demo.days || '',
    plan: overrides.plan || demo.plan || existingStu?.plan || '',
    time: overrides.time || demo.time || '',
    payment: effectivePayment,
    paymentAmount: overrides.paymentAmount || demo.paymentAmount || existingStu?.paymentAmount || '',
    currency: enrollCurrency,
    fxRateToPKR: enrollFxRate,
    fee:
      overrides.fee ||
      demo.fee ||
      existingStu?.fee ||
      (enrollCurrency === 'PKR' ? feeForPlan(overrides.plan || demo.plan) : '') ||
      '',
    relatedTo: overrides.relatedTo ?? demo.relatedTo ?? existingStu?.relatedTo ?? '',
    relationType: overrides.relationType ?? demo.relationType ?? existingStu?.relationType ?? '',
    studyTogether: overrides.studyTogether ?? demo.studyTogether ?? existingStu?.studyTogether ?? false,
    relationNotes: overrides.relationNotes ?? demo.relationNotes ?? existingStu?.relationNotes ?? '',
    sharedConfirmed: overrides.sharedConfirmed ?? demo.sharedConfirmed ?? existingStu?.sharedConfirmed ?? false,
    sourceDemoId: demo.id,
  };

  const stuResult = upsertRecord(data, 'students', studentPayload);
  if (!stuResult.ok) return stuResult;

  const next = cloneData(stuResult.data);
  next.demos = next.demos.map((d) =>
    d.id !== demo.id
      ? d
      : {
          ...d,
          status: 'Successful',
          enrollment: 'Enrolled',
          payment: effectivePayment,
          fee: studentPayload.fee || d.fee || '',
          paymentAmount: studentPayload.paymentAmount || d.paymentAmount || '',
          currency: stuResult.record?.currency || studentPayload.currency || d.currency || '',
          fxRateToPKR: stuResult.record?.fxRateToPKR || studentPayload.fxRateToPKR || d.fxRateToPKR || '',
          teacher: studentPayload.teacher || d.teacher,
          plan: studentPayload.plan || d.plan || '',
          days: studentPayload.days || d.days || '',
          time: studentPayload.time || d.time || '',
        }
  );

  // Auto-complete any demo follow-up task linked to this demo
  const today = todayISO();
  next.tasks = next.tasks.map((t) =>
    t.linkedTable === 'demos' && t.linkedId === demo.id && t.status !== 'Done'
      ? { ...t, status: 'Done', completedAt: today }
      : t
  );
  syncEnrollmentAndDemoTasks(next, today);

  return { ok: true, data: next, student: stuResult.record, movedToFollowUp: false };
}

export function enrollStudentFromDemo(data, demoId, overrides = {}) {
  const demo = (data?.demos || []).find((d) => d.id === demoId);
  if (!demo) return { ok: false, error: 'Demo record not found.' };

  const existingStu = findStudentForDemo(data.students || [], demo);
  const effectivePayment =
    overrides.payment ||
    (demo.payment === 'Paid' ? 'Paid' : demo.payment === 'Free' ? 'Free' : existingStu?.payment || 'Pending');

  if (!isPaymentConfirmed(effectivePayment)) {
    const res = moveToFollowUp(data, {
      demoId: demo.id,
      studentId: existingStu?.id || '',
      name: overrides.name || demo.name,
      course: overrides.course || demo.course || '',
      teacher: overrides.teacher || demo.teacher || demo.backup1 || '',
      contact: overrides.contact || demo.contact || '',
      whatsapp: overrides.whatsapp || demo.whatsapp || '',
      email: overrides.email ?? demo.email ?? existingStu?.email ?? '',
      age: overrides.age || demo.age || existingStu?.age || '',
      days: overrides.days || demo.days || '',
      plan: overrides.plan || demo.plan || existingStu?.plan || '',
      fee: overrides.fee || demo.fee || existingStu?.fee || '',
      time: overrides.time || demo.time || '',
      followupDate: overrides.followup || demo.followup || todayISO(),
      notes: overrides.notes || demo.notes || '',
    });
    if (!res.ok) return res;
    return { ok: true, data: res.data, student: res.student, movedToFollowUp: true };
  }

  return enrollDemoStudentToRoster(data, demo, { ...overrides, payment: effectivePayment });
}

export function convertLeadToDemo(data, leadId, demoOverrides = {}) {
  const lead = (data?.leads || []).find((l) => l.id === leadId);
  if (!lead) return { ok: false, error: 'Lead record not found.' };

  const res = upsertRecord(data, 'demos', {
    name: lead.name,
    date: demoOverrides.date || todayISO(),
    time: demoOverrides.time || '',
    contact: lead.contact || '',
    whatsapp: lead.whatsapp || '',
    age: lead.age || '',
    course: lead.course || '',
    teacher: demoOverrides.teacher || lead.teacher || '',
    backup1: demoOverrides.backup1 || lead.teacher || '',
    response1: demoOverrides.teacher ? 'Confirmed' : 'Not called',
    status: 'Scheduled',
    enrollment: 'Pending',
    payment: 'Pending',
    source: lead.source || '',
    notes: demoOverrides.notes || lead.notes || '',
  });
  return res;
}

export function auditAndRepairDatabase(data) {
  const issues = [];
  const raw = cloneData(data);

  for (const sl of raw.slots) {
    const stu = findStudentFor(raw.students, sl.studentId || sl.studentName);
    if (!stu && sl.status !== 'Closed') {
      issues.push({
        severity: 'warning',
        category: 'Unlinked slot',
        message: `Slot ${sl.id} (${sl.studentName}, ${sl.weekday}) has no matching student in Students roster.`,
      });
    } else if (stu) {
      if (!sl.studentId) {
        issues.push({
          severity: 'info',
          category: 'Missing ID link',
          message: `Slot ${sl.id} (${sl.studentName}) is not linked by student ID (${stu.id}).`,
        });
      }
      if (['Paused', 'Withdrawn', 'Follow-up'].includes(stu.status) && sl.status === 'Active') {
        issues.push({
          severity: 'high',
          category: 'Status mismatch',
          message: `${stu.name} is ${stu.status} but still has an Active slot (${sl.weekday} ${sl.time}).`,
        });
      }
    }
    if (sl.status === 'Review') {
      issues.push({
        severity: 'warning',
        category: 'Review slot',
        message: `Slot ${sl.id} (${sl.studentName} · ${sl.weekday} ${sl.time || 'time TBD'}) requires review.`,
      });
    }
  }

  for (const ss of raw.sessions) {
    if (ss.cancelled) continue;
    const stu = findStudentFor(raw.students, ss.student || ss.name);
    if (!ss.student && stu) {
      issues.push({
        severity: 'info',
        category: 'Unlinked session',
        message: `Session ${ss.id} (${ss.name} on ${ss.date}) is missing student ID ${stu.id}.`,
      });
    }
    const expectedStatus = deriveSessionStatus(ss);
    if (ss.status !== expectedStatus) {
      issues.push({
        severity: 'info',
        category: 'Status drift',
        message: `Session ${ss.id} (${ss.name}) has status "${ss.status}" instead of "${expectedStatus}".`,
      });
    }
    if (/blocked|overlap/i.test(ss.bookingCheck || '')) {
      issues.push({
        severity: 'high',
        category: 'Booking overlap',
        message: `Session ${ss.id} (${ss.name} · ${ss.date} ${ss.time}) has ${ss.bookingCheck}.`,
      });
    }
  }

  for (const stu of raw.students.filter((s) => s.status === 'Enrolled')) {
    if (!stu.teacher) {
      issues.push({
        severity: 'warning',
        category: 'Missing teacher',
        message: `Enrolled student ${stu.name} has no assigned class teacher.`,
      });
    }
    if (!stu.time) {
      issues.push({
        severity: 'warning',
        category: 'Missing class time',
        message: `Enrolled student ${stu.name} has no class time set.`,
      });
    }
    if (stu.payment === 'Due') {
      issues.push({
        severity: 'warning',
        category: 'Payment verification',
        message: `Enrolled student ${stu.name} has payment status Due.`,
      });
    }
  }

  for (const z of raw.zoom) {
    if (z.person && z.status === 'Available' && z.type !== 'Admin' && z.type !== 'Test') {
      issues.push({
        severity: 'info',
        category: 'Zoom status',
        message: `Zoom account ${z.id} is assigned to ${z.person} but marked "Available".`,
      });
    }
  }

  const repairedData = hydrateAndRepairData(raw);
  const autoFixableCount = issues.filter((i) =>
    ['Missing ID link', 'Status mismatch', 'Unlinked session', 'Status drift', 'Zoom status'].includes(
      i.category
    )
  ).length;

  return {
    issues,
    repairedData,
    autoFixableCount,
    totalIssues: issues.length,
  };
}

// Students/demos whose weekly plan doesn't match the class days picked
// ("4 days a week" but only Monday, Tuesday selected). Surfaced on the Issues
// page (Plan vs Days), the page banners and the record form so the mismatch is
// never silently saved. Only a plan that asks for MORE days than selected is
// listed here - extra class days are the fee-plan watch's job.
export function getPlanDaysMismatches(data = {}) {
  const items = [];
  // A student's active weekly slots are the ground truth for how many classes
  // each day holds (two 30/30 classes on Tuesday = 2 plan days), so a 1-hour
  // class day is never reported as a missing day.
  const studentSlots = (row) =>
    (data.slots || []).filter(
      (sl) =>
        ['Active', 'Review'].includes(sl.status) &&
        isSameStudentEntity(row.id, row.name, sl.studentId, sl.studentName)
    );
  const collect = (table, rows, keep) => {
    for (const row of rows || []) {
      if (!keep(row)) continue;
      const info = getPlanDaysInfo(row, {
        slots: table === 'students' ? studentSlots(row) : [],
      });
      if (!info.planDays || info.missingDays <= 0) continue;
      items.push({
        id: `plan-days-${table}-${row.id}`,
        table,
        type: 'plan-days',
        typeLabel: 'Plan vs Class Days',
        name: row.name || row.id,
        teacher: row.teacher || '',
        plan: row.plan || '',
        days: row.days || '',
        isUpcoming: true,
        record: row,
        ...info,
      });
    }
  };
  collect('students', data.students, (s) => s.status !== 'Withdrawn');
  collect('demos', data.demos, (d) => d.status !== 'Cancelled');
  return items;
}

export function getScheduleConflicts(data) {
  const today = todayISO();
  const raw = data || {};
  const slots = (raw.slots || []).filter(
    (sl) =>
      ['Active', 'Review'].includes(sl.status) &&
      sl.teacher &&
      sl.weekday &&
      sl.time &&
      !isStudentStopped(raw, sl.studentId, sl.studentName)
  );
  const demos = (raw.demos || []).filter(
    (d) => d.status !== 'Cancelled' && d.teacher && d.date && d.time
  );
  const sessions = (raw.sessions || []).filter(
    (s) => !s.cancelled && !isAbsenceMark(s.studentMark) && s.teacher && s.date && s.time
  );

  const conflicts = [];
  const seenKeys = new Set();
  const seenDemoRegular = new Set();

  const makeSlotItem = (sl) => ({
    id: sl.id,
    table: 'slots',
    kindLabel: 'Weekly Class',
    name: sl.studentName || sl.id,
    teacher: sl.teacher,
    date: '',
    weekday: sl.weekday,
    time: sl.time,
    end: sl.end || '',
    status: sl.status || 'Active',
    record: sl,
  });

  const makeDemoItem = (d) => ({
    id: d.id,
    table: 'demos',
    kindLabel: 'Demo Class',
    name: d.name || d.id,
    teacher: d.teacher,
    date: d.date,
    weekday: weekdayOfDate(d.date),
    time: d.time,
    end: d.end || '',
    status: d.status || 'Scheduled',
    record: d,
  });

  const makeSessionItem = (s) => ({
    id: s.id,
    table: 'sessions',
    kindLabel: s.type === 'Demo' ? 'Demo Session' : s.type === 'Coverup' ? 'Coverup Class' : 'Regular Class',
    name: sessionStudentName(s),
    teacher: s.teacher,
    date: s.date,
    weekday: weekdayOfDate(s.date),
    time: s.time,
    end: s.end || '',
    status: s.studentMark || s.status || 'Pending',
    record: s,
  });

  const makeHoursItem = (record, table, kindLabel, name, date, weekday, time, end, status) => ({
    id: record?.id || '',
    table,
    kindLabel,
    name,
    teacher: record?.teacher || '',
    date: date || '',
    weekday: weekday || '',
    time: time || '',
    end: end || '',
    status: status || 'Scheduled',
    record,
  });

  const pushConflict = (entry) => {
    if (seenKeys.has(entry.id)) return;
    seenKeys.add(entry.id);
    conflicts.push(entry);
  };

  // 0. Weekly classes / demos / dated sessions booked outside the teacher's
  // saved working hours for that weekday. These are existing bookings, so
  // they surface here for review instead of being blocked on edit.
  for (const sl of slots) {
    const hc = checkTeacherHoursForDay(raw, sl.teacher, sl.weekday, sl.time, sl.end, sl.duration || 30);
    if (!hc.outside) continue;
    const itemA = makeHoursItem(sl, 'slots', 'Weekly Class', sl.studentName || sl.id, '', sl.weekday, sl.time, sl.end, sl.status);
    const itemB = makeHoursItem(hc.teacher, 'teachers', 'Teacher Hours', sl.teacher, '', sl.weekday, sl.time, sl.end, 'Outside Hours');
    pushConflict({
      id: `hours-slot-${sl.id}`,
      type: 'outside-hours',
      typeLabel: 'Outside Teacher Hours',
      teacher: sl.teacher,
      date: '',
      weekday: sl.weekday,
      time: sl.time,
      isUpcoming: true,
      isBufferConflict: false,
      canFreeByAbsence: false,
      absenceTarget: null,
      hoursViolation: hoursViolationLabel(sl.teacher, sl.weekday, hc.dayHours, sl.time, sl.end, sl.duration || 30),
      teacherHoursLabel: formatWeeklyHours(hc.teacher),
      itemA,
      itemB,
    });
  }

  for (const d of demos) {
    const wd = weekdayOfDate(d.date);
    if (!wd) continue;
    const hc = checkTeacherHoursForDay(raw, d.teacher, wd, d.time, d.end, 30);
    if (!hc.outside) continue;
    const itemA = makeHoursItem(d, 'demos', 'Demo Class', d.name || d.id, d.date, wd, d.time, d.end, d.status);
    const itemB = makeHoursItem(hc.teacher, 'teachers', 'Teacher Hours', d.teacher, d.date, wd, d.time, d.end, 'Outside Hours');
    pushConflict({
      id: `hours-demo-${d.id}`,
      type: 'outside-hours',
      typeLabel: 'Outside Teacher Hours',
      teacher: d.teacher,
      date: d.date,
      weekday: wd,
      time: d.time,
      isUpcoming: d.date >= today,
      isBufferConflict: false,
      canFreeByAbsence: false,
      absenceTarget: null,
      hoursViolation: hoursViolationLabel(d.teacher, wd, hc.dayHours, d.time, d.end, 30),
      teacherHoursLabel: formatWeeklyHours(hc.teacher),
      itemA,
      itemB,
    });
  }

  // A Coverup Class reserves only its own class time (no 1-hour buffer), so
  // its hours check uses the actual duration too.
  const isCoverupRecord = (x) => x?.type === 'Coverup';
  for (const s of sessions) {
    const wd = weekdayOfDate(s.date);
    if (!wd) continue;
    const hc = checkTeacherHoursForDay(
      raw,
      s.teacher,
      wd,
      s.time,
      s.end,
      s.duration || 30,
      isCoverupRecord(s) ? s.duration || 30 : MIN_TEACHER_WINDOW_MINUTES
    );
    if (!hc.outside) continue;
    const itemA = makeHoursItem(
      s,
      'sessions',
      s.type === 'Demo' ? 'Demo Session' : s.type === 'Coverup' ? 'Coverup Class' : 'Regular Class',
      sessionStudentName(s),
      s.date,
      wd,
      s.time,
      s.end,
      s.studentMark || s.status || 'Pending'
    );
    const itemB = makeHoursItem(hc.teacher, 'teachers', 'Teacher Hours', s.teacher, s.date, wd, s.time, s.end, 'Outside Hours');
    pushConflict({
      id: `hours-sess-${s.id}`,
      type: 'outside-hours',
      typeLabel: 'Outside Teacher Hours',
      teacher: s.teacher,
      date: s.date,
      weekday: wd,
      time: s.time,
      isUpcoming: s.date >= today,
      isBufferConflict: false,
      canFreeByAbsence: false,
      absenceTarget: null,
      hoursViolation: hoursViolationLabel(s.teacher, wd, hc.dayHours, s.time, s.end, s.duration || 30),
      teacherHoursLabel: formatWeeklyHours(hc.teacher),
      itemA,
      itemB,
    });
  }

  // 1. Recurring weekly classes vs recurring weekly classes
  for (let i = 0; i < slots.length; i++) {
    const a = slots[i];
    const aRange = getTimeRange(a.time, a.end, a.duration || 30, MIN_TEACHER_WINDOW_MINUTES);
    for (let j = i + 1; j < slots.length; j++) {
      const b = slots[j];
      if (normalize(a.teacher) !== normalize(b.teacher) || a.weekday !== b.weekday) continue;
      if (!datesOverlap(a.from, a.until, b.from, b.until)) continue;
      const bRange = getTimeRange(b.time, b.end, b.duration || 30, MIN_TEACHER_WINDOW_MINUTES);
      if (!rangesOverlap(aRange.start, aRange.end, bRange.start, bRange.end)) continue;
      if (isApprovedSharedPair(raw, a, b, aRange.start, bRange.start)) continue;
      const isBufferConflict = !rangesOverlap(aRange.start, aRange.actualEnd, bRange.start, bRange.actualEnd);
      pushConflict({
        id: `slot-${a.id}-${b.id}`,
        type: 'regular-regular',
        typeLabel: 'Regular vs Regular',
        teacher: a.teacher,
        date: '',
        weekday: a.weekday,
        time: a.time,
        isUpcoming: true,
        isBufferConflict,
        canFreeByAbsence: false,
        absenceTarget: null,
        itemA: makeSlotItem(a),
        itemB: makeSlotItem(b),
      });
    }
  }

  // 2. Demo vs Demo
  for (let i = 0; i < demos.length; i++) {
    const a = demos[i];
    const aRange = getTimeRange(a.time, a.end, 30, MIN_TEACHER_WINDOW_MINUTES);
    for (let j = i + 1; j < demos.length; j++) {
      const b = demos[j];
      if (normalize(a.teacher) !== normalize(b.teacher) || a.date !== b.date) continue;
      const bRange = getTimeRange(b.time, b.end, 30, MIN_TEACHER_WINDOW_MINUTES);
      if (!rangesOverlap(aRange.start, aRange.end, bRange.start, bRange.end)) continue;
      if (isApprovedSharedPair(raw, a, b, aRange.start, bRange.start)) continue;
      const isBufferConflict = !rangesOverlap(aRange.start, aRange.actualEnd, bRange.start, bRange.actualEnd);
      pushConflict({
        id: `demo-${a.id}-${b.id}`,
        type: 'demo-demo',
        typeLabel: 'Demo vs Demo',
        teacher: a.teacher,
        date: a.date,
        weekday: weekdayOfDate(a.date),
        time: a.time,
        isUpcoming: a.date >= today,
        isBufferConflict,
        canFreeByAbsence: false,
        absenceTarget: null,
        itemA: makeDemoItem(a),
        itemB: makeDemoItem(b),
      });
    }
  }

  // 3. Demo vs Dated Session
  for (const d of demos) {
    const dRange = getTimeRange(d.time, d.end, 30, MIN_TEACHER_WINDOW_MINUTES);
    for (const s of sessions) {
      if (normalize(d.teacher) !== normalize(s.teacher) || d.date !== s.date) continue;
      const sRange = getTimeRange(s.time, s.end, s.duration || 30, MIN_TEACHER_WINDOW_MINUTES);
      if (!rangesOverlap(dRange.start, dRange.end, sRange.start, sRange.end)) continue;
      if (isApprovedSharedPair(raw, d, s, dRange.start, sRange.start)) continue;
      const isDemoSess = s.type === 'Demo';
      const isCoverupSess = s.type === 'Coverup';
      if (!isDemoSess && !isCoverupSess) {
        seenDemoRegular.add(`${d.id}|${normalize(sessionStudentName(s))}|${d.date}`);
      }
      const isBufferConflict = !rangesOverlap(dRange.start, dRange.actualEnd, sRange.start, sRange.actualEnd);
      // A coverup only conflicts on a real time overlap, never on the 1-hour buffer.
      if (isBufferConflict && isCoverupSess) continue;
      pushConflict({
        id: `demo-sess-${d.id}-${s.id}`,
        type: isDemoSess ? 'demo-demo' : 'demo-regular',
        typeLabel: isDemoSess ? 'Demo vs Demo' : 'Demo vs Regular',
        teacher: d.teacher,
        date: d.date,
        weekday: weekdayOfDate(d.date),
        time: d.time,
        isUpcoming: d.date >= today,
        isBufferConflict,
        canFreeByAbsence: !isDemoSess && !isCoverupSess,
        absenceTarget: !isDemoSess && !isCoverupSess ? s : null,
        itemA: makeDemoItem(d),
        itemB: makeSessionItem(s),
      });
    }
  }

  // 4. Demo vs Weekly Class (excluding ones already covered by a persisted session or freed by Absent/Excused)
  for (const d of demos) {
    const wd = weekdayOfDate(d.date);
    if (!wd) continue;
    const dRange = getTimeRange(d.time, d.end, 30, MIN_TEACHER_WINDOW_MINUTES);
    for (const sl of slots) {
      if (normalize(d.teacher) !== normalize(sl.teacher) || sl.weekday !== wd) continue;
      if (sl.from && sl.from > d.date) continue;
      if (sl.until && sl.until < d.date) continue;
      const slRange = getTimeRange(sl.time, sl.end, sl.duration || 30, MIN_TEACHER_WINDOW_MINUTES);
      if (!rangesOverlap(dRange.start, dRange.end, slRange.start, slRange.end)) continue;
      if (isApprovedSharedPair(raw, d, sl, dRange.start, slRange.start)) continue;

      const dedupeKey = `${d.id}|${normalize(sl.studentName)}|${d.date}`;
      if (seenDemoRegular.has(dedupeKey)) continue;
      if (isRegularSlotFreedOnDate(raw, sl, d.date).freed) continue;

      const stuId = sl.studentId || findStudentFor(raw.students || [], sl.studentName)?.id || '';
      const templateTarget = {
        id: `template-${sl.id}`,
        slotId: sl.id,
        student: stuId,
        name: sl.studentName,
        type: 'Class',
        date: d.date,
        time: sl.time || '',
        duration: Number(sl.duration) || 30,
        teacher: sl.teacher || '',
        template: true,
      };
      const isBufferConflict = !rangesOverlap(dRange.start, dRange.actualEnd, slRange.start, slRange.actualEnd);

      pushConflict({
        id: `demo-slot-${d.id}-${sl.id}`,
        type: 'demo-regular',
        typeLabel: 'Demo vs Regular',
        teacher: d.teacher,
        date: d.date,
        weekday: wd,
        time: d.time,
        isUpcoming: d.date >= today,
        isBufferConflict,
        canFreeByAbsence: true,
        absenceTarget: templateTarget,
        itemA: makeDemoItem(d),
        itemB: makeSlotItem(sl),
      });
    }
  }

  // 5. Dated Session vs Dated Session
  for (let i = 0; i < sessions.length; i++) {
    const a = sessions[i];
    const aRange = getTimeRange(a.time, a.end, a.duration || 30, MIN_TEACHER_WINDOW_MINUTES);
    for (let j = i + 1; j < sessions.length; j++) {
      const b = sessions[j];
      if (normalize(a.teacher) !== normalize(b.teacher) || a.date !== b.date) continue;
      const bRange = getTimeRange(b.time, b.end, b.duration || 30, MIN_TEACHER_WINDOW_MINUTES);
      if (!rangesOverlap(aRange.start, aRange.end, bRange.start, bRange.end)) continue;
      if (isApprovedSharedPair(raw, a, b, aRange.start, bRange.start)) continue;
      const bothDemo = a.type === 'Demo' && b.type === 'Demo';
      const oneDemo = a.type === 'Demo' || b.type === 'Demo';
      const type = bothDemo ? 'demo-demo' : oneDemo ? 'demo-regular' : 'regular-regular';
      const typeLabel = bothDemo ? 'Demo vs Demo' : oneDemo ? 'Demo vs Regular' : 'Regular vs Regular';
      const otherSess = oneDemo && !bothDemo ? (a.type === 'Demo' ? b : a) : null;
      const regularSess = otherSess && otherSess.type !== 'Coverup' ? otherSess : null;
      const isBufferConflict = !rangesOverlap(aRange.start, aRange.actualEnd, bRange.start, bRange.actualEnd);
      // A coverup only conflicts on a real time overlap, never on the 1-hour buffer.
      if (isBufferConflict && (isCoverupRecord(a) || isCoverupRecord(b))) continue;
      pushConflict({
        id: `sess-${a.id}-${b.id}`,
        type,
        typeLabel,
        teacher: a.teacher,
        date: a.date,
        weekday: weekdayOfDate(a.date),
        time: a.time,
        isUpcoming: a.date >= today,
        isBufferConflict,
        canFreeByAbsence: Boolean(regularSess),
        absenceTarget: regularSess,
        itemA: makeSessionItem(a),
        itemB: makeSessionItem(b),
      });
    }
  }

  // 6. Dated Session vs Weekly Class (different student, no persisted session for that slot on that date)
  for (const s of sessions) {
    const wd = weekdayOfDate(s.date);
    if (!wd) continue;
    const sRange = getTimeRange(s.time, s.end, s.duration || 30, MIN_TEACHER_WINDOW_MINUTES);
    for (const sl of slots) {
      if (normalize(s.teacher) !== normalize(sl.teacher) || sl.weekday !== wd) continue;
      if (isSameStudentEntity(s.student, sessionStudentName(s), sl.studentId, sl.studentName)) continue;
      if (sl.from && sl.from > s.date) continue;
      if (sl.until && sl.until < s.date) continue;
      const slRange = getTimeRange(sl.time, sl.end, sl.duration || 30, MIN_TEACHER_WINDOW_MINUTES);
      if (!rangesOverlap(sRange.start, sRange.end, slRange.start, slRange.end)) continue;
      if (isApprovedSharedPair(raw, s, sl, sRange.start, slRange.start)) continue;
      if (findPersistedSessionForSlotOnDate(raw, sl, s.date)) continue;

      const isDemoSess = s.type === 'Demo';
      const stuId = sl.studentId || findStudentFor(raw.students || [], sl.studentName)?.id || '';
      const templateTarget = isDemoSess
        ? {
            id: `template-${sl.id}`,
            slotId: sl.id,
            student: stuId,
            name: sl.studentName,
            type: 'Class',
            date: s.date,
            time: sl.time || '',
            duration: Number(sl.duration) || 30,
            teacher: sl.teacher || '',
            template: true,
          }
        : null;
      const isBufferConflict = !rangesOverlap(sRange.start, sRange.actualEnd, slRange.start, slRange.actualEnd);
      // A coverup only conflicts on a real time overlap, never on the 1-hour buffer.
      if (isBufferConflict && isCoverupRecord(s)) continue;

      pushConflict({
        id: `sess-slot-${s.id}-${sl.id}`,
        type: isDemoSess ? 'demo-regular' : 'regular-regular',
        typeLabel: isDemoSess ? 'Demo vs Regular' : 'Regular vs Regular',
        teacher: s.teacher,
        date: s.date,
        weekday: wd,
        time: s.time,
        isUpcoming: s.date >= today,
        isBufferConflict,
        canFreeByAbsence: isDemoSess,
        absenceTarget: templateTarget,
        itemA: makeSessionItem(s),
        itemB: makeSlotItem(sl),
      });
    }
  }

  return conflicts.sort((a, b) => {
    if (a.isUpcoming !== b.isUpcoming) return a.isUpcoming ? -1 : 1;
    const dateCmp = (b.date || '9999-99-99').localeCompare(a.date || '9999-99-99');
    if (dateCmp !== 0) return dateCmp;
    return (a.time || '').localeCompare(b.time || '');
  });
}

function resolveLinkedEntities(data, target = {}) {
  const students = data?.students || [];
  const demos = data?.demos || [];
  const intake = data?.intake || [];
  const leads = data?.leads || [];

  const targetName = target.name || target.studentName || '';
  const nameNorm = normalize(targetName);

  const student =
    (target.studentId && students.find((s) => s.id === target.studentId)) ||
    (target.id && students.find((s) => s.id === target.id)) ||
    (nameNorm && students.find((s) => normalize(s.name) === nameNorm)) ||
    null;

  const resolvedNorm = normalize(student?.name || targetName);

  const demo =
    (target.demoId && demos.find((d) => d.id === target.demoId)) ||
    (target.sourceDemoId && demos.find((d) => d.id === target.sourceDemoId)) ||
    (target.id && demos.find((d) => d.id === target.id)) ||
    (resolvedNorm && demos.find((d) => normalize(d.name) === resolvedNorm)) ||
    null;

  const intakeRow =
    (target.intakeId && intake.find((i) => i.id === target.intakeId)) ||
    (student?.id && intake.find((i) => i.id === student.id)) ||
    (demo?.id && intake.find((i) => i.sourceDemoId === demo.id)) ||
    (target.id && intake.find((i) => i.id === target.id)) ||
    (resolvedNorm && intake.find((i) => normalize(i.name) === resolvedNorm)) ||
    null;

  const lead =
    (target.leadId && leads.find((l) => l.id === target.leadId)) ||
    (demo?.id && leads.find((l) => l.demoId === demo.id)) ||
    (student?.sourceLeadId && leads.find((l) => l.id === student.sourceLeadId)) ||
    (target.id && leads.find((l) => l.id === target.id)) ||
    (resolvedNorm && leads.find((l) => normalize(l.name) === resolvedNorm)) ||
    null;

  return { student, demo, intakeRow, lead };
}

export function getFollowUpPipeline(data, refDate = todayISO()) {
  const students = data?.students || [];
  const demos = data?.demos || [];
  const intake = data?.intake || [];
  const leads = data?.leads || [];

  const byKey = new Map();
  const keyFor = (name, fallbackId) => normalize(name) || `id:${fallbackId}`;

  const ensureEntry = (name, fallbackId) => {
    const k = keyFor(name, fallbackId);
    if (!byKey.has(k)) {
      byKey.set(k, {
        name: name || '',
        student: null,
        demo: null,
        intakeRow: null,
        lead: null,
      });
    }
    const entry = byKey.get(k);
    if (!entry.name && name) entry.name = name;
    return entry;
  };

  for (const s of students) {
    const e = ensureEntry(s.name, s.id);
    if (!e.student) e.student = s;
  }
  // Prefer the demo that best represents the student's current state: an explicit
  // Follow-up flag wins, then an open demo, then the most recent date.
  const demoRank = (d) => {
    if (!d) return -1;
    return (
      (d.enrollment === 'Follow-up' ? 100 : d.enrollment === 'Pending' ? 20 : 0) +
      (!['Cancelled', 'Not joining'].includes(d.status) ? 10 : 0) +
      (['Done', 'Successful'].includes(d.status) ? 5 : 0)
    );
  };
  for (const d of demos) {
    const e = ensureEntry(d.name, d.id);
    if (!e.demo) {
      e.demo = d;
      continue;
    }
    const diff = demoRank(d) - demoRank(e.demo);
    if (diff > 0 || (diff === 0 && (d.date || '') > (e.demo.date || ''))) {
      e.demo = d;
    }
  }
  for (const i of intake) {
    const e = ensureEntry(i.name, i.id);
    if (!e.intakeRow) e.intakeRow = i;
  }
  for (const l of leads) {
    const e = ensureEntry(l.name, l.id);
    if (!e.lead) e.lead = l;
  }

  const items = [];

  for (const entry of byKey.values()) {
    const { student, demo, intakeRow, lead } = entry;

    // Skip withdrawn/paused students or refused/cancelled/not-joining without an explicit Follow-up flag
    if (student && ['Paused', 'Withdrawn'].includes(student.status)) continue;
    if (
      student &&
      student.status === 'Enrolled' &&
      demo?.enrollment !== 'Follow-up' &&
      (isPaymentConfirmed(student.payment) || studentHasActiveSlots(data, student))
    ) {
      continue;
    }

    const noteText = `${demo?.notes || ''} ${intakeRow?.notes || ''}`;
    const commitHint = /expected|commit|will pay|ready|join|agreed|confirm|follow/i.test(noteText);
    const rescheduleHint =
      /reschedul|re-schedul|another time|other time|new time|time confirm|confirm(ed)? time|postpon|next time|dobara|phir se|baad me|baad mein/i.test(
        noteText
      );
    const demoDone = Boolean(demo && ['Done', 'Successful'].includes(demo.status));
    const demoMissed = Boolean(
      demo &&
        !demoDone &&
        !['Cancelled', 'Not joining', 'Unsuccessful'].includes(demo.status) &&
        (demo.status === 'Reschedule' ||
          demo.status === 'No show' ||
          (demo.status === 'Scheduled' && demo.date && demo.date < refDate))
    );
    const hasUpcomingDemo = demoMissed
      ? demos.some(
          (d) =>
            d !== demo &&
            d.status === 'Scheduled' &&
            d.date >= refDate &&
            normalize(d.name) === normalize(entry.name)
        )
      : false;
    // Demo did not happen, the student wants a new time, and no new time is confirmed yet.
    const reschedulePending = Boolean(
      demoMissed &&
        !hasUpcomingDemo &&
        (demo.status === 'Reschedule' || demo.status === 'No show' || rescheduleHint)
    );
    // Demo happened and the student gave a commitment (fee/joining discussion).
    const committedAfterDemo = Boolean(
      demoDone &&
        (demo.enrollment === 'Follow-up' ||
          commitHint ||
          demo.payment === 'Paid' ||
          ['Paid', 'Free'].includes(demo.payment))
    );

    if (!student && demo) {
      // An explicit Follow-up flag always wins, even if the demo was closed as
      // No show / Unsuccessful / Cancelled / Not joining.
      if (
        ['Cancelled', 'Not joining', 'Unsuccessful', 'No show'].includes(demo.status) &&
        !reschedulePending &&
        demo.enrollment !== 'Follow-up'
      ) {
        continue;
      }
      if (demo.enrollment === 'Not enrolled' || demo.enrollment === 'Enrolled') continue;
    }

    if (!student && !demo && intakeRow) {
      if (intakeRow.enrollmentRequest === 'Refused' || intakeRow.rosterStatus === 'Enrolled') continue;
    }

    let category = '';

    if (
      student?.status === 'Follow-up' ||
      demo?.enrollment === 'Follow-up' ||
      intakeRow?.rosterStatus === 'Follow-up' ||
      (demo &&
        ['Done', 'Successful'].includes(demo.status) &&
        demo.enrollment === 'Pending' &&
        (demo.status === 'Successful' || commitHint))
    ) {
      category = 'awaiting-payment';
    } else if (
      student &&
      student.status === 'Enrolled' &&
      !isPaymentConfirmed(student.payment) &&
      !studentHasActiveSlots(data, student)
    ) {
      category = 'unpaid-roster';
    } else if (reschedulePending) {
      category = 'reschedule-pending';
    } else if (demo && demo.status === 'Done' && demo.enrollment === 'Pending') {
      category = 'post-demo';
    } else {
      continue;
    }

    const bucket = committedAfterDemo ? 'committed' : reschedulePending ? 'reschedule' : '';

    const plan = student?.plan || demo?.plan || intakeRow?.plan || '';
    const explicitFee = student?.fee || demo?.fee || intakeRow?.fee || '';
    const itemCurrency = getRecordCurrency({
      currency: student?.currency || demo?.currency || intakeRow?.currency || '',
      fee: explicitFee,
      paymentAmount: student?.paymentAmount || demo?.paymentAmount || intakeRow?.paymentAmount || '',
    });
    const suggestedFee = itemCurrency === 'PKR' ? feeForPlan(plan) : '';
    const fee = explicitFee || suggestedFee || '';
    const itemFxRate = student?.fxRateToPKR || demo?.fxRateToPKR || intakeRow?.fxRateToPKR || '';
    const followupDate = student?.followup || demo?.followup || intakeRow?.followup || '';
    const isOverdue = Boolean(followupDate && followupDate < refDate);

    const categoryLabel =
      category === 'awaiting-payment'
        ? 'Awaiting Payment'
        : category === 'unpaid-roster'
          ? 'Unpaid in Students'
          : category === 'reschedule-pending'
            ? 'Reschedule · Time Pending'
            : 'Post-Demo Pending';

    items.push({
      uid: student?.id || demo?.id || intakeRow?.id || keyFor(entry.name, Math.random()),
      category,
      categoryLabel,
      bucket,
      name: student?.name || demo?.name || intakeRow?.name || lead?.name || 'Student',
      course: student?.course || demo?.course || intakeRow?.course || lead?.course || '',
      teacher:
        student?.teacher ||
        demo?.teacher ||
        demo?.backup1 ||
        intakeRow?.teacher ||
        lead?.teacher ||
        '',
      plan,
      fee,
      suggestedFee,
      payment: student?.payment || demo?.payment || intakeRow?.payment || 'Pending',
      paymentAmount: student?.paymentAmount || demo?.paymentAmount || intakeRow?.paymentAmount || '',
      currency: itemCurrency,
      fxRateToPKR: itemFxRate,
      contact: student?.contact || demo?.contact || intakeRow?.contact || lead?.contact || '',
      whatsapp: student?.whatsapp || demo?.whatsapp || intakeRow?.whatsapp || lead?.whatsapp || '',
      email: student?.email || intakeRow?.email || lead?.email || '',
      demoDate: demo?.date || '',
      demoStatus: demo?.status || '',
      followupDate,
      isOverdue,
      days: student?.days || demo?.days || intakeRow?.days || '',
      time: student?.time || demo?.time || '',
      notes: [student?.notes, demo?.notes, intakeRow?.notes].filter(Boolean).join(' · '),
      studentId: student?.id || '',
      demoId: demo?.id || '',
      intakeId: intakeRow?.id || '',
      leadId: lead?.id || '',
      studentRecord: student,
      demoRecord: demo,
      intakeRecord: intakeRow,
      leadRecord: lead,
    });
  }

  const catRank = {
    'awaiting-payment': 0,
    'unpaid-roster': 1,
    'reschedule-pending': 2,
    'post-demo': 3,
  };
  items.sort((a, b) => {
    const cDiff = (catRank[a.category] ?? 9) - (catRank[b.category] ?? 9);
    if (cDiff !== 0) return cDiff;
    if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
    const fDiff = (a.followupDate || '9999-99-99').localeCompare(b.followupDate || '9999-99-99');
    if (fDiff !== 0) return fDiff;
    return (b.demoDate || '').localeCompare(a.demoDate || '');
  });

  return {
    items,
    counts: {
      total: items.length,
      awaitingPayment: items.filter((x) => x.category === 'awaiting-payment').length,
      unpaidRoster: items.filter((x) => x.category === 'unpaid-roster').length,
      postDemo: items.filter((x) => x.category === 'post-demo').length,
      committed: items.filter((x) => x.bucket === 'committed').length,
      reschedule: items.filter((x) => x.bucket === 'reschedule').length,
      overdue: items.filter((x) => x.isOverdue).length,
    },
  };
}

export function moveToFollowUp(data, target = {}) {
  const { student, demo, intakeRow, lead } = resolveLinkedEntities(data, target);
  const today = todayISO();
  const next = cloneData(data);

  const name = target.name || student?.name || demo?.name || intakeRow?.name || lead?.name || '';
  if (!name) return { ok: false, error: 'Student name is required for follow-up.' };

  const plan = target.plan ?? student?.plan ?? demo?.plan ?? intakeRow?.plan ?? '';
  const followUpCurrency =
    normalizeCurrency(target.currency || target.paymentCurrency || student?.currency || demo?.currency || intakeRow?.currency) ||
    parseMoneyAmount(target.fee ?? student?.fee ?? demo?.fee ?? intakeRow?.fee).currency ||
    DEFAULT_CURRENCY;
  const followUpFxRate =
    target.fxRateToPKR ?? target.exchangeRate ?? student?.fxRateToPKR ?? demo?.fxRateToPKR ?? intakeRow?.fxRateToPKR ?? '';
  const rawFee = target.fee ?? student?.fee ?? demo?.fee ?? intakeRow?.fee ?? (followUpCurrency === 'PKR' ? feeForPlan(plan) : '') ?? '';
  const feeParsed = parseMoneyAmount(rawFee);
  const fee = feeParsed.numeric != null && feeParsed.currency ? feeParsed.amount : rawFee;
  const followupDate =
    target.followupDate ?? target.followup ?? student?.followup ?? demo?.followup ?? intakeRow?.followup ?? today;
  const teacher = target.teacher ?? student?.teacher ?? demo?.teacher ?? intakeRow?.teacher ?? lead?.teacher ?? '';
  const course = target.course ?? student?.course ?? demo?.course ?? intakeRow?.course ?? lead?.course ?? '';
  const contact = target.contact ?? student?.contact ?? demo?.contact ?? intakeRow?.contact ?? lead?.contact ?? '';
  const whatsapp = target.whatsapp ?? student?.whatsapp ?? demo?.whatsapp ?? intakeRow?.whatsapp ?? lead?.whatsapp ?? '';
  const email = target.email ?? student?.email ?? intakeRow?.email ?? lead?.email ?? '';
  const age = target.age || student?.age || demo?.age || intakeRow?.age || lead?.age || '';
  const days = target.days ?? student?.days ?? demo?.days ?? intakeRow?.days ?? '';
  const time = target.time ?? student?.time ?? demo?.time ?? '';
  const payment =
    isPaymentConfirmed(target.payment)
      ? 'Pending'
      : target.payment ||
        (student && !isPaymentConfirmed(student.payment) ? student.payment : '') ||
        demo?.payment ||
        'Pending';
  const notes = target.notes ?? student?.notes ?? demo?.notes ?? intakeRow?.notes ?? '';

  let savedStudent = null;
  if (student) {
    next.students = next.students.map((s) => {
      if (s.id !== student.id) return s;
      savedStudent = {
        ...s,
        status: 'Follow-up',
        payment,
        plan,
        fee,
        currency: followUpCurrency,
        fxRateToPKR: followUpFxRate,
        teacher,
        course,
        contact,
        whatsapp,
        email,
        age,
        days,
        time,
        followup: followupDate,
        notes,
      };
      return savedStudent;
    });
  } else {
    savedStudent = {
      id: genId('P'),
      name,
      course,
      teacher,
      joined: '',
      status: 'Follow-up',
      contact,
      whatsapp,
      email,
      age,
      plan,
      fee,
      currency: followUpCurrency,
      fxRateToPKR: followUpFxRate,
      paymentAmount: '',
      days,
      time,
      payment,
      followup: followupDate,
      notes,
      ...(demo?.id ? { sourceDemoId: demo.id } : {}),
      ...(lead?.id ? { sourceLeadId: lead.id } : {}),
    };
    next.students.unshift(savedStudent);
  }

  // Pause any non-closed weekly slots so Follow-up students never schedule active classes
  next.slots = next.slots.map((sl) =>
    (sl.studentId === savedStudent.id || normalize(sl.studentName) === normalize(savedStudent.name)) &&
    sl.status !== 'Closed'
      ? { ...sl, status: 'Paused' }
      : sl
  );

  if (demo) {
    next.demos = next.demos.map((d) =>
      d.id !== demo.id
        ? d
        : {
            ...d,
            status: d.status === 'Scheduled' ? 'Done' : d.status || 'Done',
            enrollment: 'Follow-up',
            followup: followupDate,
            plan: plan || d.plan || '',
            fee: fee || d.fee || '',
            currency: followUpCurrency || d.currency || '',
            fxRateToPKR: followUpFxRate || d.fxRateToPKR || '',
            teacher: teacher || d.teacher || '',
            notes: notes || d.notes || '',
          }
    );
  }

  const intakePatch = {
    name: savedStudent.name,
    course,
    teacher,
    contact,
    whatsapp,
    email,
    age,
    plan,
    days,
    fee,
    currency: followUpCurrency,
    fxRateToPKR: followUpFxRate,
    payment,
    followup: followupDate,
    rosterStatus: 'Follow-up',
    enrollmentRequest: 'Pending',
    ...(demo?.id ? { sourceDemoId: demo.id } : {}),
    ...(lead?.id ? { sourceLeadId: lead.id } : {}),
  };
  if (intakeRow) {
    next.intake = next.intake.map((row) => {
      if (row.id !== intakeRow.id) return row;
      const updated = { ...row, ...intakePatch };
      return { ...updated, needsAttention: computeIntakeAttention(updated, next) };
    });
  } else {
    next.intake.unshift({
      id: savedStudent.id,
      route: demo ? 'Demo' : 'Direct',
      ...intakePatch,
      needsAttention: computeIntakeAttention({ id: savedStudent.id, ...intakePatch }, next),
    });
  }

  if (lead && lead.status !== 'Converted') {
    next.leads = next.leads.map((l) =>
      l.id === lead.id ? { ...l, status: demo ? 'Demo Booked' : 'Contacted', teacher: teacher || l.teacher } : l
    );
  }

  syncEnrollmentAndDemoTasks(next, today);
  return { ok: true, data: next, student: savedStudent };
}

export function confirmPaymentAndEnroll(data, target = {}, paymentData = {}) {
  const { student, demo, intakeRow, lead } = resolveLinkedEntities(data, target);
  const paymentStatus = paymentData.payment;
  if (!isPaymentConfirmed(paymentStatus)) {
    return { ok: false, error: 'Select Paid or Free to confirm payment and enroll.' };
  }

  const name = paymentData.name || target.name || student?.name || demo?.name || intakeRow?.name || lead?.name || '';
  if (!name) return { ok: false, error: 'Student name is required.' };

  const plan = paymentData.plan ?? target.plan ?? student?.plan ?? demo?.plan ?? intakeRow?.plan ?? '';
  const rawFee =
    paymentStatus === 'Free'
      ? String(paymentData.fee ?? '0')
      : String(
          paymentData.fee ?? target.fee ?? student?.fee ?? demo?.fee ?? intakeRow?.fee ?? ''
        ).trim();
  const rawPaymentAmount =
    paymentStatus === 'Free'
      ? String(paymentData.paymentAmount ?? '0')
      : String(
          paymentData.paymentAmount ??
            target.paymentAmount ??
            student?.paymentAmount ??
            demo?.paymentAmount ??
            intakeRow?.paymentAmount ??
            ''
        ).trim();
  const currency =
    normalizeCurrency(
      paymentData.currency || paymentData.paymentCurrency || target.currency || target.paymentCurrency ||
        student?.currency || demo?.currency || intakeRow?.currency || ''
    ) ||
    parseMoneyAmount(rawFee).currency ||
    parseMoneyAmount(rawPaymentAmount).currency ||
    DEFAULT_CURRENCY;
  const fxRateToPKR =
    paymentData.fxRateToPKR ?? paymentData.exchangeRate ?? target.fxRateToPKR ??
    student?.fxRateToPKR ?? demo?.fxRateToPKR ?? intakeRow?.fxRateToPKR ?? '';
  // Standard PKR plan fees only auto-fill PKR records; a foreign-currency
  // student must bring their own agreed fee (never "5000" read as pounds).
  const feeText = rawFee || (currency === 'PKR' ? feeForPlan(plan) : '');
  const feeParsed = parseMoneyAmount(feeText);
  const fee = feeParsed.numeric != null && feeParsed.currency ? feeParsed.amount : feeText;
  const paidParsed = parseMoneyAmount(rawPaymentAmount);
  const paymentAmount =
    paidParsed.numeric != null && paidParsed.currency ? paidParsed.amount : rawPaymentAmount;

  if (paymentStatus === 'Paid' && !fee) {
    return { ok: false, error: `Enter monthly fee (${currency}) before enrolling this student.` };
  }
  if (paymentStatus === 'Paid' && !paymentAmount) {
    return { ok: false, error: `Enter amount paid (${currency}) before confirming Paid status.` };
  }

  const today = todayISO();
  const teacher = paymentData.teacher ?? target.teacher ?? student?.teacher ?? demo?.teacher ?? demo?.backup1 ?? intakeRow?.teacher ?? lead?.teacher ?? '';
  const days = paymentData.days ?? target.days ?? student?.days ?? demo?.days ?? intakeRow?.days ?? '';
  const time = paymentData.time ?? target.time ?? student?.time ?? demo?.time ?? '';
  const course = paymentData.course ?? target.course ?? student?.course ?? demo?.course ?? intakeRow?.course ?? lead?.course ?? '';

  const studentPayload = {
    ...(student ? { ...student, _existing: student.id } : {}),
    name,
    course,
    teacher,
    joined: paymentData.joined || student?.joined || today,
    status: 'Enrolled',
    contact: paymentData.contact ?? student?.contact ?? demo?.contact ?? intakeRow?.contact ?? lead?.contact ?? '',
    whatsapp: paymentData.whatsapp ?? student?.whatsapp ?? demo?.whatsapp ?? intakeRow?.whatsapp ?? lead?.whatsapp ?? '',
    email: paymentData.email ?? student?.email ?? demo?.email ?? intakeRow?.email ?? lead?.email ?? '',
    age: paymentData.age || student?.age || demo?.age || intakeRow?.age || lead?.age || '',
    plan,
    days,
    time,
    fee,
    currency,
    fxRateToPKR,
    payment: paymentStatus,
    paymentAmount,
    paymentDate: paymentData.paymentDate || today,
    paymentProof: paymentData.paymentProof ?? student?.paymentProof ?? '',
    notes: paymentData.notes ?? student?.notes ?? demo?.notes ?? '',
    ...(demo?.id ? { sourceDemoId: demo.id } : {}),
    ...(lead?.id ? { sourceLeadId: lead.id } : {}),
  };

  const stuRes = upsertRecord(data, 'students', studentPayload);
  if (!stuRes.ok) return stuRes;

  const next = cloneData(stuRes.data);

  if (demo) {
    next.demos = next.demos.map((d) =>
      d.id !== demo.id
        ? d
        : {
            ...d,
            status: 'Successful',
            enrollment: 'Enrolled',
            payment: paymentStatus,
            fee,
            paymentAmount,
            currency: stuRes.record?.currency || currency,
            fxRateToPKR: stuRes.record?.fxRateToPKR || fxRateToPKR || '',
            plan: plan || d.plan || '',
            days: days || d.days || '',
            teacher: teacher || d.teacher || '',
          }
    );
  }

  if (lead) {
    next.leads = next.leads.map((l) =>
      l.id !== lead.id ? l : { ...l, status: 'Converted', teacher: teacher || l.teacher || '' }
    );
  }

  if (intakeRow) {
    next.intake = next.intake.map((row) => {
      if (row.id !== intakeRow.id && row.id !== stuRes.record.id) return row;
      const updated = {
        ...row,
        teacher: teacher || row.teacher || '',
        course: course || row.course || '',
        plan: plan || row.plan || '',
        days: days || row.days || '',
        fee,
        payment: paymentStatus,
        paymentAmount,
        currency: stuRes.record?.currency || currency,
        fxRateToPKR: stuRes.record?.fxRateToPKR || fxRateToPKR || '',
        paymentDate: paymentData.paymentDate || today,
        rosterStatus: 'Enrolled',
        enrollmentRequest: 'Enrolled',
      };
      return { ...updated, needsAttention: computeIntakeAttention(updated, next) };
    });
  }

  if (demo) {
    next.tasks = next.tasks.map((t) =>
      t.linkedTable === 'demos' && t.linkedId === demo.id && t.status !== 'Done'
        ? { ...t, status: 'Done', completedAt: today }
        : t
    );
  }

  syncEnrollmentAndDemoTasks(next, today);
  return { ok: true, data: next, student: stuRes.record };
}

export function updateFollowUpDetails(data, target = {}, patch = {}) {
  const { student, demo, intakeRow } = resolveLinkedEntities(data, target);
  const next = cloneData(data);
  const nextPlan = patch.plan !== undefined ? patch.plan : student?.plan ?? demo?.plan ?? intakeRow?.plan ?? '';
  const patchCurrency =
    normalizeCurrency(patch.currency || patch.paymentCurrency || student?.currency || demo?.currency || intakeRow?.currency) ||
    parseMoneyAmount(patch.fee ?? student?.fee ?? demo?.fee ?? intakeRow?.fee).currency ||
    DEFAULT_CURRENCY;
  const nextFeeRaw =
    patch.fee !== undefined
      ? patch.fee
      : patch.plan !== undefined && patchCurrency === 'PKR' && feeForPlan(patch.plan)
        ? feeForPlan(patch.plan)
        : student?.fee ?? demo?.fee ?? intakeRow?.fee ?? '';
  const nextFeeParsed = parseMoneyAmount(nextFeeRaw);
  const nextFee = nextFeeParsed.numeric != null && nextFeeParsed.currency ? nextFeeParsed.amount : nextFeeRaw;

  const applyCommon = (rec, isStu = false) => ({
    ...rec,
    ...(patch.followupDate !== undefined ? { followup: patch.followupDate } : {}),
    ...(patch.followup !== undefined ? { followup: patch.followup } : {}),
    ...(patch.plan !== undefined ? { plan: nextPlan } : {}),
    ...(patch.fee !== undefined || (patch.plan !== undefined && nextFee) ? { fee: nextFee } : {}),
    ...(patch.currency !== undefined || patch.paymentCurrency !== undefined ? { currency: patchCurrency } : {}),
    ...(patch.fxRateToPKR !== undefined || patch.exchangeRate !== undefined
      ? { fxRateToPKR: patch.fxRateToPKR ?? patch.exchangeRate ?? '' }
      : {}),
    ...(patch.teacher !== undefined ? { teacher: patch.teacher } : {}),
    ...(patch.course !== undefined ? { course: patch.course } : {}),
    ...(patch.contact !== undefined ? { contact: patch.contact } : {}),
    ...(patch.whatsapp !== undefined ? { whatsapp: patch.whatsapp } : {}),
    ...(patch.days !== undefined ? { days: patch.days } : {}),
    ...(patch.time !== undefined ? { time: patch.time } : {}),
    ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
    ...(isStu && patch.payment !== undefined ? { payment: patch.payment } : {}),
  });

  if (student) {
    next.students = next.students.map((s) => (s.id === student.id ? normalizePaymentFields(applyCommon(s, true)) : s));
  }
  if (demo) {
    next.demos = next.demos.map((d) => (d.id === demo.id ? normalizePaymentFields(applyCommon(d, false)) : d));
  }
  if (intakeRow) {
    next.intake = next.intake.map((row) => {
      if (row.id !== intakeRow.id) return row;
      const updated = normalizePaymentFields(applyCommon(row, false));
      return { ...updated, needsAttention: computeIntakeAttention(updated, next) };
    });
  }

  syncEnrollmentAndDemoTasks(next);
  return { ok: true, data: next };
}

export function markFollowUpNotJoining(data, target = {}, reason = '') {
  const { student, demo, intakeRow, lead } = resolveLinkedEntities(data, target);
  const next = cloneData(data);
  const today = todayISO();
  const reasonNote = String(reason || '').trim();
  const mergeNotes = (existing) =>
    reasonNote ? [existing, `Not joining: ${reasonNote}`].filter(Boolean).join(' · ') : existing || '';

  if (student) {
    next.students = next.students.map((s) =>
      s.id !== student.id
        ? s
        : { ...s, status: 'Withdrawn', notes: mergeNotes(s.notes) }
    );
    next.slots = next.slots.map((sl) =>
      (sl.studentId === student.id || normalize(sl.studentName) === normalize(student.name)) &&
      sl.status !== 'Closed'
        ? { ...sl, status: 'Paused' }
        : sl
    );
  }

  if (demo) {
    next.demos = next.demos.map((d) =>
      d.id !== demo.id
        ? d
        : {
            ...d,
            status: 'Not joining',
            enrollment: 'Not enrolled',
            notes: mergeNotes(d.notes),
          }
    );
  }

  if (lead) {
    next.leads = next.leads.map((l) =>
      l.id !== lead.id ? l : { ...l, status: 'Not Interested', notes: mergeNotes(l.notes) }
    );
  }

  if (intakeRow) {
    next.intake = next.intake.map((row) => {
      if (row.id !== intakeRow.id) return row;
      const updated = {
        ...row,
        rosterStatus: 'Lead',
        enrollmentRequest: 'Refused',
        notes: mergeNotes(row.notes),
      };
      return { ...updated, needsAttention: computeIntakeAttention(updated, next) };
    });
  }

  next.tasks = next.tasks.map((t) => {
    if (t.status === 'Done') return t;
    const matched =
      (demo?.id && t.linkedTable === 'demos' && t.linkedId === demo.id) ||
      (student?.id && t.linkedTable === 'students' && t.linkedId === student.id);
    return matched ? { ...t, status: 'Done', completedAt: today } : t;
  });

  syncEnrollmentAndDemoTasks(next, today);
  return { ok: true, data: next };
}

export function getStudentCoverupLedger(student, data) {
  if (!student) {
    return {
      missedItems: [],
      coverupSessions: [],
      coverupByMissedDate: {},
      missedByCoverupId: {},
      needsCoverupCount: 0,
      scheduledCoverupCount: 0,
      completedCoverupCount: 0,
    };
  }

  const sNorm = normalize(student.name);
  const allSessions = (data?.sessions || []).filter(
    (s) =>
      !s.cancelled &&
      s.type !== 'Demo' &&
      (isSameStudentEntity(student.id, student.name, s.student, sessionStudentName(s)) ||
        (sNorm && normalize(sessionStudentName(s)) === sNorm))
  );

  // Any Not Conducted regular class (past/today) can be rescheduled as a
  // coverup — not only student Absent/Excused (AGENTS.md §3.3, 2026-12-14).
  const missedSessions = allSessions
    .filter((s) => isCoverupEligible(s))
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (a.time || '').localeCompare(b.time || ''));

  const coverupSessions = allSessions
    .filter((s) => s.type === 'Coverup')
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (a.time || '').localeCompare(b.time || ''));

  const coverupByMissedDate = {};
  const missedByCoverupId = {};
  const missedItems = [];

  // One coverup may only cover one missed class. Without this a student with
  // two missed classes on the same date would look fully covered by one.
  const usedCoverupIds = new Set();
  for (const m of missedSessions) {
    const matches = (c) =>
      (c.makeupForSessionId && c.makeupForSessionId === m.id) ||
      (!c.makeupForSessionId && c.makeupForDate && c.makeupForDate === m.date);
    const activeCoverup = coverupSessions.find(
      (c) => !usedCoverupIds.has(c.id) && !isAbsenceMark(c.studentMark) && matches(c)
    );
    if (activeCoverup) usedCoverupIds.add(activeCoverup.id);
    const anyCoverup =
      activeCoverup ||
      coverupSessions.find((c) => !usedCoverupIds.has(c.id) && matches(c)) ||
      null;
    if (anyCoverup) usedCoverupIds.add(anyCoverup.id);

    const status = activeCoverup
      ? isSessionConducted(activeCoverup)
        ? 'Covered'
        : 'Coverup Scheduled'
      : 'Needs Coverup';

    if (activeCoverup && m.date) {
      coverupByMissedDate[m.date] = activeCoverup;
      missedByCoverupId[activeCoverup.id] = m;
    } else if (anyCoverup && !missedByCoverupId[anyCoverup.id]) {
      missedByCoverupId[anyCoverup.id] = m;
    }

    missedItems.push({
      session: m,
      coverup: activeCoverup || anyCoverup,
      status,
    });
  }

  for (const c of coverupSessions) {
    if (!missedByCoverupId[c.id] && c.makeupForDate) {
      const m = missedSessions.find((x) => x.date === c.makeupForDate) || null;
      if (m) missedByCoverupId[c.id] = m;
    }
  }

  const needsCoverupCount = missedItems.filter((x) => x.status === 'Needs Coverup').length;
  const scheduledCoverupCount = coverupSessions.filter(
    (c) => !isSessionConducted(c) && !isAbsenceMark(c.studentMark)
  ).length;
  const completedCoverupCount = coverupSessions.filter((c) => isSessionConducted(c)).length;

  return {
    missedItems,
    coverupSessions,
    coverupByMissedDate,
    missedByCoverupId,
    needsCoverupCount,
    scheduledCoverupCount,
    completedCoverupCount,
  };
}

export function getAllCoverupOverview(data) {
  const needsCoverup = [];
  const scheduledCoverups = [];
  const completedCoverups = [];
  const seenCoverupIds = new Set();

  for (const student of (data?.students || []).filter((s) => s.status !== 'Follow-up' && s.status !== 'Withdrawn')) {
    const ledger = getStudentCoverupLedger(student, data);
    for (const item of ledger.missedItems) {
      if (item.status === 'Needs Coverup') {
        needsCoverup.push({ student, missedSession: item.session });
      }
    }
    for (const c of ledger.coverupSessions) {
      seenCoverupIds.add(c.id);
      const missedSession = ledger.missedByCoverupId[c.id] || null;
      if (isSessionConducted(c)) {
        completedCoverups.push({ student, coverupSession: c, missedSession });
      } else if (!isAbsenceMark(c.studentMark)) {
        scheduledCoverups.push({ student, coverupSession: c, missedSession });
      }
    }
  }

  // Coverups whose student was removed or is no longer in the roster must not
  // disappear from the Attendance "Coverups" view.
  for (const c of (data?.sessions || []).filter((s) => s.type === 'Coverup')) {
    if (seenCoverupIds.has(c.id)) continue;
    const student =
      findStudentFor(data?.students || [], c.student || sessionStudentName(c)) || {
        id: c.student || '',
        name: sessionStudentName(c),
        status: 'Enrolled',
        teacher: c.teacher || '',
      };
    const missedSession =
      (data?.sessions || []).find(
        (m) =>
          m.type !== 'Coverup' &&
          ((c.makeupForSessionId && m.id === c.makeupForSessionId) ||
            (c.makeupForDate && m.date === c.makeupForDate))
      ) || null;
    if (isSessionConducted(c)) {
      completedCoverups.push({ student, coverupSession: c, missedSession });
    } else if (!c.cancelled && !isAbsenceMark(c.studentMark)) {
      scheduledCoverups.push({ student, coverupSession: c, missedSession });
    }
  }

  needsCoverup.sort((a, b) => (b.missedSession.date || '').localeCompare(a.missedSession.date || ''));
  scheduledCoverups.sort((a, b) => (a.coverupSession.date || '').localeCompare(b.coverupSession.date || ''));
  completedCoverups.sort((a, b) => (b.coverupSession.date || '').localeCompare(a.coverupSession.date || ''));

  return {
    needsCoverup,
    scheduledCoverups,
    completedCoverups,
    counts: {
      needsCoverup: needsCoverup.length,
      scheduled: scheduledCoverups.length,
      completed: completedCoverups.length,
      total: needsCoverup.length + scheduledCoverups.length + completedCoverups.length,
    },
  };
}

// Reschedule board (single source of truth for the Reschedule page and the SYB
// Agent): every regular class that was NOT conducted (isCoverupEligible) with
// its linked coverup classes, plus coverup classes whose missed class cannot
// be found any more. Nothing is ever dropped from the track record: scheduled,
// completed, missed and cancelled coverups all stay linked to their missed
// class so the history tab shows the full story.
export function getRescheduleBoard(data) {
  const refDate = todayISO();
  const sessions = (data?.sessions || []).filter((s) => !s.template);
  const coverups = sessions.filter((s) => s.type === 'Coverup');
  const missedSessions = sessions
    .filter((s) => s.type !== 'Coverup' && isCoverupEligible(s, refDate))
    .sort(
      (a, b) =>
        (b.date || '').localeCompare(a.date || '') || (a.time || '').localeCompare(b.time || '')
    );

  const studentFor = (sess) =>
    findStudentFor(data?.students || [], sess?.student || sessionStudentName(sess)) || {
      id: sess?.student || '',
      name: sessionStudentName(sess),
      status: 'Enrolled',
      teacher: sess?.teacher || '',
    };

  const linksMissed = (coverup, missed) =>
    Boolean(
      missed &&
        isSameStudentEntity(
          missed.student,
          sessionStudentName(missed),
          coverup.student,
          sessionStudentName(coverup)
        ) &&
        ((coverup.makeupForSessionId && coverup.makeupForSessionId === missed.id) ||
          (coverup.makeupForDate && coverup.makeupForDate === missed.date))
    );

  const linkedCoverupsFor = (missed) =>
    coverups
      .filter((c) => linksMissed(c, missed))
      .sort(
        (a, b) =>
          (b.date || '').localeCompare(a.date || '') || (b.time || '').localeCompare(a.time || '')
      );

  const records = missedSessions.map((missed) => {
    const linked = linkedCoverupsFor(missed);
    const active = linked.find((c) => !c.cancelled && !isAbsenceMark(c.studentMark)) || null;
    const conducted = linked.find((c) => isSessionConducted(c)) || null;
    const latest = active || linked[0] || null;
    return {
      id: `RS-${missed.id}`,
      student: studentFor(missed),
      missedSession: missed,
      reason: coverupReasonFor(missed),
      status: conducted ? 'Completed' : active ? 'Scheduled' : 'Needs Coverup',
      coverup: active,
      latestCoverup: latest,
      linkedCoverups: linked,
    };
  });

  const linkedIds = new Set();
  for (const r of records) for (const c of r.linkedCoverups) linkedIds.add(c.id);

  // Coverups whose missed class was removed still appear (never hidden).
  for (const c of coverups.filter((x) => !linkedIds.has(x.id))) {
    const active = !c.cancelled && !isAbsenceMark(c.studentMark);
    records.push({
      id: `RS-C-${c.id}`,
      student: studentFor(c),
      missedSession: null,
      reason: 'Missed class not found',
      status: isSessionConducted(c) ? 'Completed' : active ? 'Scheduled' : 'Needs Coverup',
      coverup: active ? c : null,
      latestCoverup: c,
      linkedCoverups: [c],
    });
  }

  const history = coverups
    .map((c) => {
      const missed = missedSessions.find((m) => linksMissed(c, m)) || null;
      return {
        id: c.id,
        session: c,
        student: studentFor(c),
        missedSession: missed,
        makeupForDate: c.makeupForDate || missed?.date || '',
        status: c.cancelled
          ? 'Cancelled'
          : isSessionConducted(c)
            ? 'Completed'
            : isAbsenceMark(c.studentMark)
              ? 'Coverup Missed'
              : c.date && c.date < refDate
                ? 'Awaiting Attendance'
                : 'Scheduled',
      };
    })
    .sort(
      (a, b) =>
        (b.session.date || '').localeCompare(a.session.date || '') ||
        (b.session.time || '').localeCompare(a.session.time || '')
    );

  const needs = records.filter((r) => r.missedSession && r.status === 'Needs Coverup');
  const scheduled = records.filter((r) => r.status === 'Scheduled');
  const completed = records.filter((r) => r.status === 'Completed');
  const studentKeys = new Set(needs.map((r) => r.student.id || normalize(r.student.name)));

  return {
    records,
    needs,
    scheduled,
    completed,
    history,
    counts: {
      needs: needs.length,
      scheduled: scheduled.length,
      completed: completed.length,
      cancelled: history.filter((h) => h.status === 'Cancelled').length,
      missedCoverups: history.filter((h) => h.status === 'Coverup Missed').length,
      awaitingAttendance: history.filter((h) => h.status === 'Awaiting Attendance').length,
      students: studentKeys.size,
      totalMissed: missedSessions.length,
      totalCoverups: coverups.length,
    },
  };
}

export function getStudentAttendanceCalendar(student, data, yearInput, monthIndexInput) {
  const today = todayISO();
  const [defY, defM] = today.split('-').map(Number);
  const year = Number.isFinite(Number(yearInput)) ? Number(yearInput) : defY;
  const monthIndex = Number.isFinite(Number(monthIndexInput)) ? Number(monthIndexInput) : defM - 1;
  const monthPrefix = `${year}-${pad2(monthIndex + 1)}`;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const firstDay = new Date(year, monthIndex, 1, 12, 0, 0);
  const leadingBlanks = (firstDay.getDay() + 6) % 7;
  const monthLabel = firstDay.toLocaleDateString('en', { month: 'long', year: 'numeric' });

  const sNorm = normalize(student?.name);
  const rawSlots = (data?.slots || []).filter(
    (sl) =>
      sl.status !== 'Closed' &&
      (isSameStudentEntity(student?.id, student?.name, sl.studentId, sl.studentName) ||
        (sNorm && normalize(sl.studentName) === sNorm))
  );

  const weeklySlots =
    rawSlots.length > 0
      ? rawSlots
      : student && student.status === 'Enrolled'
        ? parseWeekdays(student.days).map((wd, idx) => ({
            id: `virtual-${student.id}-${idx}`,
            studentId: student.id,
            studentName: student.name,
            teacher: student.teacher || '',
            weekday: wd,
            time: student.time || '',
            duration: 30,
            status: 'Active',
            from: student.joined || '',
            until: '',
          }))
        : [];

  const scheduledWeekdays = [...new Set(weeklySlots.map((sl) => sl.weekday).filter(Boolean))].sort(
    (a, b) => WEEKDAYS.indexOf(a) - WEEKDAYS.indexOf(b)
  );

  const coverupLedger = getStudentCoverupLedger(student, data);

  const studentSessionsInMonth = (data?.sessions || []).filter(
    (s) =>
      !s.cancelled &&
      s.type !== 'Demo' &&
      String(s.date || '').startsWith(monthPrefix) &&
      (isSameStudentEntity(student?.id, student?.name, s.student, sessionStudentName(s)) ||
        (sNorm && normalize(sessionStudentName(s)) === sNorm))
  );

  const days = [];
  const summary = {
    present: 0,
    absent: 0,
    excused: 0,
    coverups: 0,
    coverupsDone: 0,
    pending: 0,
    coveredMissed: 0,
    needsCoverup: 0,
  };

  for (let dayNum = 1; dayNum <= daysInMonth; dayNum++) {
    const dateStr = `${monthPrefix}-${pad2(dayNum)}`;
    const weekday = weekdayOfDate(dateStr);
    const persisted = studentSessionsInMonth
      .filter((s) => s.date === dateStr)
      .sort((a, b) => (a.time || '').localeCompare(b.time || ''));

    const matchingSlots =
      student?.status === 'Follow-up'
        ? []
        : weeklySlots.filter((sl) => {
            if (sl.weekday !== weekday) return false;
            const joined = student?.joined || '';
            const effFrom =
              sl.from && joined ? (sl.from > joined ? sl.from : joined) : sl.from || joined || '';
            const effUntil = sl.until || '';
            if (effFrom && effFrom > dateStr) return false;
            if (effUntil && effUntil < dateStr) return false;
            if (dateStr > today && (sl.status !== 'Active' || ['Paused', 'Withdrawn'].includes(student?.status))) {
              return false;
            }
            if (sl.status === 'Paused' && dateStr >= today) return false;
            return true;
          });

    const templates = matchingSlots
        .filter((slot) => !findPersistedSessionForSlotOnDate(data, slot, dateStr))
        .map((slot) => ({
            id: `template-${slot.id}-${dateStr}`,
            slotId: slot.id,
            student: student?.id || '',
            name: student?.name || '',
            type: 'Class',
            date: dateStr,
            time: slot.time || student?.time || '',
            end: slot.end || '',
            duration: Number(slot.duration) || 30,
            teacher: slot.teacher || student?.teacher || '',
            studentMark: '',
            teacherMark: '',
            conducted: false,
            reviewed: false,
            status: 'Scheduled',
            notes: '',
            template: true,
          }));

    const sessions = [...persisted, ...templates].sort((a, b) =>
      (a.time || '').localeCompare(b.time || '')
    );

    const isActive = sessions.length > 0;
    const regularSessions = sessions.filter((s) => s.type !== 'Coverup');
    const coverupSessions = sessions.filter((s) => s.type === 'Coverup');
    const hasCoverup = coverupSessions.length > 0;
    const coveredBy = coverupLedger.coverupByMissedDate[dateStr] || null;

    let state = 'disabled';
    if (isActive) {
      if (regularSessions.length > 0) {
        const primary = regularSessions[0];
        if (primary.studentMark === 'Present') {
          state = 'present';
          summary.present++;
          // Present but Not Conducted (e.g. teacher absent/excused or marked
          // not conducted) still needs a coverup reschedule.
          if (!isSessionConducted(primary)) {
            if (coveredBy) summary.coveredMissed++;
            else summary.needsCoverup++;
          }
        } else if (primary.studentMark === 'Absent') {
          state = 'absent';
          summary.absent++;
          if (coveredBy) summary.coveredMissed++;
          else summary.needsCoverup++;
        } else if (primary.studentMark === 'Excused') {
          state = 'excused';
          summary.excused++;
          if (coveredBy) summary.coveredMissed++;
          else summary.needsCoverup++;
        } else if (dateStr < today) {
          state = 'unmarked';
          summary.pending++;
          // Past unmarked class never happened as far as records show — it
          // can be rescheduled as a coverup (does not inflate present/absent).
          if (coveredBy) summary.coveredMissed++;
          else summary.needsCoverup++;
        } else {
          state = 'scheduled';
          summary.pending++;
        }
      }

      if (hasCoverup) {
        summary.coverups += coverupSessions.length;
        const doneCount = coverupSessions.filter((c) => isSessionConducted(c)).length;
        summary.coverupsDone += doneCount;
        if (regularSessions.length === 0) {
          if (doneCount > 0) {
            state = 'coverup-done';
          } else if (coverupSessions.every((c) => isAbsenceMark(c.studentMark))) {
            state = 'coverup-missed';
          } else {
            state = 'coverup-scheduled';
            // A coverup booked for a future day is not pending work yet.
            if (dateStr <= today) summary.pending++;
          }
        }
      }
    }

    days.push({
      dayNum,
      date: dateStr,
      weekday,
      isToday: dateStr === today,
      isPast: dateStr < today,
      isActive,
      state,
      hasCoverup,
      coveredBy,
      sessions,
    });
  }

  return {
    year,
    monthIndex,
    monthLabel,
    leadingBlanks,
    days,
    scheduledWeekdays,
    summary,
    coverupLedger,
  };
}

export function scheduleCoverupClass(data, payload = {}) {
  const stu = findStudentFor(data?.students || [], payload.studentId || payload.studentName || payload.name);
  const studentId = stu?.id || payload.studentId || '';
  const studentName = stu?.name || payload.studentName || payload.name || '';
  if (!studentName) return { ok: false, error: 'Select a student for the coverup class.' };
  if (!payload.teacher) return { ok: false, error: 'Select a teacher for the coverup class.' };
  if (!payload.date || !payload.time) {
    return { ok: false, error: 'Select both date and start time (PKT) for the coverup class.' };
  }

  return upsertRecord(data, 'sessions', {
    student: studentId,
    name: studentName,
    type: 'Coverup',
    date: payload.date,
    time: payload.time,
    end: payload.end || '',
    duration: Number(payload.duration) || 30,
    teacher: payload.teacher,
    makeupForDate: payload.makeupForDate || '',
    makeupForSessionId: payload.makeupForSessionId || '',
    status: 'Pending',
    studentMark: '',
    teacherMark: '',
    conducted: false,
    reviewed: false,
    notes:
      String(payload.notes || '').trim() ||
      (payload.makeupForDate ? `Coverup for missed class on ${payload.makeupForDate}` : 'Coverup class'),
  });
}

// Edit an existing coverup class (date, time, teacher, notes). The link to the
// missed class (makeupForDate / makeupForSessionId) is preserved, and every
// booking rule (teacher 1-hour window, no duplicates) is enforced again.
export function updateCoverupClass(data, coverupId, payload = {}) {
  const existing = (data?.sessions || []).find((s) => s.id === coverupId && s.type === 'Coverup');
  if (!existing) return { ok: false, error: 'That coverup class could not be found.' };
  if (existing.cancelled) return { ok: false, error: 'This coverup class was cancelled. Schedule a new one instead.' };
  if (isSessionConducted(existing)) {
    return { ok: false, error: 'This coverup class was already conducted, so it cannot be rescheduled.' };
  }
  if (!payload.teacher) return { ok: false, error: 'Select a teacher for the coverup class.' };
  if (!payload.date || !payload.time) {
    return { ok: false, error: 'Select both date and start time (PKT) for the coverup class.' };
  }

  return upsertRecord(data, 'sessions', {
    ...existing,
    _existing: existing.id,
    date: payload.date,
    time: payload.time,
    end: payload.end || '',
    duration: Number(payload.duration) || existing.duration || 30,
    teacher: payload.teacher,
    notes: String(payload.notes ?? existing.notes ?? '').trim(),
    rescheduledAt: todayISO(),
  });
}

// Cancel a scheduled coverup class. The missed class automatically reopens as
// "Needs Coverup" (the ledger only counts active coverups) and the cancelled
// coverup stays in the track record with the reason.
export function cancelCoverupClass(data, coverupId, reason = '') {
  const existing = (data?.sessions || []).find((s) => s.id === coverupId && s.type === 'Coverup');
  if (!existing) return { ok: false, error: 'That coverup class could not be found.' };
  if (existing.cancelled) return { ok: false, error: 'This coverup class is already cancelled.' };
  if (isSessionConducted(existing)) {
    return { ok: false, error: 'This coverup class was already conducted, so it cannot be cancelled.' };
  }

  const note = String(reason || '').trim();
  return upsertRecord(data, 'sessions', {
    ...existing,
    _existing: existing.id,
    cancelled: true,
    status: 'Cancelled',
    cancelReason: note,
    cancelledAt: todayISO(),
    notes: [existing.notes, note ? `Cancelled: ${note}` : 'Coverup cancelled'].filter(Boolean).join(' · '),
  });
}

function findBuiltInCourseBySlugOrTitle(slugOrTitle) {
  const s = String(slugOrTitle || '').trim();
  const sNorm = normalize(s);
  if (!sNorm) return null;
  for (const cat of SYB_COURSE_CATEGORIES) {
    for (const c of cat.courses) {
      if (c.slug === s || normalize(c.slug) === sNorm || normalize(c.title) === sNorm) {
        return { category: cat, course: c };
      }
    }
  }
  return null;
}

export function upsertCourse(data, courseInput = {}) {
  const title = String(courseInput.title || '').trim();
  if (!title) {
    return { ok: false, data, error: 'Course title is required.' };
  }

  const rawSlug = String(courseInput._existingSlug || courseInput.slug || '').trim();
  const builtInMatch =
    findBuiltInCourseBySlugOrTitle(rawSlug) || findBuiltInCourseBySlugOrTitle(title);
  const slug = builtInMatch?.course.slug || rawSlug || slugifyCourse(title);
  const isCustom = !builtInMatch;

  const program =
    String(courseInput.program || '').trim() ||
    builtInMatch?.category?.name ||
    'Academy Programs';
  const programBadge =
    String(courseInput.programBadge || '').trim() ||
    builtInMatch?.category?.badge ||
    '';

  const rawHighlights = courseInput.highlights;
  const highlights = Array.isArray(rawHighlights)
    ? rawHighlights.map((h) => String(h || '').trim()).filter(Boolean)
    : String(rawHighlights || '')
        .split(/\r?\n/)
        .map((h) => h.replace(/^\s*[-•*]\s*/, '').trim())
        .filter(Boolean);

  const next = cloneData(data);
  const existingIdx = next.courses.findIndex((c) => c.slug === slug);
  const prev = existingIdx >= 0 ? next.courses[existingIdx] : null;

  const record = {
    ...(prev || {}),
    slug,
    title,
    program,
    programBadge,
    tagline: String(courseInput.tagline ?? prev?.tagline ?? builtInMatch?.course?.tagline ?? '').trim(),
    short: String(courseInput.short ?? courseInput.details ?? prev?.short ?? builtInMatch?.course?.short ?? '').trim(),
    level: String(courseInput.level ?? prev?.level ?? builtInMatch?.course?.level ?? 'All Ages').trim(),
    audience: String(courseInput.audience ?? prev?.audience ?? builtInMatch?.course?.audience ?? 'All Ages').trim(),
    recommendedPlan: String(
      courseInput.recommendedPlan ?? prev?.recommendedPlan ?? builtInMatch?.course?.recommendedPlan ?? '3 days a week'
    ).trim(),
    highlights:
      rawHighlights !== undefined
        ? highlights
        : prev?.highlights || builtInMatch?.course?.highlights || [],
    archived: false,
    isCustom,
    updatedAt: todayISO(),
  };

  if (existingIdx >= 0) next.courses[existingIdx] = record;
  else next.courses.push(record);

  return { ok: true, data: next, course: record };
}

export function deleteCourse(data, slugOrTitle) {
  const key = String(slugOrTitle || '').trim();
  const keyNorm = normalize(key);
  if (!keyNorm) return { ok: false, data, error: 'Specify a course to remove.' };

  const next = cloneData(data);
  const builtInMatch = findBuiltInCourseBySlugOrTitle(key);
  const customIdx = next.courses.findIndex(
    (c) =>
      !c.archived &&
      (c.slug === key || normalize(c.slug) === keyNorm || normalize(c.title) === keyNorm)
  );

  if (!builtInMatch && customIdx < 0) {
    return { ok: false, data, error: `Could not find course "${key}".` };
  }

  if (builtInMatch) {
    const slug = builtInMatch.course.slug;
    const existingIdx = next.courses.findIndex((c) => c.slug === slug);
    const removedTitle =
      (existingIdx >= 0 && next.courses[existingIdx].title) || builtInMatch.course.title;
    if (existingIdx >= 0) {
      if (next.courses[existingIdx].archived) {
        return { ok: false, data, error: `"${removedTitle}" is already removed.` };
      }
      next.courses[existingIdx] = { ...next.courses[existingIdx], archived: true, updatedAt: todayISO() };
    } else {
      next.courses.push({ slug, title: builtInMatch.course.title, archived: true, isCustom: false, updatedAt: todayISO() });
    }
    return { ok: true, data: next, removedTitle };
  }

  const removedTitle = next.courses[customIdx]?.title || key;
  next.courses.splice(customIdx, 1);
  return { ok: true, data: next, removedTitle };
}

export function restoreDefaultCourses(data, { clearCustom = false } = {}) {
  const next = cloneData(data);
  next.courses = clearCustom ? [] : next.courses.filter((c) => c.isCustom && !c.archived);
  return { ok: true, data: next };
}

export function findAvailableTeachers(
  data,
  {
    date = '',
    weekday = '',
    weekdays = [],
    time = '',
    end = '',
    duration = 30,
    bookingKind = 'demo',
    course = '',
    excludeStudentId = '',
    excludeStudentName = '',
    dayTimes = null,
  } = {}
) {
  const activeTeachers = (data?.teachers || []).filter((t) => !t.status || ['Active', 'Left'].includes(t.status));
  const dayList = weekdays.length ? weekdays : weekday ? [weekday] : [];
  const courseWords = String(course || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4 && !['course', 'quran', 'islamic', 'studies'].includes(w));
  const courseNorm = normalize(course);

  // Per-day class times: { Monday: '15:00', Tuesday: '18:00', ... } lets a
  // student run at different times on different days (e.g. Monday 3 PM,
  // Tuesday 6 PM) instead of one shared time for every weekday.
  const dayTimeEntries = dayTimes && typeof dayTimes === 'object' && !Array.isArray(dayTimes) ? Object.entries(dayTimes).filter(([, v]) => v) : [];

  return activeTeachers
    .map((t) => {
      let avail = { available: true, label: 'Available' };
      if (dayTimeEntries.length) {
        const perDay = dayTimeEntries.map(([wd, tm]) =>
          checkTeacherWeeklyAvailability(data, t.name, [wd], tm, duration, {
            excludeStudentId,
            excludeStudentName,
          })
        );
        const firstBad = perDay.find((p) => !p.available);
        avail = firstBad
          ? { ...firstBad, available: false }
          : {
              available: true,
              label: `Available (${dayTimeEntries.map(([wd, tm]) => `${wd.slice(0, 3)} ${pktClock(tm) || tm}`).join(' · ')})`,
              outsideHours: [],
              hoursViolation: null,
            };
      } else if (date && time) {
        avail = checkTeacherAvailability(data, t.name, date, time, end, '', {
          bookingKind,
          duration,
          excludeStudentId,
          excludeStudentName,
        });
      } else if (dayList.length && time) {
        avail = checkTeacherWeeklyAvailability(data, t.name, dayList, time, duration, {
          excludeStudentId,
          excludeStudentName,
        });
      }

      const subjNorm = normalize(t.subjects);
      const subjLower = String(t.subjects || '').toLowerCase();
      const subjectMatch = Boolean(
        courseNorm &&
          subjNorm &&
          (subjNorm.includes(courseNorm) ||
            courseNorm.includes(subjNorm) ||
            courseWords.some((w) => subjLower.includes(w)))
      );

      const tNorm = normalize(t.name);
      const studentCount = (data?.students || []).filter(
        (s) => s.status === 'Enrolled' && normalize(s.teacher) === tNorm
      ).length;
      const weeklySlotCount = (data?.slots || []).filter(
        (sl) => ['Active', 'Review'].includes(sl.status) && normalize(sl.teacher) === tNorm
      ).length;

      return {
        id: t.id,
        name: t.name,
        subjects: t.subjects || '',
        languages: t.languages || '',
        preferences: t.preferences || '',
        weeklyHours: getTeacherWeeklyHours(t),
        weeklyHoursLabel: formatWeeklyHours(t),
        availability: t.availability || '',
        available: Boolean(avail?.available),
        label: avail?.label || (avail?.available ? 'Available' : 'Busy'),
        outsideHours: Boolean(avail?.outsideHours?.length),
        subjectMatch,
        studentCount,
        weeklySlotCount,
      };
    })
    .sort((a, b) => {
      if (a.available !== b.available) return a.available ? -1 : 1;
      if (a.subjectMatch !== b.subjectMatch) return a.subjectMatch ? -1 : 1;
      if (a.weeklySlotCount !== b.weeklySlotCount) return a.weeklySlotCount - b.weeklySlotCount;
      return a.name.localeCompare(b.name);
    });
}

export function bulkUpdateRecords(data, table, ids = [], patch = {}) {
  if (!ENTITY_KEYS.includes(table) || table === 'users') {
    return { ok: false, data, updatedCount: 0, skipped: [], summary: 'That section cannot be bulk-updated.' };
  }
  const cleanIds = Array.isArray(ids) ? ids.filter(Boolean) : [];
  if (!cleanIds.length) {
    return { ok: false, data, updatedCount: 0, skipped: [], summary: 'No records selected.' };
  }
  if (!patch || !Object.keys(patch).length) {
    return { ok: false, data, updatedCount: 0, skipped: [], summary: 'No fields provided to update.' };
  }

  let working = data;
  let updatedCount = 0;
  const skipped = [];

  for (const id of cleanIds) {
    const row = (working[table] || []).find((r) => r.id === id);
    if (!row) {
      skipped.push(`Record ${id} was not found.`);
      continue;
    }
    const res = upsertRecord(working, table, { ...row, ...patch, _existing: row.id });
    if (!res.ok) {
      const label = row.name || row.title || row.studentName || row.person || id;
      skipped.push(`${label}: ${res.error}`);
      continue;
    }
    working = res.data;
    updatedCount += 1;
  }

  if (!updatedCount) {
    return {
      ok: false,
      data,
      updatedCount: 0,
      skipped,
      summary: skipped[0] || 'No records could be updated.',
    };
  }

  const summary = `Updated ${updatedCount} record${updatedCount === 1 ? '' : 's'}${
    skipped.length ? ` (${skipped.length} skipped: ${skipped.join('; ')})` : ''
  }.`;

  return { ok: true, data: working, updatedCount, skipped, summary };
}

const ISSUE_SEVERITY_RANK = { urgent: 0, warning: 1, info: 2 };

/**
 * Returns structured page-specific pending items / issues for the top contextual
 * alert banner on every page, with direct Fix actions jumping to the exact
 * record, modal, date, or tab.
 */
export function getPagePendingIssues(data = {}, page = 'Dashboard', refDate = todayISO()) {
  const issues = [];
  const push = (item) => {
    if (item && item.id && item.title && item.action) {
      issues.push({
        severity: 'warning',
        badge: 'Pending',
        detail: '',
        fixLabel: 'Fix',
        ...item,
      });
    }
  };

  const today = refDate || todayISO();
  const overdue = getOverdueSessions(data, today);
  const pendingAttendance = getPendingAttendance(data, today);
  const conflicts = getScheduleConflicts(data);
  const followUps = getFollowUpPipeline(data, today);
  const coverups = getAllCoverupOverview(data);

  const enrolledStudents = (data.students || []).filter((s) => s.status === 'Enrolled');
  const activeTeachers = (data.teachers || []).filter((t) => !t.status || ['Active', 'Left'].includes(t.status));
  const activeDemos = (data.demos || []).filter((d) => d.status !== 'Cancelled');
  const pastScheduledDemos = activeDemos.filter(
    (d) => d.date && d.date < today && (!d.status || d.status === 'Scheduled')
  );
  const unassignedDemos = activeDemos.filter(
    (d) => (!d.status || d.status === 'Scheduled') && !d.teacher
  );
  const enrollmentMismatchDemos = activeDemos.filter((d) => {
    if (d.enrollment !== 'Enrolled') return false;
    const stu = findStudentForDemo(data.students || [], d);
    return !(stu && stu.status === 'Enrolled');
  });
  const openTasks = (data.tasks || []).filter((t) => t.status !== 'Done');
  const overdueTasks = openTasks.filter((t) => t.dueDate && t.dueDate < today);
  const reviewSlots = (data.slots || []).filter((sl) => sl.status === 'Review');

  const incompleteStudents = enrolledStudents
    .map((stu) => ({ stu, check: getStudentMissingEnrollmentFields(stu, data) }))
    .filter(({ check }) => !check.isComplete);

  const outsideHoursConflicts = conflicts.filter((c) => c.type === 'outside-hours');
  const teachersMissingHours = activeTeachers.filter((t) => !getTeacherWeeklyHours(t));
  const quotaPaused = getQuotaPausedStudents(data, today);

  const studentsNeedingScheduleOrPay = incompleteStudents.filter(
    ({ stu, check }) =>
      check.missingFields.some((f) => f !== 'Personal email') || check.paymentPending || check.partialPayment
  );
  const unpaidInStudents = followUps.items.filter((f) => f.category === 'unpaid-roster');

  // Students whose saved fee differs from the standard fee for their plan.
  // Discounted students are surfaced in the Students page banner and the UI
  // badges so the admin can review the agreed discount.
  const feePlanGaps = (data.students || [])
    .filter((s) => s.status !== 'Withdrawn')
    .map((s) => ({ student: s, check: getFeePlanCheck(s) }))
    .filter(({ check }) => check && (['discount', 'heavy-discount', 'above'].includes(check.status) || check.daysMismatch > 0))
    .sort((a, b) => (b.check.gap || 0) - (a.check.gap || 0));

  // A "4 days a week" plan with only 2 class days picked: the missing days are
  // named in Issues and on the page banner instead of being saved silently.
  const planDaysMismatches = getPlanDaysMismatches(data);
  const planDaysStudents = planDaysMismatches.filter((m) => m.table === 'students');
  const planDaysDemos = planDaysMismatches.filter((m) => m.table === 'demos');
  const planDaysDetail = (m) =>
    `${m.name}: ${m.plan} but ${m.scheduledDays} class day${m.scheduledDays === 1 ? '' : 's'} selected${m.days ? ` (${m.days})` : ''} - ${m.missingDays} day${m.missingDays === 1 ? '' : 's'} missing.`;

  const timeLabel = (t) => (t ? `${pktClock(t) || t} PKT` : '');

  switch (page) {
    case 'Dashboard': {
      if (overdue.length > 0) {
        const first = overdue[0];
        push({
          id: 'dash-overdue-att',
          severity: 'urgent',
          badge: 'Overdue',
          title: `${overdue.length} past class${overdue.length === 1 ? '' : 'es'} still need attendance`,
          detail: `Oldest unmarked: ${sessionStudentName(first)} on ${prettyDate(first.date)}${first.teacher ? ` with ${first.teacher}` : ''}.`,
          fixLabel: 'Mark Attendance',
          action: { type: 'attendance_view', view: 'Overdue', date: first.date },
        });
      }
      if (conflicts.length > 0) {
        const c0 = conflicts[0];
        push({
          id: 'dash-conflicts',
          severity: 'urgent',
          badge: 'Conflict',
          title: `${conflicts.length} teacher schedule conflict${conflicts.length === 1 ? '' : 's'} detected`,
          detail: `${c0.teacher}: ${c0.itemA.name} & ${c0.itemB.name} (${c0.date ? prettyDate(c0.date) : c0.weekday} at ${timeLabel(c0.time)}).`,
          fixLabel: 'Resolve Conflicts',
          action: { type: 'go', page: 'Issues' },
        });
      }
      if (outsideHoursConflicts.length > 0) {
        const h0 = outsideHoursConflicts[0];
        push({
          id: 'dash-outside-hours',
          severity: 'warning',
          badge: 'Outside Hours',
          title: `${outsideHoursConflicts.length} class${outsideHoursConflicts.length === 1 ? '' : 'es'} outside teacher working hours`,
          detail: `${h0.hoursViolation || `${h0.teacher} · ${h0.weekday}s at ${timeLabel(h0.time)}`}`,
          fixLabel: 'Review in Issues',
          action: { type: 'go', page: 'Issues', options: { type: 'outside-hours' } },
        });
      }
      if (teachersMissingHours.length > 0) {
        push({
          id: 'dash-teacher-hours',
          severity: 'warning',
          badge: 'Teacher Hours',
          title: `${teachersMissingHours.length} teacher${teachersMissingHours.length === 1 ? '' : 's'} without saved weekly hours`,
          detail: `${teachersMissingHours
            .slice(0, 4)
            .map((t) => t.name)
            .join(', ')} — add per-day hours so demo and class bookings check against them.`,
          fixLabel: 'Add Hours',
          action: { type: 'edit_record', table: 'teachers', record: teachersMissingHours[0] },
        });
      }
      if (quotaPaused.length > 0) {
        const firstQ = quotaPaused[0];
        push({
          id: 'dash-quota-paused',
          severity: 'warning',
          badge: 'Fee Paused',
          title: `${quotaPaused.length} student${quotaPaused.length === 1 ? '' : 's'} paused for fee payment (monthly classes complete)`,
          detail: `${firstQ.studentName} completed ${firstQ.completed} of ${firstQ.monthlyQuota} monthly classes. Attendance resumes once payment is recorded as Paid.`,
          fixLabel: 'Record Payment',
          action: {
            type: 'edit_record',
            table: 'students',
            record: (data.students || []).find((s) => s.id === firstQ.studentId),
          },
        });
      }
      if (feePlanGaps.length > 0) {
        const discounted = feePlanGaps.filter(({ check }) => check.gap > 0);
        const first = (discounted[0] || feePlanGaps[0]);
        const totalGapLabel = formatFeePlanGapTotals(groupFeePlanGaps(discounted));
        push({
          id: 'dash-fee-plan-gap',
          severity: discounted.some(({ check }) => check.status === 'heavy-discount') ? 'warning' : 'info',
          badge: 'Fee Check',
          title: `${feePlanGaps.length} student${feePlanGaps.length === 1 ? '' : 's'} paying a different fee than the standard plan`,
          detail: `${first.student.name}: ${first.check.label} (${first.check.planLabel})${totalGapLabel ? ` · total monthly gap ${totalGapLabel}` : ''}.`,
          fixLabel: 'Review Fees',
          action: { type: 'go', page: 'Students' },
          secondaryAction: { label: `Open ${first.student.name}`, action: { type: 'edit_record', table: 'students', record: first.student } },
        });
      }
      if (pastScheduledDemos.length > 0) {
        const d0 = pastScheduledDemos[0];
        push({
          id: 'dash-past-demos',
          severity: 'warning',
          badge: 'Demo Status',
          title: `${pastScheduledDemos.length} past demo${pastScheduledDemos.length === 1 ? '' : 's'} still marked Scheduled`,
          detail: `${d0.name} (${prettyDate(d0.date)}) needs outcome updated.`,
          fixLabel: 'Update Demo',
          action: { type: 'edit_record', table: 'demos', record: d0 },
          secondaryAction: { label: 'All Demos', action: { type: 'go', page: 'Demos' } },
        });
      }
      if (unassignedDemos.length > 0) {
        const d0 = unassignedDemos[0];
        push({
          id: 'dash-unassigned-demos',
          severity: 'warning',
          badge: 'Teacher Needed',
          title: `${unassignedDemos.length} scheduled demo${unassignedDemos.length === 1 ? '' : 's'} missing a teacher`,
          detail: `Next: ${d0.name}${d0.date ? ` on ${prettyDate(d0.date)}` : ''}${d0.time ? ` at ${timeLabel(d0.time)}` : ''}.`,
          fixLabel: 'Assign Teacher',
          action: { type: 'edit_record', table: 'demos', record: d0 },
        });
      }
      if (followUps.counts.total > 0) {
        push({
          id: 'dash-followups',
          severity: followUps.counts.overdue > 0 ? 'urgent' : 'warning',
          badge: 'Follow-ups',
          title: `${followUps.counts.total} student${followUps.counts.total === 1 ? '' : 's'} awaiting payment or follow-up`,
          detail: `${followUps.counts.overdue} overdue · ${followUps.counts.awaitingPayment} awaiting payment.`,
          fixLabel: 'Open Follow-ups',
          action: { type: 'go', page: 'Follow-ups' },
        });
      }
      if (studentsNeedingScheduleOrPay.length > 0) {
        const s0 = studentsNeedingScheduleOrPay[0];
        push({
          id: 'dash-students-incomplete',
          severity: 'warning',
          badge: 'Missing Info',
          title: `${studentsNeedingScheduleOrPay.length} enrolled student${studentsNeedingScheduleOrPay.length === 1 ? '' : 's'} missing details or fee`,
          detail: `${s0.stu.name}: ${[
            ...(s0.check.paymentPending ? ['Payment status'] : []),
            ...(s0.check.partialPayment ? [`Balance ${fmtMoney(s0.check.partialPayment.balance, s0.stu)}`] : []),
            ...s0.check.missingFields,
          ].join(', ')}.`,
          fixLabel: 'Fix Student',
          action: { type: 'edit_record', table: 'students', record: s0.stu },
        });
      }
      if (coverups.counts.needsCoverup > 0) {
        const cu0 = coverups.needsCoverup[0];
        push({
          id: 'dash-coverups',
          severity: 'warning',
          badge: 'Coverup',
          title: `${coverups.counts.needsCoverup} missed class${coverups.counts.needsCoverup === 1 ? '' : 'es'} need a coverup`,
          detail: `${cu0.student.name} missed ${prettyDate(cu0.missedSession.date)} (${cu0.missedSession.studentMark}).`,
          fixLabel: 'Schedule Coverup',
          action: {
            type: 'open_calendar',
            student: cu0.student,
            initialDate: cu0.missedSession.date,
            initialCoverupForDate: cu0.missedSession.date,
          },
        });
      }
      if (overdueTasks.length > 0) {
        const t0 = overdueTasks[0];
        push({
          id: 'dash-overdue-tasks',
          severity: 'warning',
          badge: 'Overdue Task',
          title: `${overdueTasks.length} overdue open task${overdueTasks.length === 1 ? '' : 's'}`,
          detail: `${t0.title} (due ${prettyDate(t0.dueDate)}).`,
          fixLabel: 'Open Tasks',
          action: { type: 'go', page: 'Tasks', options: { selected: t0 } },
        });
      }
      break;
    }

    case 'Attendance': {
      for (const q of quotaPaused) {
        const stu = (data.students || []).find((s) => s.id === q.studentId);
        push({
          id: `att-quota-paused-${q.studentId}`,
          severity: 'urgent',
          badge: 'Fee Paused',
          title: `${q.studentName} — attendance paused until fees are paid`,
          detail: `${q.completed} of ${q.monthlyQuota} monthly classes completed for this fee cycle (${prettyDate(q.cycleStart)} onwards). New attendance is blocked until payment is recorded as Paid.`,
          fixLabel: 'Record Payment',
          action: { type: 'edit_record', table: 'students', record: stu },
        });
      }
      // Every unmarked class is listed one by one (never collapsed into a
      // summary or cut off), matching the pending count shown on the badge.
      const pendingIds = new Set(pendingAttendance.map((s) => s.id));
      for (const sess of pendingAttendance) {
        const name = sessionStudentName(sess);
        const isDemo = sess.type === 'Demo';
        const missingWho = [
          !sess.studentMark ? 'Student' : '',
          !isDemo && !sess.teacherMark ? 'Teacher' : '',
        ]
          .filter(Boolean)
          .join(' & ');
        const isOverdue = Boolean(sess.date && sess.date < today);
        push({
          id: `att-pending-${sess.id}`,
          severity: isOverdue ? 'urgent' : 'warning',
          badge: isOverdue ? 'Overdue' : 'Today',
          title: `${name} — unmarked attendance on ${prettyDate(sess.date)}`,
          detail: `${missingWho || 'Attendance'} mark pending${sess.teacher ? ` · ${sess.teacher}` : ''}${sess.time ? ` · ${timeLabel(sess.time)}` : ''}.`,
          fixLabel: 'Mark Now',
          action: {
            type: 'open_calendar',
            student: sess.student || name,
            initialDate: sess.date,
          },
          secondaryAction: isOverdue
            ? {
                label: 'Overdue Tab',
                action: { type: 'attendance_view', view: 'Overdue', date: sess.date },
              }
            : {
                label: 'Today',
                action: { type: 'attendance_view', view: 'Day', date: sess.date || today },
              },
        });
      }

      for (const cu of coverups.needsCoverup) {
        // An unmarked missed class already has its own pending item above;
        // only list coverups for classes that were actually marked as missed.
        if (pendingIds.has(cu.missedSession.id)) continue;
        push({
          id: `att-coverup-${cu.missedSession.id}`,
          severity: 'warning',
          badge: 'Coverup Needed',
          title: `${cu.student.name} needs a coverup for ${prettyDate(cu.missedSession.date)}`,
          detail: `Marked ${cu.missedSession.studentMark}${cu.missedSession.teacher ? ` · ${cu.missedSession.teacher}` : ''}.`,
          fixLabel: 'Schedule Coverup',
          action: {
            type: 'open_calendar',
            student: cu.student,
            initialDate: cu.missedSession.date,
            initialCoverupForDate: cu.missedSession.date,
          },
        });
      }
      break;
    }

    case 'Demos': {
      for (const d of pastScheduledDemos.slice(0, 5)) {
        push({
          id: `demo-past-${d.id}`,
          severity: 'urgent',
          badge: 'Update Outcome',
          title: `${d.name} — demo on ${prettyDate(d.date)} is still Scheduled`,
          detail: `Update status to Done, Successful, No show, Not joining, or Cancelled.`,
          fixLabel: 'Update Demo',
          action: { type: 'edit_record', table: 'demos', record: d },
        });
      }
      for (const d of unassignedDemos.slice(0, 5)) {
        push({
          id: `demo-no-teacher-${d.id}`,
          severity: 'warning',
          badge: 'No Teacher',
          title: `${d.name} — demo has no confirmed teacher`,
          detail: `${d.date ? prettyDate(d.date) : 'Date TBD'}${d.time ? ` at ${timeLabel(d.time)}` : ''}${d.course ? ` · ${d.course}` : ''}.`,
          fixLabel: 'Assign Teacher',
          action: { type: 'edit_record', table: 'demos', record: d },
        });
      }
      for (const d of enrollmentMismatchDemos.slice(0, 3)) {
        const stu = findStudentForDemo(data.students || [], d);
        push({
          id: `demo-enroll-${d.id}`,
          severity: 'warning',
          badge: 'Enrollment',
          title: `${d.name} is marked Enrolled but ${stu ? `${stu.name} is ${stu.status}` : 'has no student record'}`,
          detail: `${isPaymentConfirmed(d.payment) ? 'Payment confirmed' : `Payment ${d.payment || 'Pending'}`} · open the demo to finish enrollment or confirm the fee.`,
          fixLabel: 'Open Demo',
          action: { type: 'edit_record', table: 'demos', record: d },
        });
      }
      for (const m of planDaysDemos.slice(0, 3)) {
        push({
          id: `demo-plan-days-${m.record.id}`,
          severity: 'warning',
          badge: 'Plan vs Days',
          title: `${m.name} — plan says ${m.planDays} days but ${m.scheduledDays} day${m.scheduledDays === 1 ? '' : 's'} selected`,
          detail: planDaysDetail(m),
          fixLabel: 'Fix Days',
          action: { type: 'edit_record', table: 'demos', record: m.record },
          secondaryAction: { label: 'Open Issues', action: { type: 'go', page: 'Issues' } },
        });
      }
      for (const c of conflicts.filter((x) => x.type !== 'regular-regular').slice(0, 3)) {
        push({
          id: `demo-conflict-${c.id}`,
          severity: 'urgent',
          badge: 'Conflict',
          title: `Demo clash for ${c.teacher} (${c.date ? prettyDate(c.date) : c.weekday})`,
          detail: `${c.itemA.name} & ${c.itemB.name} overlap around ${timeLabel(c.time)}.`,
          fixLabel: 'Resolve Conflict',
          action: { type: 'go', page: 'Issues' },
        });
      }
      const postDemoPending = followUps.items.filter((f) => f.category === 'post-demo');
      if (postDemoPending.length > 0) {
        push({
          id: 'demo-post-pending',
          severity: 'info',
          badge: 'Follow-up',
          title: `${postDemoPending.length} completed demo${postDemoPending.length === 1 ? '' : 's'} awaiting enrollment decision`,
          detail: `Includes ${postDemoPending.slice(0, 3).map((x) => x.name).join(', ')}.`,
          fixLabel: 'Open Follow-ups',
          action: { type: 'go', page: 'Follow-ups' },
        });
      }
      break;
    }

    case 'Students': {
      for (const q of quotaPaused) {
        const stu = (data.students || []).find((s) => s.id === q.studentId);
        push({
          id: `stu-quota-paused-${q.studentId}`,
          severity: 'warning',
          badge: 'Fee Paused',
          title: `${q.studentName} — attendance paused until fees are paid`,
          detail: `${q.completed} of ${q.monthlyQuota} monthly classes completed for this fee cycle. Record the payment to resume attendance.`,
          fixLabel: 'Record Payment',
          action: { type: 'edit_record', table: 'students', record: stu },
          secondaryAction: {
            label: 'Calendar',
            action: { type: 'open_calendar', student: stu },
          },
        });
      }
      for (const { stu, check } of incompleteStudents.slice(0, 6)) {
        const parts = [];
        if (check.paymentPending) parts.push(`Payment (${stu.payment || 'Pending'})`);
        if (check.partialPayment) parts.push(`Balance ${fmtMoney(check.partialPayment.balance, stu)}`);
        parts.push(...check.missingFields);
        const onlyEmail = parts.length === 1 && parts[0] === 'Personal email';
        push({
          id: `stu-missing-${stu.id}`,
          severity: onlyEmail ? 'info' : 'warning',
          badge: check.paymentPending || check.partialPayment ? 'Due / Missing' : 'Incomplete',
          title: `${stu.name} — missing ${parts.slice(0, 3).join(', ')}`,
          detail: `${stu.course || 'Course TBD'}${stu.teacher ? ` · ${stu.teacher}` : ''}.`,
          fixLabel: 'Fix Student',
          action: { type: 'edit_record', table: 'students', record: stu },
          secondaryAction: {
            label: 'Calendar',
            action: { type: 'open_calendar', student: stu },
          },
        });
      }
      if (unpaidInStudents.length > 0) {
        const first = unpaidInStudents[0];
        push({
          id: 'stu-unpaid-noclass',
          severity: 'warning',
          badge: 'Payment Gate',
          title: `${unpaidInStudents.length} unpaid student${unpaidInStudents.length === 1 ? '' : 's'} with no active classes`,
          detail: `${first.name} (${first.payment || 'Pending'}) should be tracked in Follow-ups until paid.`,
          fixLabel: 'Open Follow-ups',
          action: { type: 'go', page: 'Follow-ups' },
        });
      }
      if (feePlanGaps.length > 0) {
        const first = feePlanGaps[0];
        push({
          id: 'stu-fee-plan-gap',
          severity: first.check.status === 'heavy-discount' ? 'warning' : 'info',
          badge: 'Fee Check',
          title: `${feePlanGaps.length} student${feePlanGaps.length === 1 ? '' : 's'} paying a different fee than the standard plan`,
          detail: `${first.student.name}: ${first.check.planLabel} = ${first.check.standardFeeFormatted}, saved fee ${fmtMoney(
            first.student.fee || first.student.paymentAmount,
            first.student
          )} (${first.check.label}). ${first.check.gap > 0 ? 'Review the agreed discount.' : 'Review the agreed fee.'}`,
          fixLabel: 'Review Student',
          action: { type: 'edit_record', table: 'students', record: first.student },
          secondaryAction: { label: 'Open Students', action: { type: 'go', page: 'Students' } },
        });
      }
      for (const m of planDaysStudents.slice(0, 3)) {
        push({
          id: `stu-plan-days-${m.record.id}`,
          severity: 'warning',
          badge: 'Plan vs Days',
          title: `${m.name} — plan says ${m.planDays} days but ${m.scheduledDays} day${m.scheduledDays === 1 ? '' : 's'} selected`,
          detail: planDaysDetail(m),
          fixLabel: 'Fix Days',
          action: { type: 'edit_record', table: 'students', record: m.record },
          secondaryAction: { label: 'Open Issues', action: { type: 'go', page: 'Issues' } },
        });
      }
      for (const cu of coverups.needsCoverup.slice(0, 3)) {
        push({
          id: `stu-coverup-${cu.missedSession.id}`,
          severity: 'warning',
          badge: 'Coverup Needed',
          title: `${cu.student.name} missed class on ${prettyDate(cu.missedSession.date)}`,
          detail: `Needs a coverup class scheduled.`,
          fixLabel: 'Schedule Coverup',
          action: {
            type: 'open_calendar',
            student: cu.student,
            initialDate: cu.missedSession.date,
            initialCoverupForDate: cu.missedSession.date,
          },
        });
      }
      break;
    }

    case 'Teachers': {
      for (const c of conflicts.slice(0, 4)) {
        push({
          id: `tea-conflict-${c.id}`,
          severity: 'urgent',
          badge: 'Conflict',
          title: `${c.teacher} has an overlapping booking (${c.date ? prettyDate(c.date) : c.weekday})`,
          detail: `${c.itemA.name} vs ${c.itemB.name} at ${timeLabel(c.time)}.`,
          fixLabel: 'Resolve Conflict',
          action: { type: 'go', page: 'Issues' },
        });
      }
      for (const h of outsideHoursConflicts.slice(0, 4)) {
        push({
          id: `tea-hours-${h.id}`,
          severity: 'warning',
          badge: 'Outside Hours',
          title: `${h.teacher} — class outside working hours`,
          detail: h.hoursViolation || `${h.itemA.name} · Every ${h.weekday} at ${timeLabel(h.time)}.`,
          fixLabel: 'Review Booking',
          action: { type: 'edit_record', table: h.itemA.table, record: h.itemA.record },
        });
      }
      for (const t of teachersMissingHours.slice(0, 4)) {
        push({
          id: `tea-hours-missing-${t.id}`,
          severity: 'warning',
          badge: 'Teacher Hours',
          title: `${t.name} — weekly working hours not saved`,
          detail: 'Add per-day hours (e.g. Monday 3–7 PM, other days 6–10 PM) so bookings check against them.',
          fixLabel: 'Add Hours',
          action: { type: 'edit_record', table: 'teachers', record: t },
        });
      }
      for (const t of activeTeachers) {
        const missing = [];
        if (!t.zoom) missing.push('Zoom account');
        if (!t.subjects) missing.push('Subjects');
        if (!t.contact) missing.push('Contact number');
        if (missing.length) {
          push({
            id: `tea-missing-${t.id}`,
            severity: 'warning',
            badge: 'Missing Info',
            title: `${t.name} — missing ${missing.join(', ')}`,
            detail: `Complete teacher profile so assignments and payouts stay accurate.`,
            fixLabel: 'Edit Teacher',
            action: { type: 'edit_record', table: 'teachers', record: t },
          });
        }
      }
      if (overdue.length > 0) {
        const teacherNames = [...new Set(overdue.map((s) => s.teacher).filter(Boolean))];
        push({
          id: 'tea-overdue-att',
          severity: 'warning',
          badge: 'Attendance',
          title: `${overdue.length} unmarked past class${overdue.length === 1 ? '' : 'es'} affecting teacher logs`,
          detail: teacherNames.length ? `Teachers: ${teacherNames.slice(0, 4).join(', ')}.` : 'Mark student & teacher attendance.',
          fixLabel: 'Mark Attendance',
          action: { type: 'attendance_view', view: 'Overdue', date: overdue[0]?.date },
        });
      }
      break;
    }

    case 'Schedule': {
      for (const c of conflicts.slice(0, 4)) {
        push({
          id: `sch-conflict-${c.id}`,
          severity: 'urgent',
          badge: 'Conflict',
          title: `${c.teacher} overlap: ${c.itemA.name} & ${c.itemB.name}`,
          detail: `${c.date ? prettyDate(c.date) : `Every ${c.weekday}`} at ${timeLabel(c.time)}.`,
          fixLabel: 'Resolve Conflict',
          action: { type: 'go', page: 'Issues' },
        });
      }
      for (const sl of reviewSlots.slice(0, 4)) {
        push({
          id: `sch-review-${sl.id}`,
          severity: 'warning',
          badge: 'Needs Review',
          title: `${sl.studentName} — ${sl.weekday} class needs confirmation`,
          detail: `${sl.teacher || 'No teacher assigned'}${sl.time ? ` · ${timeLabel(sl.time)}` : ' · Time missing'}.`,
          fixLabel: 'Review Class',
          action: { type: 'edit_record', table: 'slots', record: sl },
          secondaryAction: {
            label: 'Weekly Classes',
            action: { type: 'go', page: 'Schedule', options: { scheduleTab: 'Slots' } },
          },
        });
      }
      const noSlotsStudents = enrolledStudents.filter((stu) => !studentHasActiveSlots(data, stu));
      for (const stu of noSlotsStudents.slice(0, 3)) {
        push({
          id: `sch-noslot-${stu.id}`,
          severity: 'warning',
          badge: 'No Schedule',
          title: `${stu.name} has no active weekly classes`,
          detail: `${stu.teacher || 'No teacher'} · ${stu.days || 'Days not set'}${stu.time ? ` · ${timeLabel(stu.time)}` : ''}.`,
          fixLabel: 'Set Schedule',
          action: { type: 'edit_record', table: 'students', record: stu },
        });
      }
      break;
    }

    case 'Follow-ups': {
      for (const f of followUps.items.filter((x) => x.isOverdue).slice(0, 5)) {
        const targetTable = f.studentObj ? 'students' : f.demoObj ? 'demos' : null;
        const targetRec = f.studentObj || f.demoObj || null;
        push({
          id: `fu-overdue-${f.id}`,
          severity: 'urgent',
          badge: 'Overdue',
          title: `${f.name} — follow-up date (${prettyDate(f.followupDate)}) has passed`,
          detail: `${f.categoryLabel}${f.plan ? ` · ${f.plan}` : ''}${f.fee ? ` · ${fmtMoney(f.fee, f)}` : ''}.`,
          fixLabel: targetRec ? 'Edit Record' : 'Review',
          action: targetRec
            ? { type: 'edit_record', table: targetTable, record: targetRec }
            : { type: 'go', page: 'Follow-ups' },
        });
      }
      for (const f of unpaidInStudents.slice(0, 4)) {
        push({
          id: `fu-unpaid-roster-${f.id}`,
          severity: 'warning',
          badge: 'Unpaid in Students',
          title: `${f.name} is still in Students without confirmed payment or classes`,
          detail: `Confirm payment below or move out of active Students.`,
          fixLabel: 'Open Student',
          action: { type: 'go', page: 'Students', options: { selected: f.studentObj } },
        });
      }
      for (const f of followUps.items.filter((x) => x.category === 'post-demo').slice(0, 3)) {
        push({
          id: `fu-postdemo-${f.id}`,
          severity: 'info',
          badge: 'Decision Needed',
          title: `${f.name} — demo completed, awaiting enrollment decision`,
          detail: `${f.course || 'Course TBD'}${f.demoDate ? ` · Demo on ${prettyDate(f.demoDate)}` : ''}.`,
          fixLabel: 'Review Demo',
          action: { type: 'go', page: 'Demos', options: { selected: f.demoObj } },
        });
      }
      break;
    }

    case 'Leads': {
      const activeLeads = (data.leads || []).filter((l) => !['Converted', 'Not Interested'].includes(l.status));
      for (const l of activeLeads.slice(0, 6)) {
        const missing = [];
        if (!l.whatsapp && !l.contact) missing.push('Phone/WhatsApp');
        if (!l.course) missing.push('Course');
        if (l.status === 'New' || missing.length) {
          push({
            id: `lead-pending-${l.id}`,
            severity: l.status === 'New' ? 'warning' : 'info',
            badge: l.status === 'New' ? 'New Lead' : 'Missing Info',
            title: `${l.name}${l.status === 'New' ? ' — new inquiry waiting for contact or demo' : ` — missing ${missing.join(', ')}`}`,
            detail: `${l.course || 'Course TBD'}${l.source ? ` · Source: ${l.source}` : ''}.`,
            fixLabel: missing.length ? 'Complete Lead' : 'Open Lead',
            action: missing.length
              ? { type: 'edit_record', table: 'leads', record: l }
              : { type: 'go', page: 'Leads', options: { selected: l } },
          });
        }
      }
      break;
    }

    case 'Enrollment Intake': {
      for (const item of (data.intake || []).filter((i) => i.needsAttention).slice(0, 8)) {
        push({
          id: `intake-att-${item.id}`,
          severity: 'warning',
          badge: 'Needs Attention',
          title: `${item.name} — ${item.needsAttention}`,
          detail: `${item.rosterStatus || 'Lead'} · Payment: ${item.payment || 'Pending'}${item.teacher ? ` · ${item.teacher}` : ''}.`,
          fixLabel: 'Fix Intake',
          action: { type: 'edit_record', table: 'intake', record: item },
        });
      }
      break;
    }

    case 'Tasks': {
      for (const t of overdueTasks.slice(0, 6)) {
        push({
          id: `task-overdue-${t.id}`,
          severity: 'urgent',
          badge: 'Overdue',
          title: `${t.title}`,
          detail: `Due ${prettyDate(t.dueDate)} · ${t.priority} · ${t.category}${t.linkedName ? ` · ${t.linkedName}` : ''}.`,
          fixLabel: 'Open Task',
          action: { type: 'go', page: 'Tasks', options: { selected: t } },
        });
      }
      const urgentNonOverdue = openTasks.filter(
        (t) => t.priority === 'Urgent' && !(t.dueDate && t.dueDate < today)
      );
      for (const t of urgentNonOverdue.slice(0, 4)) {
        push({
          id: `task-urgent-${t.id}`,
          severity: 'warning',
          badge: 'Urgent',
          title: t.title,
          detail: `${t.category}${t.dueDate ? ` · Due ${prettyDate(t.dueDate)}` : ''}${t.linkedName ? ` · ${t.linkedName}` : ''}.`,
          fixLabel: 'Open Task',
          action: { type: 'go', page: 'Tasks', options: { selected: t } },
        });
      }
      break;
    }

    case 'Events': {
      const pendingEvents = (data.events || []).filter(
        (ev) => ev.status === 'Scheduled' && ev.date && ev.date <= today
      );
      for (const ev of pendingEvents.slice(0, 5)) {
        push({
          id: `ev-pending-${ev.id}`,
          severity: ev.date < today ? 'urgent' : 'warning',
          badge: ev.date < today ? 'Past Event' : 'Today',
          title: `${ev.title} (${prettyDate(ev.date)})`,
          detail: `${ev.category}${ev.time ? ` · ${timeLabel(ev.time)}` : ''} — still marked Scheduled.`,
          fixLabel: 'Update Event',
          action: { type: 'edit_record', table: 'events', record: ev },
        });
      }
      for (const d of unassignedDemos.filter((x) => x.date === today).slice(0, 3)) {
        push({
          id: `ev-demo-${d.id}`,
          severity: 'warning',
          badge: 'Today Demo',
          title: `Demo today for ${d.name} has no teacher assigned`,
          detail: `${d.time ? timeLabel(d.time) : 'Time TBD'}${d.course ? ` · ${d.course}` : ''}.`,
          fixLabel: 'Assign Teacher',
          action: { type: 'edit_record', table: 'demos', record: d },
        });
      }
      break;
    }

    case 'Reschedule': {
      const board = getRescheduleBoard(data);
      for (const r of board.needs.slice(0, 5)) {
        push({
          id: `rs-need-${r.missedSession.id}`,
          severity: 'warning',
          badge: 'Coverup Needed',
          title: `${r.student.name} needs a coverup for ${prettyDate(r.missedSession.date)}`,
          detail: `${r.reason}${r.missedSession.teacher ? ` · ${r.missedSession.teacher}` : ''}.`,
          fixLabel: 'Schedule Coverup',
          action: {
            type: 'open_calendar',
            student: r.student,
            initialDate: r.missedSession.date,
            initialCoverupForDate: r.missedSession.date,
          },
        });
      }
      const missedCoverups = board.history.filter((h) => h.status === 'Coverup Missed');
      for (const h of missedCoverups.slice(0, 3)) {
        push({
          id: `rs-missed-coverup-${h.id}`,
          severity: 'warning',
          badge: 'Coverup Missed',
          title: `${h.student.name} missed the coverup on ${prettyDate(h.session.date)}`,
          detail: `Originally for ${prettyDate(h.makeupForDate)}. Schedule it again or mark attendance.`,
          fixLabel: 'Open Reschedule',
          action: { type: 'go', page: 'Reschedule' },
        });
      }
      break;
    }

    case 'Teacher Payouts': {
      if (overdue.length > 0) {
        push({
          id: 'pay-overdue-att',
          severity: 'urgent',
          badge: 'Affects Payouts',
          title: `${overdue.length} unmarked past class${overdue.length === 1 ? '' : 'es'} not yet counted in payouts`,
          detail: `Only classes marked Present for both student & teacher and Conducted count as payable.`,
          fixLabel: 'Mark Attendance',
          action: { type: 'attendance_view', view: 'Overdue', date: overdue[0]?.date },
        });
      }
      if (conflicts.length > 0) {
        push({
          id: 'pay-conflicts',
          severity: 'warning',
          badge: 'Conflict',
          title: `${conflicts.length} teacher schedule conflict${conflicts.length === 1 ? '' : 's'} need review`,
          detail: `${conflicts[0].teacher}: ${conflicts[0].itemA.name} & ${conflicts[0].itemB.name}.`,
          fixLabel: 'View Issues',
          action: { type: 'go', page: 'Issues' },
        });
      }
      break;
    }

    case 'Payment Details': {
      const dueStudents = enrolledStudents.filter((s) => {
        const chk = getStudentMissingEnrollmentFields(s, data);
        return chk.paymentPending || Boolean(chk.partialPayment);
      });
      for (const stu of dueStudents.slice(0, 5)) {
        const chk = getStudentMissingEnrollmentFields(stu, data);
        push({
          id: `paydet-due-${stu.id}`,
          severity: stu.payment === 'Due' ? 'urgent' : 'warning',
          badge: stu.payment || 'Pending',
          title: `${stu.name} — ${chk.partialPayment ? `${fmtMoney(chk.partialPayment.balance, stu)} remaining balance` : `fee ${stu.payment || 'Pending'}`}`,
          detail: `${stu.plan || 'Plan TBD'}${stu.fee ? ` · Monthly ${fmtMoney(stu.fee, stu)}` : ''}.`,
          fixLabel: 'Update Payment',
          action: { type: 'edit_record', table: 'students', record: stu },
        });
      }
      if (followUps.counts.awaitingPayment > 0) {
        push({
          id: 'paydet-followups',
          severity: 'info',
          badge: 'Follow-ups',
          title: `${followUps.counts.awaitingPayment} student${followUps.counts.awaitingPayment === 1 ? '' : 's'} in Follow-ups awaiting payment`,
          detail: `Confirm payment in Follow-ups to promote them into active Students.`,
          fixLabel: 'Open Follow-ups',
          action: { type: 'go', page: 'Follow-ups' },
        });
      }
      break;
    }

    case 'Lead Messages': {
      const newLeads = (data.leads || []).filter((l) => !l.status || l.status === 'New');
      if (newLeads.length > 0) {
        push({
          id: 'leadmsg-new-leads',
          severity: 'warning',
          badge: 'New Leads',
          title: `${newLeads.length} new lead${newLeads.length === 1 ? '' : 's'} waiting for a first WhatsApp message`,
          detail: `${newLeads
            .slice(0, 4)
            .map((l) => l.name)
            .join(', ')}${newLeads.length > 4 ? ` and ${newLeads.length - 4} more` : ''} — copy the ready intro below or open the lead.`,
          fixLabel: 'Open Leads',
          action: { type: 'go', page: 'Leads' },
        });
        const withoutNumber = newLeads.filter((l) => !(l.whatsapp || l.contact));
        if (withoutNumber.length > 0) {
          push({
            id: 'leadmsg-no-whatsapp',
            severity: 'warning',
            badge: 'No Number',
            title: `${withoutNumber.length} new lead${withoutNumber.length === 1 ? '' : 's'} without a WhatsApp number`,
            detail: `${withoutNumber
              .slice(0, 3)
              .map((l) => l.name)
              .join(', ')} — add a WhatsApp number in Leads so the message can open in WhatsApp directly.`,
            fixLabel: 'Add Number',
            action: { type: 'edit_record', table: 'leads', record: withoutNumber[0] },
          });
        }
      }
      break;
    }

    case 'Courses': {
      for (const stu of enrolledStudents.filter((s) => !s.course).slice(0, 4)) {
        push({
          id: `crs-stu-${stu.id}`,
          severity: 'warning',
          badge: 'Missing Course',
          title: `${stu.name} (Enrolled) has no course selected`,
          detail: `Assign a course so curriculum tracking and teacher matching stay accurate.`,
          fixLabel: 'Assign Course',
          action: { type: 'edit_record', table: 'students', record: stu },
        });
      }
      for (const dm of activeDemos.filter((d) => !d.course).slice(0, 3)) {
        push({
          id: `crs-demo-${dm.id}`,
          severity: 'info',
          badge: 'Missing Course',
          title: `${dm.name} (Demo) has no course selected`,
          detail: `${dm.date ? prettyDate(dm.date) : 'Scheduled demo'}.`,
          fixLabel: 'Assign Course',
          action: { type: 'edit_record', table: 'demos', record: dm },
        });
      }
      break;
    }

    case 'Zoom Accounts': {
      const missingZoomBk = getMissingZoomAssignments(data);
      for (const stu of missingZoomBk.students) {
        push({
          id: `zoom-stu-${stu.id}`,
          severity: 'warning',
          badge: 'No Zoom',
          title: `${stu.name} (Student) has no Zoom account assigned`,
          detail: `${stu.teacher ? `Teacher: ${stu.teacher}` : 'No teacher assigned yet'}.`,
          fixLabel: 'Assign Zoom',
          action: { type: 'edit_record', table: 'students', record: stu },
        });
      }
      for (const tea of missingZoomBk.teachers) {
        push({
          id: `zoom-tea-${tea.id}`,
          severity: 'warning',
          badge: 'No Zoom',
          title: `${tea.name} (Teacher) has no Zoom account assigned`,
          detail: `Assign a Zoom account email on their teacher profile.`,
          fixLabel: 'Assign Zoom',
          action: { type: 'edit_record', table: 'teachers', record: tea },
        });
      }
      break;
    }

    case 'Zoom Meetings': {
      const missingZoomMt = getMissingZoomAssignments(data);
      const missingZoomNames = [
        ...missingZoomMt.students.map((s) => `${s.name} (Student)`),
        ...missingZoomMt.teachers.map((t) => `${t.name} (Teacher)`),
      ];
      if (missingZoomNames.length) {
        push({
          id: 'zoom-missing-accounts',
          severity: 'warning',
          badge: 'No Zoom',
          title: `${missingZoomNames.length} student${missingZoomMt.students.length === 1 ? '' : 's'} / teacher${missingZoomMt.teachers.length === 1 ? '' : 's'} without a Zoom account`,
          detail: `${missingZoomNames.slice(0, 4).join(', ')}${missingZoomNames.length > 4 ? ` and ${missingZoomNames.length - 4} more` : ''} still need a Zoom account assigned. Meeting links and auto-attendance cannot match them until then.`,
          fixLabel: 'Assign Zoom',
          action: { type: 'go', page: 'Zoom Accounts' },
        });
      }
      const pastZoom = (data.zoomMeetings || []).filter(
        (m) =>
          !m.attendanceApplied &&
          !m.hostedOutside &&
          (m.status === 'Ended' || (m.date && m.date < today))
      );
      for (const m of pastZoom.slice(0, 5)) {
        push({
          id: `zoom-att-${m.id}`,
          severity: 'warning',
          badge: 'Attendance',
          title: `${m.studentName || 'Student'} - Zoom attendance not marked`,
          detail: `${m.topic || 'Zoom meeting'}${m.date ? ` on ${prettyDate(m.date)}` : ''}${m.teacher ? ` with ${m.teacher}` : ''}. Sync from Zoom or mark it manually.`,
          fixLabel: 'Open Zoom',
          action: { type: 'go', page: 'Zoom Meetings' },
        });
      }
      const noLink = (data.zoomMeetings || []).filter((m) => !m.joinUrl && !m.hostedOutside);
      if (noLink.length) {
        push({
          id: 'zoom-no-link',
          severity: 'warning',
          badge: 'No Link',
          title: `${noLink.length} Zoom meeting${noLink.length === 1 ? '' : 's'} without a join link`,
          detail: 'Open the meeting and create or reconnect it on Zoom.',
          fixLabel: 'Open Zoom',
          action: { type: 'go', page: 'Zoom Meetings' },
        });
      }
      break;
    }

    case 'Issues': {
      for (const c of conflicts.filter((x) => x.isUpcoming).slice(0, 5)) {
        const target = c.itemB.record ? c.itemB : c.itemA;
        push({
          id: `iss-up-${c.id}`,
          severity: 'urgent',
          badge: c.typeLabel,
          title: `${c.teacher} — ${c.itemA.name} & ${c.itemB.name}`,
          detail: `${c.date ? prettyDate(c.date) : `Every ${c.weekday}`} at ${timeLabel(c.time)}.`,
          fixLabel: c.canFreeByAbsence ? 'Mark Absent / Fix' : `Edit ${target.kindLabel}`,
          action: c.canFreeByAbsence
            ? {
                type: 'open_calendar',
                student: c.itemA.kindLabel === 'Demo' ? c.itemB.name : c.itemA.name,
                initialDate: c.date,
              }
            : { type: 'edit_record', table: target.table, record: target.record },
        });
      }
      for (const h of outsideHoursConflicts.slice(0, 4)) {
        push({
          id: `iss-hours-${h.id}`,
          severity: 'warning',
          badge: 'Outside Hours',
          title: `${h.teacher} — ${h.itemA.name} outside working hours`,
          detail: h.hoursViolation || `${h.date ? prettyDate(h.date) : `Every ${h.weekday}`} at ${timeLabel(h.time)}.`,
          fixLabel: 'Edit Booking',
          action: { type: 'edit_record', table: h.itemA.table, record: h.itemA.record },
        });
      }
      for (const t of teachersMissingHours.slice(0, 3)) {
        push({
          id: `iss-hours-missing-${t.id}`,
          severity: 'warning',
          badge: 'Teacher Hours',
          title: `${t.name} — weekly hours not saved`,
          detail: 'Bookings cannot be checked against this teacher’s working hours yet.',
          fixLabel: 'Add Hours',
          action: { type: 'edit_record', table: 'teachers', record: t },
        });
      }
      break;
    }

    default:
      break;
  }

  const sortedIssues = issues.sort(
    (a, b) => (ISSUE_SEVERITY_RANK[a.severity] ?? 9) - (ISSUE_SEVERITY_RANK[b.severity] ?? 9)
  );
  // Attendance lists every unmarked class and needed coverup so the banner
  // count matches the real pending attendance; other pages stay compact.
  return page === 'Attendance' ? sortedIssues : sortedIssues.slice(0, 15);
}
