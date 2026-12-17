import { fmtMoneyWithPkr, fmtTime, prettyDate } from './constants.js';

const clean = (value) => String(value || '').trim();

export async function copyTextToClipboard(text) {
  const value = String(text || '').trim();
  if (!value) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Fall back to the browser's copy command when clipboard access is blocked.
  }
  try {
    const field = document.createElement('textarea');
    field.value = value;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.opacity = '0';
    document.body.appendChild(field);
    field.select();
    const copied = document.execCommand('copy');
    field.remove();
    return copied;
  } catch {
    return false;
  }
}

export function buildScheduleItemMessage(item = {}, date = '') {
  const name = clean(item.name || item.studentName || item.student) || 'Class';
  const kind = item.kind || item.type || 'Class';
  const when = date || item.date || item.weekday;
  const status = item.studentMark || item.status || 'Scheduled';
  const lines = [
    `*${kind} details — ${name}*`,
    when ? `Date: ${item.weekday ? `${item.weekday}${date ? `, ${prettyDate(date)}` : ''}` : prettyDate(when)}` : '',
    item.time ? `Time: ${fmtTime(item.time)}` : '',
    item.teacher ? `Teacher: ${item.teacher}` : '',
    item.course ? `Course: ${item.course}` : '',
    `Status: ${status}`,
    item.studentMark ? `Student attendance: ${item.studentMark}` : '',
    item.teacherMark ? `Teacher attendance: ${item.teacherMark}` : '',
    typeof item.conducted === 'boolean' ? `Class conducted: ${item.conducted ? 'Yes' : 'No'}` : '',
    item.makeupForDate ? `Coverup for: ${prettyDate(item.makeupForDate)}` : '',
    item.notes ? `Notes: ${item.notes}` : '',
  ].filter(Boolean);
  return lines.join('\n');
}

export function buildScheduleListMessage(items = [], { date = '', title = '' } = {}) {
  const rows = Array.isArray(items) ? items : [];
  if (!rows.length) return '';
  const heading = title || (date ? `Schedule — ${prettyDate(date)}` : 'Weekly Class Schedule');
  return [
    `*${heading}*`,
    ...rows.map((item) => buildScheduleItemMessage(item, date || item.date)),
  ].join('\n');
}

export function buildEventMessage(event = {}) {
  const title = clean(event.title) || 'Academy Event';
  const lines = [
    `*${title}*`,
    event.category ? `Type: ${event.category}` : '',
    event.date ? `Date: ${prettyDate(event.date)}` : '',
    event.allDay ? 'Time: All day' : event.time ? `Time: ${fmtTime(event.time)}${event.end ? `–${fmtTime(event.end)}` : ''}` : '',
    event.status ? `Status: ${event.status}` : '',
    event.teacher ? `Teacher / Host: ${event.teacher}` : '',
    event.student ? `Student / Lead: ${event.student}` : '',
    event.attendees ? `Attendees: ${event.attendees}` : '',
    event.location ? `Location: ${event.location}` : '',
    event.link ? `Meeting link: ${event.link}` : '',
    event.notes ? `Notes: ${event.notes}` : '',
  ].filter(Boolean);
  return lines.join('\n');
}

export function buildCalendarItemMessage(item = {}) {
  const raw = item.raw && typeof item.raw === 'object' ? item.raw : item;
  if (item.layer === 'events' || item.sourceTable === 'events') return buildEventMessage(raw);
  if (item.layer === 'classes' || item.sourceTable === 'sessions') {
    return buildScheduleItemMessage({ ...raw, name: raw.name || item.title }, item.date || raw.date);
  }
  if (item.layer === 'demos' || item.sourceTable === 'demos') {
    const name = raw.name || item.title;
    return [
      `*Demo details — ${name || 'Demo'}*`,
      raw.date || item.date ? `Date: ${prettyDate(raw.date || item.date)}` : '',
      raw.time || item.time ? `Time: ${fmtTime(raw.time || item.time)}` : '',
      raw.course ? `Course: ${raw.course}` : '',
      raw.teacher || item.teacher ? `Teacher: ${raw.teacher || item.teacher}` : '',
      raw.status ? `Status: ${raw.status}` : '',
      raw.notes ? `Notes: ${raw.notes}` : '',
    ].filter(Boolean).join('\n');
  }
  return [
    `*${item.title || raw.title || 'Calendar item'}*`,
    item.date || raw.date ? `Date: ${prettyDate(item.date || raw.date)}` : '',
    item.time || raw.time ? `Time: ${fmtTime(item.time || raw.time)}` : '',
    item.subtitle || '',
  ].filter(Boolean).join('\n');
}

export function buildCalendarDayMessage(items = [], date = '') {
  const rows = Array.isArray(items) ? items : [];
  if (!rows.length) return '';
  const sections = rows.map((item) => buildCalendarItemMessage(item)).filter(Boolean);
  return [`*Academy Schedule — ${prettyDate(date)}*`, ...sections].join('\n\n');
}

const RECORD_LABELS = {
  age: 'Age', course: 'Course', teacher: 'Teacher', backup1: 'Backup teacher', backup2: 'Second teacher',
  backup3: 'Third teacher', subjects: 'Subjects', languages: 'Languages', joined: 'Joined', status: 'Status',
  plan: 'Plan', days: 'Class days', time: 'Time', payment: 'Payment', paymentAmount: 'Payment amount',
  paymentDate: 'Payment date', fee: 'Fee', currency: 'Fee currency', fxRateToPKR: 'Exchange rate (PKR per unit)', contact: 'Phone', whatsapp: 'WhatsApp', email: 'Email',
  zoom: 'Zoom account', zoomLink: 'Meeting link', link: 'Link', date: 'Date', end: 'End time', weekday: 'Weekday',
  duration: 'Duration', studentMark: 'Student attendance', teacherMark: 'Teacher attendance', conducted: 'Class conducted',
  reviewed: 'Attendance confirmed', makeupForDate: 'Coverup for', notes: 'Notes', attendees: 'Attendees',
  location: 'Location', category: 'Type', title: 'Title', description: 'Description', priority: 'Priority',
  dueDate: 'Due date', created: 'Created', source: 'Source', preference: 'Teacher preference',
};

function displayRecordValue(key, value, record) {
  if (value == null || value === '') return '';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.map((entry) => typeof entry === 'object' ? JSON.stringify(entry) : String(entry)).join(', ');
  if (typeof value === 'object') return JSON.stringify(value);
  if (/^(date|joined|paymentDate|dueDate|created|makeupForDate)$/.test(key) && /^\d{4}-\d{2}-\d{2}$/.test(String(value))) {
    return prettyDate(value);
  }
  if (/^(time|end)$/.test(key)) return fmtTime(value) || String(value).trim();
  if (key === 'fee' || key === 'paymentAmount') return fmtMoneyWithPkr(value, record);
  return String(value).trim();
}

export function buildRecordDetailsMessage(record = {}, { title = '', includeFields = null } = {}) {
  const allowed = includeFields ? new Set(includeFields) : null;
  const rows = Object.entries(record)
    .filter(([key, value]) => key !== 'id' && !key.startsWith('_') && !/password|token|secret|audit/i.test(key) && value !== '' && value != null)
    .filter(([key]) => !allowed || allowed.has(key))
    .map(([key, value]) => {
      const label = RECORD_LABELS[key] || key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (letter) => letter.toUpperCase());
      return `${label}: ${displayRecordValue(key, value, record)}`;
    });
  const heading = title || record.name || record.title || record.studentName || record.person || 'Record details';
  return [`*${heading}*`, ...rows].join('\n');
}

export function buildAttendanceDetailsMessage(session = {}, studentName = '') {
  return buildRecordDetailsMessage({
    name: studentName || session.name || session.studentName || session.student,
    type: session.type || 'Class',
    date: session.date,
    time: session.time,
    teacher: session.teacher,
    studentMark: session.studentMark,
    teacherMark: session.teacherMark,
    conducted: session.conducted,
    reviewed: session.reviewed,
    makeupForDate: session.makeupForDate,
    notes: session.notes,
  }, { title: `${session.type || 'Class'} Attendance — ${studentName || session.name || session.studentName || 'Student'}` });
}
