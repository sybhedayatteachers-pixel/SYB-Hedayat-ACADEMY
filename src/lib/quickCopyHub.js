import { fmtMoneyWithPkr, fmtTime, normalize, prettyDate, todayISO } from './constants.js';
import { getTeacherStudentsAndClasses, getDaySessions } from './syncEngine.js';
import { buildTeacherInfoText } from './teacherMessages.js';

function clean(v) { return String(v || '').trim(); }

export function getTeacherTodaySessions(data, teacherName, date = todayISO()) {
  return getDaySessions(date, data).filter((s) => normalize(s.teacher) === normalize(teacherName));
}

export function buildTeacherTodayMessage(data, teacherName, date = todayISO()) {
  const sessions = getTeacherTodaySessions(data, teacherName, date);
  if (!sessions.length) return `*${teacherName} — No classes on ${prettyDate(date)}*\nNo regular classes scheduled for this date.`;
  const lines = [`*${teacherName} — Classes on ${prettyDate(date)} (${sessions.length})*`, ''];
  for (const s of sessions.sort((a,b)=>String(a.time||'').localeCompare(String(b.time||'')))) {
    const st = s.student || s.name || 'Student';
    const tm = s.time ? fmtTime(s.time) : 'Time not set';
    const course = s.course ? ` — ${s.course}` : '';
    lines.push(`- ${tm}: ${st}${course} [${s.studentMark || s.status || 'Scheduled'}]`);
  }
  return lines.join('\n');
}

export function buildTeacherStudentsMessage(data, teacherName) {
  const teacher = (data?.teachers || []).find((t) => normalize(t.name) === normalize(teacherName));
  if (!teacher) return '';
  const detail = getTeacherStudentsAndClasses(teacher, data);
  if (!detail.students.length) return `*${teacher.name} — Assigned students*\nNo enrolled students currently assigned.`;
  const lines = [`*${teacher.name} — Assigned students (${detail.students.length})*`, ''];
  for (const st of detail.students) {
    const course = st.course ? ` — ${st.course}` : '';
    const time = st.time ? ` @ ${fmtTime(st.time)}` : '';
    lines.push(`- ${st.name}${course}${time} [${st.status || 'Enrolled'}]`);
  }
  return lines.join('\n');
}

export function buildTeacherAttendanceSheetMessage(data, teacherName, date = todayISO()) {
  const sessions = getTeacherTodaySessions(data, teacherName, date);
  if (!sessions.length) return `*Attendance sheet — ${teacherName} — ${prettyDate(date)}*\nNo classes on this date.`;
  const lines = [`*Attendance sheet — ${teacherName} — ${prettyDate(date)}*`, 'Date: ' + prettyDate(date), `Teacher: ${teacherName}`, ''];
  lines.push('Please share attendance for today:');
  lines.push('');
  for (const s of sessions) {
    lines.push(`- ${s.student || s.name || 'Student'} (${fmtTime(s.time) || s.time || 'Time not set'}) → Present / Absent / Excused ?`);
  }
  return lines.join('\n');
}

export function buildStudentInfoMessage(student) {
  if (!student) return '';
  const lines = [
    `*Student — ${student.name}*`,
    student.age ? `Age: ${student.age}` : '',
    student.course ? `Course: ${student.course}` : '',
    student.teacher ? `Teacher: ${student.teacher}` : '',
    student.plan ? `Plan: ${student.plan}` : '',
    student.days ? `Days: ${student.days}` : '',
    student.time ? `Time: ${fmtTime(student.time)} (${student.time} PKT)` : '',
    student.payment ? `Payment: ${student.payment}${student.fee ? ` (Fee ${fmtMoneyWithPkr(student.fee, student)})` : ''}` : '',
    student.contact ? `Phone: ${student.contact}` : '',
    student.email ? `Email: ${student.email}` : '',
    student.zoom ? `Zoom: ${student.zoom}` : '',
    student.joined ? `Joined: ${student.joined}` : '',
  ].filter(Boolean);
  return lines.join('\n');
}

export function buildDemoInfoMessage(demo) {
  if (!demo) return '';
  return [
    `*Demo — ${demo.name}*`,
    demo.date ? `Date: ${prettyDate(demo.date)}` : '',
    demo.time ? `Time: ${fmtTime(demo.time)}` : '',
    demo.course ? `Course: ${demo.course}` : '',
    demo.teacher ? `Teacher: ${demo.teacher}` : '',
    demo.status ? `Status: ${demo.status}` : '',
    demo.contact || demo.phone ? `Phone: ${demo.contact || demo.phone}` : '',
    demo.notes ? `Notes: ${demo.notes}` : '',
  ].filter(Boolean).join('\n');
}

export function buildDemosListMessage(demos = [], title = 'Demo classes') {
  if (!demos.length) return `*${title}*\nNo demos in this filter.`;
  const lines = [`*${title} (${demos.length})*`, ''];
  for (const d of demos) {
    lines.push(`- ${d.name || 'Demo'} — ${d.course || ''} — ${d.date ? prettyDate(d.date) : ''} ${d.time ? fmtTime(d.time) : ''} — Teacher: ${d.teacher || 'TBD'} — Status: ${d.status || 'Scheduled'} — ${d.contact || d.phone || ''}`.replace(/\s+—\s+$/,'').replace(/ +/g,' ').trim());
  }
  return lines.join('\n');
}

export function getQuickCopyData(data, today = todayISO()) {
  const teachers = (data?.teachers || []).filter((t) => t.status === 'Active').slice().sort((a,b)=>String(a.name||'').localeCompare(String(b.name||'')));
  const students = (data?.students || []).filter((s) => s.status === 'Enrolled').slice();
  const demosAll = (data?.demos || []).filter((d) => d.status !== 'Cancelled');
  return { teachers, students, demosAll, today };
}

export const QUICK_COPY_PRESETS = [
  { key: 'profile', label: 'Teacher profile & hours', desc: 'Name, subjects, languages, working hours' },
  { key: 'classes', label: 'Weekly classes', desc: 'Weekday-wise timetable with students' },
  { key: 'today', label: "Today's classes", desc: 'Classes scheduled today with timings' },
  { key: 'students', label: 'Assigned students', desc: 'Full list of enrolled students' },
  { key: 'attendance', label: 'Attendance sheet', desc: 'Ready to send attendance request to teacher' },
  { key: 'full', label: 'Full info (all above)', desc: 'Profile + working hours + weekly + today + students' },
];

export function buildQuickCopyText(data, teacherName, preset = 'full', date = todayISO(), canSeeCourses = true) {
  const teacher = (data?.teachers || []).find((t) => normalize(t.name) === normalize(teacherName));
  if (!teacher) return '';
  const out = [];
  if (preset === 'profile' || preset === 'full') {
    const base = buildTeacherInfoText(data, teacher.name, { profile: true, classes: false, includeCourses: canSeeCourses });
    if (base) out.push(base);
  }
  if (preset === 'classes' || preset === 'full') {
    const base = buildTeacherInfoText(data, teacher.name, { profile: false, classes: true, includeCourses: canSeeCourses });
    if (base) out.push(base);
  }
  if (preset === 'today' || preset === 'full') {
    out.push(buildTeacherTodayMessage(data, teacher.name, date));
  }
  if (preset === 'students' || preset === 'full') {
    out.push(buildTeacherStudentsMessage(data, teacher.name));
  }
  if (preset === 'attendance') {
    out.push(buildTeacherAttendanceSheetMessage(data, teacher.name, date));
  }
  if (preset === 'full') {
    out.push(buildTeacherAttendanceSheetMessage(data, teacher.name, date));
  }
  return out.filter(Boolean).join('\n\n').trim();
}

// One WhatsApp-ready copy block for MANY teachers at once (the copy-paste
// twin of the Teachers page Export): the same preset text used for a single
// teacher, joined under one header. Accepts teacher rows, names or ids;
// callers decide which teachers are in the list (all active, searched, or
// the records currently shown on the Teachers page).
export function buildAllTeachersWhatsAppText(data, teachers = [], { preset = 'full', date = todayISO(), canSeeCourses = true } = {}) {
  const all = data?.teachers || [];
  const seen = new Set();
  const list = [];
  for (const entry of teachers || []) {
    const teacher =
      typeof entry === 'string'
        ? all.find((t) => normalize(t.name) === normalize(entry) || t.id === entry)
        : entry && typeof entry === 'object'
          ? all.find((t) => t.id === entry.id) || all.find((t) => normalize(t.name) === normalize(entry.name)) || entry
          : null;
    if (!teacher?.name) continue;
    const key = teacher.id || normalize(teacher.name);
    if (seen.has(key)) continue;
    seen.add(key);
    list.push(teacher);
  }
  const presetLabel = QUICK_COPY_PRESETS.find((p) => p.key === preset)?.label || 'Full info';
  const header = `*SYB Hedayat Academy — All Teachers (${list.length})*\n${presetLabel}${preset === 'today' || preset === 'attendance' ? ` — ${prettyDate(date)}` : ''}`;
  if (!list.length) return `${header}\nNo teachers in this list.`;
  const parts = list
    .map((teacher) => buildQuickCopyText(data, teacher.name, preset, date, canSeeCourses))
    .filter(Boolean);
  return [header, ...parts].join('\n\n---\n\n').trim();
}
