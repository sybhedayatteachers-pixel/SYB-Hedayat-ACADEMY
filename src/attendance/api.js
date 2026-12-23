// One attendance API client for every attendance surface.
//
// The client speaks the attendance contract and knows nothing about where the
// data comes from. Adapters:
//   - createRestAdapter    -> the real PHP REST service ({ ok, data } envelope)
//   - createAcademyAdapter -> this app's Supabase/syncEngine data layer
//   - createFixtureAdapter -> dev-only fixture data (fixtures.js, never prod)
//
// Components never call syncEngine or fetch directly; they call the client.

import {
  checkTeacherAvailability,
  createSessionsForDate,
  findStudentFor,
  getAllCoverupOverview,
  getDaySessions,
  getOverdueSessions,
  getStudentAttendanceCalendar,
  getStudentSummary,
  getTeacherSummary,
  markAllPresentForDate,
  markSessionAttendance,
  scheduleCoverupClass,
  toggleSessionConducted,
  toggleSessionReviewed,
  upsertRecord,
} from '../lib/syncEngine.js';
import { normalize } from '../lib/constants.js';
import { isConducted, toSessionViewModel } from './helpers.js';

export class AttendanceApiError extends Error {
  constructor(message, { status = 0, payload = null } = {}) {
    super(message || 'The attendance request failed.');
    this.name = 'AttendanceApiError';
    this.status = status;
    this.payload = payload;
  }
}

const view = (row) => (row ? toSessionViewModel(row) : null);

/**
 * Builds the attendance client around an adapter. Every adapter implements the
 * same methods (see the README for the full contract).
 */
export function createAttendanceApi({ adapter } = {}) {
  if (!adapter) throw new AttendanceApiError('An attendance adapter is required.');
  // Async on purpose: the contract says every call returns a promise, so an
  // adapter that throws synchronously still surfaces as a rejection the UI can
  // catch (and never as an uncaught exception in an event handler).
  const call = async (method, ...args) => {
    if (typeof adapter[method] !== 'function') {
      throw new AttendanceApiError(`The attendance adapter does not support "${method}".`);
    }
    return adapter[method](...args);
  };
  return {
    getDay: (date) => call('getDay', date),
    getOverdue: (today) => call('getOverdue', today),
    getCoverups: () => call('getCoverups'),
    getStudents: (filters) => call('getStudents', filters),
    getTeachers: (filters) => call('getTeachers', filters),
    getStudentCalendar: (params) => call('getStudentCalendar', params),
    checkTeacherAvailability: (params) => call('checkTeacherAvailability', params),
    markSession: (id, field, value) => call('markSession', { id, field, value }),
    setConducted: (id, conducted) => call('setConducted', { id, conducted }),
    setReviewed: (id, reviewed) => call('setReviewed', { id, reviewed }),
    markAllPresent: (params) => call('markAllPresent', params),
    materializeDay: (date) => call('materializeDay', date),
    scheduleCoverup: (payload) => call('scheduleCoverup', payload),
    createSession: (payload) => call('createSession', payload),
    updateSession: (id, patch) => call('updateSession', { id, patch }),
    subscribe: (listener) => (adapter.subscribe ? adapter.subscribe(listener) : () => {}),
  };
}

// ---------------------------------------------------------------------------
// REST adapter (the PHP service from the contract)
// ---------------------------------------------------------------------------

export const ATTENDANCE_API_BASE_URL =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_ATTENDANCE_API_BASE_URL) ||
  '/api/attendance';

export function createRestAdapter({
  baseUrl = ATTENDANCE_API_BASE_URL,
  fetchImpl,
  headers = {},
} = {}) {
  const doFetch = fetchImpl || (typeof fetch !== 'undefined' ? fetch.bind(globalThis) : null);
  if (!doFetch) throw new AttendanceApiError('fetch is not available in this environment.');

  const request = async (path, { method = 'GET', query, body } = {}) => {
    const search = query
      ? Object.entries(query)
          .filter(([, value]) => value !== undefined && value !== null && value !== '')
          .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
          .join('&')
      : '';
    const url = `${String(baseUrl).replace(/\/$/, '')}${path}${search ? `?${search}` : ''}`;
    const response = await doFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    if (!response.ok || !payload?.ok) {
      throw new AttendanceApiError(
        payload?.error || payload?.message || `The attendance request failed (${response.status}).`,
        { status: response.status, payload }
      );
    }
    return payload.data;
  };

  const sessionPath = (id, suffix = '') => `/session/${encodeURIComponent(id)}${suffix}`;

  return {
    getDay: (date) => request('/day', { query: { date } }),
    getOverdue: (today) => request('/overdue', { query: { today } }),
    getCoverups: () => request('/coverups'),
    getStudents: (filters = {}) => request('/students', { query: filters }),
    getTeachers: (filters = {}) => request('/teachers', { query: filters }),
    getStudentCalendar: ({ studentId, year, month }) =>
      request('/student-calendar', { query: { studentId, year, month } }),
    checkTeacherAvailability: ({ teacher, date, time, bookingKind = 'coverup' }) =>
      request('/teacher-availability', { query: { teacher, date, time, bookingKind } }),
    markSession: ({ id, field, value }) =>
      request(sessionPath(id, '/mark'), { method: 'PATCH', body: { field, value } }),
    setConducted: ({ id, conducted }) =>
      request(sessionPath(id, '/conducted'), { method: 'PATCH', body: { conducted } }),
    setReviewed: ({ id, reviewed }) =>
      request(sessionPath(id, '/review'), { method: 'PATCH', body: { reviewed } }),
    markAllPresent: (params) => request('/mark-all-present', { method: 'POST', body: params }),
    materializeDay: (date) => request('/materialize-day', { method: 'POST', body: { date } }),
    scheduleCoverup: (payload) => request('/coverup', { method: 'POST', body: payload }),
    createSession: (payload) => request('/session', { method: 'POST', body: payload }),
    updateSession: ({ id, patch }) => request(sessionPath(id), { method: 'PATCH', body: patch }),
  };
}

// ---------------------------------------------------------------------------
// Academy adapter (this app's data layer)
// ---------------------------------------------------------------------------

/**
 * Connects the contract to the app's own data:
 *   getData() -> the current academy data object
 *   commit(nextData, meta) -> applies a syncEngine result (setData + save)
 *   actor -> the signed-in member (attendance audit trail)
 *
 * Every write goes through the syncEngine mutation, so the app keeps its
 * validation, locking, coverup links and cross-section sync. A refused change
 * throws AttendanceApiError with the same plain-English reason the UI shows.
 */
export function createAcademyAdapter({ getData, commit, actor = null } = {}) {
  if (typeof getData !== 'function') throw new AttendanceApiError('getData is required.');
  if (typeof commit !== 'function') throw new AttendanceApiError('commit is required.');

  const data = () => getData() || {};
  const cache = new Map();
  const remember = (rows) => {
    for (const row of rows || []) if (row?.id) cache.set(row.id, row);
    return rows;
  };
  const requireSession = (id) => {
    // Prefer the live store; the cache is only for not-yet-materialized
    // template rows, which exist for a date but not in data.sessions.
    const found = (data().sessions || []).find((row) => row.id === id) || cache.get(id);
    if (!found) {
      throw new AttendanceApiError('That class could not be found. Refresh the page and try again.');
    }
    return found;
  };
  const apply = (result, fallbackError = 'The attendance change could not be saved.') => {
    if (!result || result.ok === false || result.error) {
      throw new AttendanceApiError(result?.error || fallbackError);
    }
    if (result.data) commit(result.data, result);
    return result;
  };
  const matchesSearch = (search, values) => {
    const query = String(search || '').trim().toLowerCase();
    if (!query) return true;
    return values.some((value) => String(value || '').toLowerCase().includes(query));
  };
  const matchesTeacher = (teacher, teacherFilter) =>
    !teacherFilter || teacherFilter === 'All' || normalize(teacher) === normalize(teacherFilter);

  return {
    subscribe() {
      // The app already pushes data changes through React props/realtime.
      return () => {};
    },

    getDay(date) {
      const rows = remember(getDaySessions(date, data()));
      return {
        date,
        sessions: rows.filter((row) => !row.template).map(view),
        scheduledTemplates: rows.filter((row) => row.template).map(view),
      };
    },

    getOverdue(today) {
      const rows = remember(getOverdueSessions(data(), today));
      return { items: rows.map(view) };
    },

    getCoverups() {
      const overview = getAllCoverupOverview(data());
      remember(overview.needsCoverup.map((item) => item.missedSession));
      remember(overview.scheduledCoverups.map((item) => item.coverupSession));
      remember(overview.completedCoverups.map((item) => item.coverupSession));
      return {
        counts: { ...overview.counts },
        needsCoverup: overview.needsCoverup.map(({ student, missedSession }) => ({
          student,
          missedSession: view(missedSession),
        })),
        scheduledCoverups: overview.scheduledCoverups.map(({ student, coverupSession, missedSession }) => ({
          student,
          coverupSession: view(coverupSession),
          missedSession: view(missedSession),
        })),
        completedCoverups: overview.completedCoverups.map(({ student, coverupSession, missedSession }) => ({
          student,
          coverupSession: view(coverupSession),
          missedSession: view(missedSession),
        })),
      };
    },

    getStudents({ search = '', teacher = '' } = {}) {
      return {
        items: (data().students || [])
          .filter((student) => student.status !== 'Follow-up')
          .filter((student) => matchesTeacher(student.teacher, teacher))
          .filter((student) => matchesSearch(search, [student.name, student.course, student.teacher]))
          .map((student) => ({ student, summary: getStudentSummary(student, data()) })),
      };
    },

    getTeachers({ search = '', teacher = '' } = {}) {
      return {
        items: (data().teachers || [])
          .filter((row) => matchesTeacher(row.name, teacher))
          .filter((row) => matchesSearch(search, [row.name, row.subjects, row.status]))
          .map((row) => ({ teacher: row, summary: getTeacherSummary(row, data()) })),
      };
    },

    getStudentCalendar({ studentId, year, month } = {}) {
      const student = findStudentFor(data().students || [], studentId);
      if (!student) throw new AttendanceApiError('That student could not be found.');
      return getStudentAttendanceCalendar(student, data(), year, month);
    },

    checkTeacherAvailability({ teacher, date, time, bookingKind = 'coverup', duration = 30, end = '' } = {}) {
      const result = checkTeacherAvailability(data(), teacher, date, time, end, '', {
        bookingKind,
        duration,
      });
      return {
        available: Boolean(result?.available),
        label: result?.label || (result?.available ? 'Available' : 'Not available'),
        conflicts: result?.conflicts || [],
        outsideHours: result?.outsideHours || [],
        hoursViolation: result?.hoursViolation || null,
      };
    },

    markSession({ id, field, value }) {
      const row = requireSession(id);
      const result = apply(markSessionAttendance(data(), row, field, value, actor));
      remember([result.session]);
      return view(result.session);
    },

    setConducted({ id, conducted }) {
      const row = requireSession(id);
      if (isConducted(row) === Boolean(conducted)) return view(row);
      const result = apply(toggleSessionConducted(data(), row, actor));
      remember([result.session]);
      return view(result.session);
    },

    setReviewed({ id, reviewed }) {
      const row = requireSession(id);
      if (Boolean(row.reviewed) === Boolean(reviewed)) return view(row);
      const result = apply(toggleSessionReviewed(data(), row, actor));
      remember([result.session]);
      return view(result.session);
    },

    markAllPresent({ date, teacherId = '' } = {}) {
      let teacherName = teacherId;
      if (teacherId) {
        const teacher = (data().teachers || []).find(
          (row) => row.id === teacherId || normalize(row.name) === normalize(teacherId)
        );
        teacherName = teacher?.name || teacherId;
      }
      const result = markAllPresentForDate(data(), date, teacherName);
      const applied = apply(result, 'Nothing to mark: classes are either in the future or already confirmed.');
      return { date, updatedCount: applied.updatedCount || 0 };
    },

    materializeDay(date) {
      const result = createSessionsForDate(data(), date);
      const applied = apply(result, 'The scheduled classes could not be loaded.');
      return { date, createdCount: applied.createdCount || 0 };
    },

    scheduleCoverup(payload) {
      const result = apply(scheduleCoverupClass(data(), payload));
      remember([result.record]);
      return view(result.record);
    },

    createSession(payload) {
      const result = apply(upsertRecord(data(), 'sessions', payload));
      remember([result.record]);
      return view(result.record);
    },

    updateSession({ id, patch }) {
      const existing = requireSession(id);
      const result = apply(upsertRecord(data(), 'sessions', { ...existing, _existing: existing.id, ...patch }));
      remember([result.record]);
      return view(result.record);
    },
  };
}
