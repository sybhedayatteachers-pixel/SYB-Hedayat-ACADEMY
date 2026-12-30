import { genId, normalize, prettyDate, todayISO } from './constants.js';
import { findStudentFor, findTeacherFor, markSessionFields } from './syncEngine.js';

const API_BASE = '/api/zoom';
const MIN_ATTENDANCE_MINUTES = 5;

// Optional token provider (set by the app shell with the signed-in user's
// Supabase access token). Mutating Zoom calls send it so the server can
// verify the caller's role before touching Zoom.
let accessTokenProvider = null;
export function setZoomAccessTokenProvider(fn) {
  accessTokenProvider = typeof fn === 'function' ? fn : null;
}

async function zoomRequest(action, { method = 'GET', body, accessToken, params } = {}) {
  const query = new URLSearchParams({ action, ...(params || {}) });
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  const token = accessToken || (accessTokenProvider ? accessTokenProvider() : '');
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}?${query.toString()}`, {
    method,
    headers,
    body: body ? JSON.stringify({ action, ...body }) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.ok === false) {
    const err = new Error(json.error || `Zoom request failed (${res.status}).`);
    err.status = res.status;
    err.code = json.code || '';
    throw err;
  }
  return json;
}

export const getZoomStatus = () => zoomRequest('status');
export const getZoomUsers = () => zoomRequest('users');
export const connectZoom = (credentials, accessToken) =>
  zoomRequest('connect', { method: 'POST', body: credentials, accessToken });
export const disconnectZoom = (accessToken) =>
  zoomRequest('disconnect', { method: 'POST', accessToken });
export const createZoomMeeting = (payload) =>
  zoomRequest('create_meeting', { method: 'POST', body: payload });
export const updateZoomMeeting = (meetingId, payload) =>
  zoomRequest('update_meeting', { method: 'POST', body: { meetingId, ...payload } });
export const deleteZoomMeeting = (meetingId) =>
  zoomRequest('delete_meeting', { method: 'POST', body: { meetingId } });
export const addZoomRegistrants = (meetingId, registrants) =>
  zoomRequest('add_registrants', { method: 'POST', body: { meetingId, registrants } });
export const getZoomMeeting = (meetingId) =>
  zoomRequest('meeting', { params: { meetingId } });
export const getZoomParticipants = (meetingId) =>
  zoomRequest('participants', { params: { meetingId } });
export const getZoomPastMeetings = () => zoomRequest('past_meetings');
export const getZoomMeetingSignature = ({ meetingNumber, role = 0 }) =>
  zoomRequest('meeting_signature', {
    method: 'POST',
    body: { meetingNumber, role },
  });

export function pktDateTimeToIso(date, time) {
  const day = String(date || todayISO()).slice(0, 10);
  const m = String(time || '00:00').match(/^(\d{1,2}):(\d{2})/);
  const hh = String(Math.min(Number(m?.[1] ?? 0), 23)).padStart(2, '0');
  const mm = String(Math.min(Number(m?.[2] ?? 0), 59)).padStart(2, '0');
  return new Date(`${day}T${hh}:${mm}:00+05:00`).toISOString();
}

export function minutesBetween(start, end) {
  if (!start) return 0;
  const a = new Date(start).getTime();
  const b = end ? new Date(end).getTime() : Date.now();
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.max(0, Math.round((b - a) / 60000));
}

export const zoomMeetings = (data) => (Array.isArray(data?.zoomMeetings) ? data.zoomMeetings : []);

export function addZoomMeeting(data, meeting) {
  const rest = zoomMeetings(data).filter((m) => m.id !== meeting.id);
  return { ...data, zoomMeetings: [meeting, ...rest] };
}

export function patchZoomMeeting(data, id, patch) {
  return {
    ...data,
    zoomMeetings: zoomMeetings(data).map((m) =>
      m.id === id || m.zoomId === id ? { ...m, ...patch } : m
    ),
  };
}

export function removeZoomMeeting(data, id) {
  return { ...data, zoomMeetings: zoomMeetings(data).filter((m) => m.id !== id) };
}

export function findZoomMeeting(data, id) {
  return zoomMeetings(data).find((m) => m.id === id || m.zoomId === String(id)) || null;
}

export function resolveMeetingTarget(
  data,
  { kind = 'Demo', demoId = '', demoName = '', studentId = '', studentName = '' } = {}
) {
  if (kind === 'Demo') {
    const demo =
      (data?.demos || []).find((d) => d.id === demoId) ||
      (data?.demos || []).find(
        (d) => normalize(d.name) && normalize(d.name) === normalize(demoName || studentName)
      ) ||
      null;
    return {
      demo,
      student: demo ? findStudentFor(data?.students || [], demo.name) : null,
      teacher: demo ? findTeacherFor(data?.teachers || [], demo.teacher) : null,
      name: demo?.name || '',
      date: demo?.date || todayISO(),
      time: demo?.time || '',
      teacherName: demo?.teacher || '',
    };
  }
  const student =
    (data?.students || []).find((s) => s.id === studentId) ||
    findStudentFor(data?.students || [], studentId || studentName) ||
    null;
  return {
    demo: null,
    student,
    teacher: student ? findTeacherFor(data?.teachers || [], student.teacher) : null,
    name: student?.name || '',
    date: todayISO(),
    time: student?.time || '',
    teacherName: student?.teacher || '',
  };
}

export function buildMeetingTopic(kind, name) {
  const who = String(name || '').trim();
  if (kind === 'Demo') return who ? `Demo Class - ${who}` : 'Demo Class';
  return who ? `Class - ${who}` : 'Academy Class';
}

export function buildStoredMeeting({ zoom, payload, data }) {
  const target = resolveMeetingTarget(data, payload);
  const teacher = payload.teacher || target.teacherName || '';
  const teacherRec = findTeacherFor(data?.teachers || [], teacher);
  return {
    id: genId('ZM'),
    zoomId: zoom.zoomId || '',
    uuid: zoom.uuid || '',
    topic: zoom.topic || payload.topic || buildMeetingTopic(payload.kind, target.name),
    kind: payload.kind === 'Class' ? 'Class' : 'Demo',
    demoId: payload.demoId || '',
    studentId: target.student?.id || payload.studentId || '',
    studentName: target.name || payload.studentName || '',
    teacherId: teacherRec?.id || '',
    teacher,
    date: payload.date || target.date || todayISO(),
    time: payload.time || target.time || '',
    duration: Number(payload.duration) || 30,
    joinUrl: zoom.joinUrl || '',
    startUrl: zoom.startUrl || '',
    password: zoom.password || '',
    status: 'Scheduled',
    createdAt: new Date().toISOString(),
    startedAt: '',
    endedAt: '',
    participants: [],
    attendanceApplied: false,
    attendanceNote: '',
    hostedOutside: false,
    notes: '',
  };
}

export function buildZoomInviteText({
  recipientName = '',
  role = '',
  topic = '',
  date = '',
  time = '',
  joinUrl = '',
  password = '',
  meetingId = '',
}) {
  if (!joinUrl) return '';
  const cleanName = String(recipientName || '').trim();
  const lines = [];
  lines.push(cleanName ? `Assalamu Alaikum ${cleanName},` : 'Assalamu Alaikum,');
  lines.push('');
  lines.push(`*${topic || 'SYB Hedayat Academy class'}*`);
  if (date) lines.push(`Date: ${prettyDate(date)}`);
  if (time) lines.push(`Time: ${time} PKT`);
  if (role) lines.push(`You are invited as: ${role}`);
  lines.push('');
  lines.push(`Join Zoom Meeting: ${joinUrl}`);
  if (meetingId) lines.push(`Meeting ID: ${meetingId}`);
  if (password) lines.push(`Passcode: ${password}`);
  lines.push('');
  lines.push('Please join 2-3 minutes early. JazakAllah.');
  return lines.join('\n');
}

export function zoomRecipients(data, meeting) {
  if (!meeting) return [];
  const out = [];
  const student =
    findStudentFor(data?.students || [], meeting.studentId || meeting.studentName) ||
    (data?.demos || []).find((d) => d.id === meeting.demoId) ||
    null;
  const teacher = findTeacherFor(data?.teachers || [], meeting.teacherId || meeting.teacher);

  if (student) {
    const number = student.whatsapp || student.contact || '';
    if (number) {
      out.push({
        role: 'student',
        name: student.name || meeting.studentName,
        number,
        email: student.email || '',
      });
    }
  }
  if (teacher) {
    const number = teacher.whatsapp || teacher.contact || '';
    if (number) {
      out.push({
        role: 'teacher',
        name: teacher.name || meeting.teacher,
        number,
        email: teacher.zoom || '',
      });
    }
  }
  return out;
}

export async function sendWhatsAppMessage(number, message) {
  const res = await fetch('/api/whatsapp/api/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ number, message }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.ok === false) {
    throw new Error(json.error || 'WhatsApp send failed');
  }
  return json;
}

function participantKey(p) {
  return String(p?.id || p?.user_id || p?.email || p?.user_email || p?.user_name || p?.name || '');
}

function normalizeParticipant(p) {
  return {
    id: String(p?.id || p?.user_id || ''),
    name: String(p?.user_name || p?.name || ''),
    email: String(p?.email || p?.user_email || ''),
    joinTime: p?.join_time || '',
    leaveTime: p?.leave_time || '',
    duration: Number(p?.duration) || 0,
  };
}

export function participantsFromEvents(rows = []) {
  const map = new Map();
  let startedAt = '';
  let endedAt = '';

  for (const row of rows) {
    const event = String(row?.event || '');
    const body = row?.payload || {};
    const object = body?.payload?.object || {};
    if (event === 'meeting.started' && object.start_time) startedAt = object.start_time;
    if (event === 'meeting.ended' && object.end_time) endedAt = object.end_time;

    if (!/participant_(joined|left)/.test(event)) continue;
    const p = normalizeParticipant(object.participant || body?.payload?.participant);
    const key = participantKey(p);
    if (!key) continue;
    const existing = map.get(key) || { ...p, joinTime: '', leaveTime: '' };
    if (event.endsWith('joined')) {
      if (!existing.joinTime) existing.joinTime = p.joinTime;
      existing.name = existing.name || p.name;
      existing.email = existing.email || p.email;
    } else {
      existing.leaveTime = p.leaveTime || existing.leaveTime;
    }
    map.set(key, existing);
  }

  const participants = [...map.values()].map((p) => ({
    ...p,
    duration: p.duration || minutesBetween(p.joinTime, p.leaveTime || endedAt),
  }));
  return { participants, startedAt, endedAt };
}

export function participantsFromReport(report = []) {
  return (Array.isArray(report) ? report : []).map((p) => {
    const n = normalizeParticipant(p);
    return { ...n, duration: n.duration || minutesBetween(n.joinTime, n.leaveTime) };
  });
}

function personMatchesParticipant(person, email, participant) {
  const pEmail = normalize(participant?.email);
  const e = normalize(email);
  if (e && pEmail && (e === pEmail || pEmail.includes(e) || e.includes(pEmail))) return true;
  const pName = normalize(participant?.name);
  const n = normalize(person);
  if (!pName || !n) return false;
  return pName === n || pName.includes(n) || n.includes(pName);
}

export function evaluateZoomParticipants(data, meeting, participants = []) {
  const teacher = findTeacherFor(data?.teachers || [], meeting?.teacherId || meeting?.teacher);
  const student =
    findStudentFor(data?.students || [], meeting?.studentId || meeting?.studentName) ||
    (data?.demos || []).find((d) => d.id === meeting?.demoId) ||
    null;

  const teacherEmail = teacher?.zoom || '';
  const studentEmail = student?.zoom || '';
  const teacherName = teacher?.name || meeting?.teacher || '';
  const studentName = student?.name || meeting?.studentName || '';

  let teacherJoined = participants.find((p) =>
    personMatchesParticipant(teacherName, teacherEmail, p)
  );
  let studentJoined = participants.find((p) =>
    personMatchesParticipant(studentName, studentEmail, p)
  );

  // The student may join with a family/shared account or a different display
  // name. If the teacher is identified, any other participant counts.
  if (!studentJoined && teacherJoined) {
    studentJoined = participants.find((p) => p !== teacherJoined && p.name !== teacherJoined.name);
  }
  if (!teacherJoined && studentJoined) {
    teacherJoined = participants.find((p) => p !== studentJoined && p.name !== studentJoined.name);
  }

  const teacherMinutes = teacherJoined?.duration || 0;
  const studentMinutes = studentJoined?.duration || 0;
  return {
    teacher,
    student,
    teacherJoined: Boolean(teacherJoined),
    studentJoined: Boolean(studentJoined),
    teacherMinutes,
    studentMinutes,
    teacherReady: Boolean(teacherJoined) && teacherMinutes >= MIN_ATTENDANCE_MINUTES,
    studentReady: Boolean(studentJoined) && studentMinutes >= MIN_ATTENDANCE_MINUTES,
    participants,
  };
}

export function applyZoomAttendance(data, meeting, participants = []) {
  if (!meeting) return { ok: false, data, summary: 'Meeting not found.' };
  if (meeting.attendanceApplied) {
    return { ok: false, data, summary: 'Attendance was already applied for this meeting.' };
  }

  const result = evaluateZoomParticipants(data, meeting, participants);
  if (!result.teacherReady || !result.studentReady) {
    const who = [];
    if (!result.teacherReady) who.push(`teacher ${meeting.teacher || ''} (${result.teacherMinutes} min)`);
    if (!result.studentReady) who.push(`student ${meeting.studentName || ''} (${result.studentMinutes} min)`);
    return {
      ok: false,
      data,
      summary: `Waiting for both to join for at least ${MIN_ATTENDANCE_MINUTES} minutes: ${who.join(', ')}.`,
      evaluation: result,
    };
  }

  const date = meeting.date;
  const student = result.student;
  const studentId = student?.id || meeting.studentId || '';
  const studentName = student?.name || meeting.studentName || '';
  const isDemo = meeting.kind === 'Demo';

  const sameStudent = (s) =>
    (studentId && s.student === studentId) || normalize(s.name) === normalize(studentName);
  const candidates = (data.sessions || []).filter((s) => s.date === date && sameStudent(s));
  let target =
    candidates.find((s) => (isDemo ? s.type === 'Demo' : s.type !== 'Demo')) ||
    candidates[0] ||
    null;

  const note = `Auto-marked from Zoom meeting ${meeting.zoomId || meeting.id} (teacher ${result.teacherMinutes} min, student ${result.studentMinutes} min).`;
  if (!target) {
    target = {
      template: true,
      student: studentId,
      name: studentName,
      teacher: meeting.teacher,
      date,
      time: meeting.time,
      duration: meeting.duration,
      type: isDemo ? 'Demo' : 'Class',
    };
  }

  // A confirmed attendance is locked: Zoom may confirm the class happened,
  // but it must never overwrite marks an admin already confirmed.
  if (target.reviewed) {
    const next = patchZoomMeeting(data, meeting.id, {
      attendanceApplied: true,
      attendanceNote: 'Attendance was already confirmed; Zoom did not overwrite it.',
      status: 'Ended',
      participants,
    });
    return {
      ok: true,
      data: next,
      summary: `Attendance for ${studentName} was already confirmed, so Zoom did not change it.`,
      session: target,
    };
  }

  const patch = {
    studentMark: 'Present',
    teacherMark: 'Present',
    ...(isDemo ? {} : { conducted: true }),
    notes: [target.notes, note].filter(Boolean).join(' '),
  };
  const marked = markSessionFields(data, target, patch, { name: 'Zoom auto-attendance' });
  if (marked.error || !marked.session) {
    // Monthly fee pause or another rule refused the attendance change: record
    // the meeting outcome but leave the class unmarked with the reason.
    const next = patchZoomMeeting(data, meeting.id, {
      attendanceNote: marked.error || 'Zoom attendance could not be applied.',
      status: 'Ended',
      participants,
    });
    return {
      ok: true,
      data: next,
      summary: marked.error || `Attendance for ${studentName} could not be applied automatically.`,
      session: target,
    };
  }
  const next = patchZoomMeeting(marked.data, meeting.id, {
    attendanceApplied: true,
    attendanceNote: note,
    status: 'Ended',
    participants,
  });
  return {
    ok: true,
    data: next,
    summary: `Attendance auto-marked for ${studentName} with ${meeting.teacher || 'the teacher'} (both joined the Zoom class).`,
    session: marked.session,
  };
}

export function reconcileZoomEvents(data, rows = []) {
  const byMeeting = new Map();
  for (const row of rows || []) {
    const id = String(row?.meeting_id || '');
    if (!id) continue;
    if (!byMeeting.has(id)) byMeeting.set(id, []);
    byMeeting.get(id).push(row);
  }

  let next = data;
  const applied = [];
  const updated = [];
  for (const meeting of zoomMeetings(data)) {
    const events = byMeeting.get(String(meeting.zoomId || ''));
    if (!events?.length) continue;
    const { participants, startedAt, endedAt } = participantsFromEvents(events);
    const patch = {
      participants,
      ...(startedAt ? { startedAt } : {}),
      ...(endedAt ? { endedAt, status: 'Ended' } : { status: meeting.status === 'Scheduled' ? 'Started' : meeting.status }),
    };

    if (!meeting.attendanceApplied) {
      const res = applyZoomAttendance(next, { ...meeting, ...patch }, participants);
      if (res.ok) {
        next = res.data;
        applied.push(res.summary);
        continue;
      }
    }
    next = patchZoomMeeting(next, meeting.id, patch);
    updated.push(meeting.id);
  }
  return { data: next, applied, updated };
}

export function meetingShareTargets(data, meeting) {
  return zoomRecipients(data, meeting).map((r) => ({
    ...r,
    message: buildZoomInviteText({
      recipientName: r.name,
      role: r.role === 'teacher' ? 'Teacher' : 'Student',
      topic: meeting.topic,
      date: meeting.date,
      time: meeting.time,
      joinUrl: meeting.joinUrl,
      password: meeting.password,
      meetingId: meeting.zoomId,
    }),
  }));
}
