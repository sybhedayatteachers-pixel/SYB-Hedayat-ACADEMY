/* Builds src/seedData.js from the academy spreadsheets in scripts/raw-dump.json. */
const fs = require('fs');
const d = require('./raw-dump.json');

const norm = (s) => String(s ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
const clean = (s) => String(s ?? '').trim();

function parseDate(v) {
  const s = clean(v);
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  const m2 = s.match(/^(\w{3}),?\s+(\d{1,2})\s+(\w{3})\s+(\d{4})$/);
  if (m2) {
    const months = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
    const mo = months[m2[3].toLowerCase()];
    if (mo) return `${m2[4]}-${mo}-${m2[2].padStart(2, '0')}`;
  }
  const t = new Date(s);
  return isNaN(t) ? '' : t.toISOString().slice(0, 10);
}

function parseTime(v) {
  const s = clean(v);
  if (!s) return '';
  let m = s.match(/^(\d{1,2}):?(\d{2})?:?\d{0,2}\s*([AaPp][Mm])?$/);
  if (!m) {
    m = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])$/);
    if (!m) return '';
  }
  let h = Number(m[1]);
  const mi = Number(m[2] || 0);
  const ap = (m[3] || '').toUpperCase();
  if (ap === 'PM' && h < 12) h += 12;
  if (ap === 'AM' && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
}

function addMinutes(t, min) {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  const total = (h * 60 + m + min + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function fixPhone(v, fallback) {
  let s = clean(v).replace(/\s+/g, '');
  if (/E\+/i.test(s)) return clean(fallback) || '';
  return clean(v);
}

const intake = d['f1::Intake'];
const timetable = d['f1::Weekly Timetable'];
const demoSheet = d['f1::Demos'];
const leadSheet = d['f1::new_Leads'];
const teacherSheet = d['f1::Archive - Teachers'];
const archiveSheet = d['f1::Archive - Students'] || [];
const enrolledSheet = d['f1::Enrolled classes'] || [];
const accounts = d['f3::Sheet1'];

// Extra details kept in the enrolment archive.
const archiveInfo = {};
let studentZoomOwner = '';
for (let i = 1; i < archiveSheet.length; i++) {
  const r = archiveSheet[i];
  const name = clean(r[0]);
  const zoom = clean(r[7]);
  if (!name) continue;
  archiveInfo[norm(name)] = {
    time: parseTime(r[9]),
    days: clean(r[10]),
    teacher: clean(r[8]),
    zoom,
    pass: clean(r[22]),
    web: clean(r[23]),
  };
  if (zoom === 'student001@sybhedayat.com') studentZoomOwner = name;
}

// Timing details captured on the enrollment form.
const enrolledInfo = {};
for (let i = 1; i < enrolledSheet.length; i++) {
  const r = enrolledSheet[i];
  const name = clean(r[1]);
  if (!name) continue;
  enrolledInfo[norm(name)] = {
    days: clean(r[6]),
    plan: clean(r[7]),
    time: parseTime(r[9]),
    teacher: clean(r[8]),
  };
}

// ---------- Teachers ----------
const teachers = [];
const seenTeacher = new Set();
for (let i = 1; i < teacherSheet.length; i++) {
  const r = teacherSheet[i];
  const name = clean(r[0]);
  if (!name || seenTeacher.has(norm(name))) continue;
  if (/^admin\b/i.test(name) || /\bagent$/i.test(name)) continue;
  seenTeacher.add(norm(name));
  const contact = clean(r[2]);
  teachers.push({
    id: clean(r[1]) || `T-${String(teachers.length + 1).padStart(3, '0')}`,
    name: name.replace('Teacher Humaira Nadeem/Qasim', 'Humaira Nadeem').replace('Teacher ', ''),
    status: clean(r[8]) === 'Active' ? 'Active' : 'Inactive',
    contact: /E\+/i.test(contact) ? '' : contact,
    subjects: clean(r[3]),
    zoom: clean(r[9]),
    link: '',
    availability: [clean(r[5]) && `Preference: ${clean(r[5])}`, clean(r[6])].filter(Boolean).join(' · '),
  });
}

// Normalise the free-text teacher names used in the timetable and demo sheet.
const teacherNameFix = {
  teacherfatima: 'Fatima Ubaid',
  teacherzaina: 'Zaina',
  teacherhumaira: 'Humaira Nadeem',
  teacherhumairakasim: 'Humaira Nadeem',
  sumaira: 'Sumaira Shahid',
  teacherzara: 'Zara Alvi',
  teacherhumairaiqbal: 'Humaira Iqbal',
};
const fixTeacher = (v) => teacherNameFix[norm(v)] || clean(v).replace(/^Teacher\s+/i, '');

// ---------- Weekly slots ----------
const slots = [];
for (let i = 3; i < timetable.length; i++) {
  const r = timetable[i];
  const studentName = clean(r[9]);
  const weekday = clean(r[3]);
  const time = parseTime(r[4]);
  if (!studentName || !weekday || !time) continue;
  const teacher = clean(r[12]) || clean(r[2]);
  if (!teacher) continue;
  slots.push({
    id: clean(r[0]) || `W-${String(slots.length + 1).padStart(3, '0')}`,
    studentName,
    teacher: fixTeacher(teacher),
    weekday,
    time,
    duration: parseTime(r[5]) ? Math.max(30, (Number(parseTime(r[5]).slice(0, 2)) * 60 + Number(parseTime(r[5]).slice(3)) - (Number(time.slice(0, 2)) * 60 + Number(time.slice(3))))) : 30,
    status: 'Active',
    from: parseDate(r[6]),
    until: '',
  });
}

const slotsByName = {};
for (const s of slots) (slotsByName[norm(s.studentName)] ||= []).push(s);

// Weekdays listed in the timetable, even when the start time is still missing.
const timetableDays = {};
for (let i = 3; i < timetable.length; i++) {
  const r = timetable[i];
  const studentName = clean(r[9]);
  const weekday = clean(r[3]);
  if (!studentName || !weekday) continue;
  (timetableDays[norm(studentName)] ||= []).push(weekday);
}

// ---------- Students ----------
const students = [];
const studentByName = {};
const dayOrder = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
for (let i = 3; i < intake.length; i++) {
  const r = intake[i];
  const name = clean(r[1]);
  if (!name) continue;
  const roster = clean(r[8]);
  if (roster !== 'Enrolled') continue;
  const personId = clean(r[0]) || `P-${String(students.length + 1).padStart(4, '0')}`;
  const mine = slotsByName[norm(name)] || [];
  const info = enrolledInfo[norm(name)] || {};
  const archive = archiveInfo[norm(name)] || {};
  const listedDays = [...new Set(timetableDays[norm(name)] || [])];
  const days = (listedDays.length ? listedDays : [...new Set(mine.map((s) => s.weekday))])
    .sort((a, b) => dayOrder.indexOf(a) - dayOrder.indexOf(b))
    .join(', ') || archive.days || (info.days && !/unknown/i.test(info.days) ? info.days : '') || info.plan || clean(r[19]) || '';
  const time = mine.length ? [...mine].sort((a, b) => a.time.localeCompare(b.time))[0].time : (info.time || archive.time || '');
  const pay = clean(r[4]);
  const payment = /paid/i.test(pay) ? 'Paid' : /refus|free/i.test(pay) ? 'Free' : 'Due';
  const student = {
    id: personId,
    name,
    course: clean(r[7]),
    teacher: fixTeacher(clean(r[6])) || fixTeacher(archive.teacher) || (mine[0]?.teacher || ''),
    joined: parseDate(r[5]),
    status: 'Enrolled',
    contact: clean(r[12]),
    email: clean(r[14]),
    days,
    time,
    zoom: archive.zoom || '',
    link: '',
    payment,
    fee: clean(r[20]),
    roll: clean(r[26]),
    age: clean(r[17]),
    gender: clean(r[16]),
    plan: clean(r[19]),
  };
  students.push(student);
  studentByName[norm(name)] = student;
}

// Assign the unresolved teacher names found in the old archive.
const teacherFix = { 'rafulkhan': 'Humaira Nadeem', 'abduljabbar': 'Humaira Nadeem' };
for (const s of students) if (!s.teacher && teacherFix[norm(s.name)]) s.teacher = teacherFix[norm(s.name)];

// The archive lists a shared child Zoom account under "Student Muhammad"; map it to the roster entry.
const muhammad = students.find((s) => /^muhammad\b/i.test(s.name));
if (muhammad) {
  muhammad.zoom = muhammad.zoom || 'student001@sybhedayat.com';
  studentZoomOwner = muhammad.name;
}

// The timetable left some start times blank. Fill those slots from the enrollment form and archive.
for (const s of students) {
  if (slotsByName[norm(s.name)]?.length) continue;
  const info = enrolledInfo[norm(s.name)] || {};
  const archive = archiveInfo[norm(s.name)] || {};
  const start = info.time || archive.time;
  if (!start) continue;
  const weekdays = (timetableDays[norm(s.name)] || [])
    .concat(info.days ? info.days.split(',').map((x) => clean(x)) : [])
    .filter((x, i, arr) => dayOrder.includes(x) && arr.indexOf(x) === i);
  for (const weekday of weekdays) {
    const slot = {
      id: `W-${s.id.replace('P-', '')}-${weekday.slice(0, 3).toUpperCase()}`,
      studentName: s.name,
      teacher: s.teacher,
      weekday,
      time: start,
      duration: 30,
      status: 'Active',
      from: s.joined,
      until: '',
    };
    slots.push(slot);
    (slotsByName[norm(s.name)] ||= []).push(slot);
  }
}

// ---------- Leads ----------
const leadStatus = (s) => {
  const v = clean(s).toLowerCase();
  if (v.includes('convert')) return 'Converted';
  if (v.includes('lost') || v.includes('not interested')) return 'Not Interested';
  if (v.includes('demo')) return 'Demo Booked';
  if (v.includes('contact')) return 'Contacted';
  return 'New';
};
const leads = [];
for (let i = 1; i < leadSheet.length; i++) {
  const r = leadSheet[i];
  const name = clean(r[1]);
  if (!name) continue;
  leads.push({
    id: clean(r[0]) || `L-${String(leads.length + 1).padStart(3, '0')}`,
    name,
    course: clean(r[7]),
    contact: clean(r[4]),
    email: clean(r[6]),
    source: clean(r[8]) || 'Demo Form',
    status: leadStatus(r[10]),
    teacher: clean(r[11]),
    created: parseDate(r[13]),
    notes: clean(r[12]),
  });
}

// ---------- Demos ----------
const demoStatus = (s) => {
  const v = clean(s).toLowerCase();
  if (v === 'done') return 'Done';
  if (v === 'not joining') return 'Not joining';
  if (v === 'cancelled') return 'Cancelled';
  if (v === 'no show') return 'No show';
  return 'Scheduled';
};
const demos = [];
for (let i = 1; i < demoSheet.length; i++) {
  const r = demoSheet[i];
  const name = clean(r[1]);
  if (!name) continue;
  const time = parseTime(r[3]);
  const enroll = clean(r[20]);
  const paymentRaw = clean(r[19]);
  const payment = /paid/i.test(paymentRaw) ? 'Paid' : /pending|expected/i.test(paymentRaw) ? 'Pending' : /refus/i.test(paymentRaw) ? 'Due' : '';
  demos.push({
    id: clean(r[0]) || `D-${String(demos.length + 1).padStart(3, '0')}`,
    name,
    date: parseDate(r[2]),
    time,
    end: addMinutes(time, 30),
    contact: fixPhone(r[7], studentByName[norm(name)]?.contact),
    course: clean(r[11]),
    teacher: fixTeacher(r[14]),
    backup1: '',
    response1: '',
    backup2: '',
    response2: '',
    backup3: '',
    response3: '',
    status: demoStatus(r[15]),
    enrollment: /enrolled/i.test(enroll) ? 'Enrolled' : /not enrolled/i.test(enroll) ? 'Not enrolled' : 'Pending',
    payment,
    followup: '',
    notes: clean(r[17]),
    source: clean(r[12]) || 'Whatsapp',
  });
}

// ---------- Zoom accounts ----------
const zoom = [];
const zoomStudent = accounts.find((r) => clean(r[0]).includes('student001'));
if (zoomStudent) {
  zoom.push({ id: clean(zoomStudent[0]), person: studentZoomOwner || clean(zoomStudent[2]), type: 'Student', status: 'Assigned', meeting: '' });
}
for (let i = 1; i < accounts.length; i++) {
  const r = accounts[i];
  const email = clean(r[10]);
  const person = clean(r[12]);
  if (!/^tutor\d+@sybhedayat\.com$/i.test(email) || !person) continue;
  if (zoom.some((z) => z.id === email)) continue;
  zoom.push({ id: email, person, type: 'Teacher', status: 'Assigned', meeting: '' });
}

// ---------- Sessions (rolling 3-week register from weekly slots) ----------
function isoDate(offset) {
  const t = new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' }) + 'T12:00:00');
  t.setDate(t.getDate() + offset);
  return t.toLocaleDateString('en-CA');
}
function buildSessions() {
  const out = [];
  for (let offset = 0; offset < 21; offset++) {
    const date = isoDate(offset);
    const weekday = new Date(date + 'T12:00:00').toLocaleDateString('en', { weekday: 'long' });
    for (const slot of slots) {
      if (slot.weekday !== weekday) continue;
      if (slot.from && slot.from > date) continue;
      if (slot.until && slot.until < date) continue;
      const student = studentByName[norm(slot.studentName)];
      out.push({
        id: `S-${date.replaceAll('-', '')}-${slot.id}`,
        student: student?.id || '',
        name: slot.studentName,
        type: 'Class',
        date,
        time: slot.time,
        duration: slot.duration,
        teacher: slot.teacher,
        status: 'Pending',
        studentMark: '',
        teacherMark: '',
        notes: '',
      });
    }
  }
  return out;
}

const seed = {
  version: 4,
  students,
  demos,
  leads,
  teachers,
  sessions: buildSessions(),
  slots,
  zoom,
  users: [{ id: 'USR-001', name: 'Admin', email: 'sybhedayat.teachers@gmail.com', role: 'Admin', status: 'Active' }],
};

const header = `// Auto-generated from the academy spreadsheets. Re-run scripts/build-seed.cjs to update.
// Timings are stored as 24-hour HH:MM in Pakistan time (PKT).
`;
fs.writeFileSync('src/seedData.js', header + 'export const seed=' + JSON.stringify(seed, null, 1) + ';\n');
console.log(`students=${students.length} demos=${demos.length} leads=${leads.length} teachers=${teachers.length} slots=${slots.length} zoom=${zoom.length} sessions=${seed.sessions.length}`);
