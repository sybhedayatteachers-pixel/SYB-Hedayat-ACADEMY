/* Builds src/seedData.js (v4) from the exported Google Sheet snapshot in sheet_all.json. */
const fs = require('fs');

const DEFAULT_INPUT =
  'C:/Users/Administrator/.gemini/antigravity/brain/babf0c79-1bbc-40e4-aebd-f2c22dc40c5e/scratch/sheet_all.json';
const inputPath = process.argv[2] || DEFAULT_INPUT;

const buf = fs.readFileSync(inputPath);
const rawText =
  buf[0] === 0xff && buf[1] === 0xfe ? buf.slice(2).toString('utf16le') : buf.toString('utf8');

const sections = {};
const parts = rawText.split(/^--- (.+?) ---\r?\n/m);
for (let i = 1; i < parts.length; i += 2) {
  const title = parts[i].trim();
  const body = parts[i + 1].trim();
  try {
    sections[title] = JSON.parse(body);
  } catch {
    sections[title] = null;
  }
}

const clean = (s) =>
  String(s ?? '')
    .replace(/^'+/, '')
    .trim();
const norm = (s) =>
  clean(s)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

function parseDate(v) {
  const s = clean(v);
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m2 = s.match(/^(\w{3}),?\s+(\d{1,2})\s+(\w{3})\s+(\d{4})$/);
  if (m2) {
    const months = {
      jan: '01',
      feb: '02',
      mar: '03',
      apr: '04',
      may: '05',
      jun: '06',
      jul: '07',
      aug: '08',
      sep: '09',
      oct: '10',
      nov: '11',
      dec: '12',
    };
    const mo = months[m2[3].toLowerCase()];
    if (mo) return `${m2[4]}-${mo}-${m2[2].padStart(2, '0')}`;
  }
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  return '';
}

function parseTime(v) {
  const s = clean(v);
  if (!s) return '';
  const m = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?$/);
  if (!m) return '';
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

function durationBetween(start, end) {
  if (!start || !end) return 30;
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  const diff = eh * 60 + em - (sh * 60 + sm);
  return diff >= 15 && diff <= 180 ? diff : 30;
}

function parseMarkdownLink(v) {
  const s = clean(v);
  const m = s.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/);
  if (m) return { label: clean(m[1]), url: clean(m[2]) };
  if (/^https?:\/\//i.test(s)) return { label: 'Payment proof', url: s };
  return { label: s, url: '' };
}

const TEACHER_ALIASES = {
  teacherhumairanadeemqasim: 'Humaira Nadeem',
  humairanadeem: 'Humaira Nadeem',
  teacherhumaira: 'Humaira Nadeem',
  teacherhumairakasim: 'Humaira Nadeem',
  zaraalvi: 'Zara Alvi',
  teacherzara: 'Zara Alvi',
  muhammadyounasislam: 'Muhammad Younas Islam',
  muhammadyounusislam: 'Muhammad Younas Islam',
  humairaiqbal: 'Humaira Iqbal',
  teacherhumairaiqbal: 'Humaira Iqbal',
  haleemasadia: 'Haleema Sadia',
  fatimaubaid: 'Fatima Ubaid',
  teacherfatima: 'Fatima Ubaid',
  zaina: 'Zaina',
  teacherzaina: 'Zaina',
  teacherteyseera: 'Teacher Teyseera',
  zainabbali: 'Zainab Bali',
  rahimaahmed: 'Rahima Ahmed',
  teachersaleha: 'Teacher Saleha',
  qarifahad: 'Qari Fahad',
  alishbairfan: 'Alishba Irfan',
  sumairashahid: 'Sumaira Shahid',
  sumaira: 'Sumaira Shahid',
  teacherabumuhammad: 'Teacher Abu Muhammad',
};

function fixTeacher(v) {
  const s = clean(v);
  if (!s) return '';
  if (/follow up|lost reason|not responded/i.test(s)) return '';
  return TEACHER_ALIASES[norm(s)] || s;
}

// ---------- 1. Teachers (all 17 rows including staff/inactive for 1:1 Canvas match) ----------
const teacherRows = sections['Teachers'] || [];
const teachers = [];
let staffSeq = 1;
for (let i = 3; i < teacherRows.length; i++) {
  const r = teacherRows[i];
  const rawName = clean(r[0]);
  if (!rawName) continue;
  const isStaff = /^admin\b/i.test(rawName) || /\bagent$/i.test(rawName);
  const name = isStaff ? rawName : fixTeacher(rawName);
  const noteParts = [clean(r[10]), clean(r[17])].filter(Boolean);
  teachers.push({
    id: clean(r[1]) || (isStaff ? `Staff-${String(staffSeq++).padStart(3, '0')}` : `Tutor-${String(teachers.length + 1).padStart(3, '0')}`),
    name,
    role: isStaff ? 'Staff' : 'Teacher',
    status: clean(r[2]) === 'Active' ? 'Active' : 'Inactive',
    contact: clean(r[3]),
    subjects: clean(r[4]),
    languages: clean(r[5]),
    preferences: clean(r[6]),
    zoom: clean(r[7]),
    link: clean(r[8]),
    webAccount: clean(r[9]),
    availability: [clean(r[5]), clean(r[6]), ...noteParts].filter(Boolean).join(' · '),
    notes: noteParts.join(' · '),
  });
}

// ---------- 2. Enrolled classes intake (payment proof URLs & extra intake info) ----------
const enrolledIntakeRows = sections['Enrolled classes'] || [];
const intakeFormByName = {};
for (let i = 1; i < enrolledIntakeRows.length; i++) {
  const r = enrolledIntakeRows[i];
  const name = clean(r[1]);
  if (!name) continue;
  const proof = parseMarkdownLink(r[10]);
  intakeFormByName[norm(name)] = {
    days: clean(r[6]),
    plan: clean(r[7]),
    teacher: fixTeacher(r[8]),
    time: parseTime(r[9]),
    proofLabel: proof.label,
    proofUrl: proof.url,
  };
}

// ---------- 3. Weekly Timetable (all 32 slots including Active, Review, Closed) ----------
const wtRows = sections['Weekly Timetable'] || [];
const slots = [];
for (let i = 3; i < wtRows.length; i++) {
  const r = wtRows[i];
  const learnerSel = clean(r[1]);
  const studentName = clean(r[9]) || clean(learnerSel.split('·').slice(1).join('·'));
  if (!learnerSel && !studentName) continue;
  const idMatch = learnerSel.match(/^(P-\d+)/i);
  const studentId = idMatch ? idMatch[1].toUpperCase() : '';
  const time = parseTime(r[4]);
  const end = parseTime(r[5]) || parseTime(r[13]);
  const teacher = fixTeacher(r[12] || r[2]);
  const rawStatus = clean(r[8]);
  const status = ['Active', 'Review', 'Paused', 'Closed'].includes(rawStatus)
    ? rawStatus
    : 'Active';
  slots.push({
    id: clean(r[0]) || `W-${String(slots.length + 1).padStart(3, '0')}`,
    studentId,
    studentName,
    teacher,
    weekday: clean(r[3]),
    time,
    end,
    duration: durationBetween(time, end),
    status,
    setupCheck: clean(r[10]),
    from: parseDate(r[6]),
    until: parseDate(r[7]),
    notes: clean(r[11]),
  });
}

const slotsByStudentId = {};
const slotsByStudentNorm = {};
for (const sl of slots) {
  if (sl.studentId) (slotsByStudentId[sl.studentId] ||= []).push(sl);
  if (sl.studentName) (slotsByStudentNorm[norm(sl.studentName)] ||= []).push(sl);
}

// ---------- 4. Enrollment (37 Student Intake rows) & Students (10 Enrolled) ----------
const enrollmentRows = sections['Enrollment'] || [];
const intake = [];
const students = [];
const enrollmentByLeadId = {};
const enrollmentByDemoId = {};
const enrollmentByPersonId = {};
const DAY_ORDER = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

for (let i = 3; i < enrollmentRows.length; i++) {
  const r = enrollmentRows[i];
  const personId = clean(r[0]);
  const name = clean(r[1]);
  if (!personId || !name) continue;
  const sourceLeadId = clean(r[29]);
  const sourceDemoId = clean(r[30]);
  const intakeExtra = intakeFormByName[norm(name)] || {};
  const payRaw = clean(r[4]);
  const normalizedPayment = /paid/i.test(payRaw)
    ? 'Paid'
    : /refus|free/i.test(payRaw)
      ? 'Free'
      : /pending/i.test(payRaw)
        ? 'Pending'
        : 'Due';

  const record = {
    personId,
    name,
    route: clean(r[2]) || 'Demo',
    rosterStatus: clean(r[8]) || 'Lead',
    enrollmentRequest: clean(r[3]) || 'Pending',
    paymentRaw: payRaw,
    payment: normalizedPayment,
    joined: parseDate(r[5]),
    teacher: fixTeacher(r[6]),
    course: clean(r[7]),
    needsAttention: clean(r[9]),
    source: clean(r[10]),
    parent: clean(r[11]),
    contact: clean(r[12]),
    whatsapp: clean(r[13]),
    email: clean(r[14]),
    country: clean(r[15]),
    gender: clean(r[16]),
    age: clean(r[17]),
    teacherPref: clean(r[18]),
    plan: clean(r[19]),
    fee: clean(r[20]),
    paymentDate: parseDate(r[21]),
    paymentProof: intakeExtra.proofUrl || clean(r[22]) || '',
    paymentProofLabel: intakeExtra.proofLabel || clean(r[22]) || '',
    zoom: clean(r[23]),
    link: clean(r[24]),
    webAccount: clean(r[25]),
    roll: clean(r[26]),
    notes: clean(r[27]),
    sourceLeadId,
    sourceDemoId,
    leadDate: parseDate(r[31]),
    latestDemoOutcome: clean(r[32]),
  };
  enrollmentByPersonId[personId] = record;
  if (sourceLeadId) enrollmentByLeadId[sourceLeadId] = record;
  if (sourceDemoId) enrollmentByDemoId[sourceDemoId] = record;

  intake.push({
    id: personId,
    name: record.name,
    route: record.route,
    enrollmentRequest: record.enrollmentRequest,
    rosterStatus: record.rosterStatus,
    payment: record.payment,
    joined: record.joined,
    teacher: record.teacher,
    course: record.course,
    needsAttention: record.needsAttention,
    source: record.source,
    parent: record.parent,
    contact: record.contact,
    whatsapp: record.whatsapp,
    email: record.email,
    country: record.country,
    gender: record.gender,
    age: record.age,
    teacherPreference: record.teacherPref,
    plan: record.plan,
    fee: record.fee,
    paymentDate: record.paymentDate,
    paymentProof: record.paymentProof,
    paymentProofLabel: record.paymentProofLabel,
    zoom: record.zoom,
    link: record.link,
    webAccount: record.webAccount,
    roll: record.roll,
    notes: record.notes,
    sourceLeadId: record.sourceLeadId,
    sourceDemoId: record.sourceDemoId,
    leadDate: record.leadDate,
    latestDemoOutcome: record.latestDemoOutcome,
  });

  if (record.rosterStatus !== 'Enrolled') continue;

  const stuSlots = slotsByStudentId[personId] || slotsByStudentNorm[norm(name)] || [];
  const activeOrReviewSlots = stuSlots.filter((sl) => sl.status !== 'Closed' && sl.status !== 'Paused');

  const days = [...new Set(activeOrReviewSlots.map((sl) => sl.weekday).filter(Boolean))]
    .sort((a, b) => DAY_ORDER.indexOf(a) - DAY_ORDER.indexOf(b))
    .join(', ');

  const timedSlot = activeOrReviewSlots.find((sl) => sl.time);
  const time = timedSlot?.time || intakeExtra.time || '';
  const payment = /paid/i.test(record.paymentRaw)
    ? 'Paid'
    : /refus|free/i.test(record.paymentRaw)
      ? 'Free'
      : 'Due';

  students.push({
    id: personId,
    name,
    course: record.course,
    teacher: record.teacher,
    joined: record.joined,
    status: 'Enrolled',
    contact: record.contact,
    whatsapp: record.whatsapp,
    email: record.email,
    parent: record.parent,
    country: record.country,
    gender: record.gender,
    age: record.age,
    plan: record.plan,
    fee: record.fee,
    payment,
    paymentDate: record.paymentDate,
    paymentProof: record.paymentProof,
    paymentProofLabel: record.paymentProofLabel,
    days: days || (intakeExtra.days && !/unknown/i.test(intakeExtra.days) ? intakeExtra.days : '') || record.plan,
    time,
    zoom: record.zoom,
    link: record.link,
    webAccount: record.webAccount,
    roll: record.roll,
    notes: record.notes,
    needsAttention: record.needsAttention,
    sourceLeadId: record.sourceLeadId,
    sourceDemoId: record.sourceDemoId,
  });
}

const studentById = Object.fromEntries(students.map((s) => [s.id, s]));
const studentByNorm = Object.fromEntries(students.map((s) => [norm(s.name), s]));

// ---------- 5. Leads ----------
const leadRows = sections['Leads'] || [];
const leads = [];
for (let i = 1; i < leadRows.length; i++) {
  const r = leadRows[i];
  const id = clean(r[0]);
  const name = clean(r[1]);
  if (!id || !name) continue;
  const enr = enrollmentByLeadId[id];
  const rawSt = clean(r[10]).toLowerCase();
  const status = rawSt.includes('convert')
    ? 'Converted'
    : rawSt.includes('lost') || rawSt.includes('not interest')
      ? 'Not Interested'
      : rawSt.includes('demo')
        ? 'Demo Booked'
        : rawSt.includes('contact')
          ? 'Contacted'
          : 'New';

  leads.push({
    id,
    name,
    gender: clean(r[2]),
    age: clean(r[3]),
    contact: clean(r[4]),
    whatsapp: clean(r[5]),
    email: clean(r[6]),
    course: clean(r[7]),
    source: clean(r[8]) || 'Demo Form',
    demoId: enr?.sourceDemoId || clean(r[9]),
    personId: enr?.personId || '',
    status,
    teacher: fixTeacher(r[11]),
    created: parseDate(r[13]),
    notes: clean(r[12]),
  });
}

// ---------- 6. Demos ----------
const demoRows = sections['Demos'] || [];
const demos = [];
for (let i = 3; i < demoRows.length; i++) {
  const r = demoRows[i];
  const id = clean(r[0]);
  const name = clean(r[1]);
  if (!id || !name) continue;
  const enr = enrollmentByDemoId[id];
  const isEnrolled = enr?.rosterStatus === 'Enrolled';
  const time = parseTime(r[3]);
  const end = parseTime(r[4]) || (time ? addMinutes(time, 30) : '');

  const rawConfirmed = clean(r[17]);
  const rawT1 = clean(r[11]);
  const rawT2 = clean(r[13]);
  const rawT3 = clean(r[15]);

  let teacher = fixTeacher(rawConfirmed);
  let backup1 = fixTeacher(rawT1);
  let backup2 = fixTeacher(rawT2);
  let backup3 = fixTeacher(rawT3);
  let response1 = clean(r[12]);
  let response2 = clean(r[14]);
  let response3 = clean(r[16]);

  const extraNotes = [];
  if (rawConfirmed && !teacher) extraNotes.push(rawConfirmed);
  if (rawT3 && /not joined|lost/i.test(rawT3)) {
    backup3 = '';
    extraNotes.push(rawT3);
  }

  // If teacher wasn't put in Confirmed column yet and only Teacher 1 was set on a past/done demo, treat Teacher 1 as teacher for past records
  if (!teacher && backup1 && clean(r[18]) !== 'Scheduled') {
    teacher = backup1;
  } else if (!teacher && backup1 && !response1) {
    teacher = backup1;
  }

  let status = clean(r[18]);
  if (!status) status = isEnrolled ? 'Done' : 'Scheduled';
  if (isEnrolled && status === 'Done') status = 'Done';

  const enrollRaw = clean(r[19]);
  const enrollment = isEnrolled
    ? 'Enrolled'
    : /enrolled/i.test(enrollRaw)
      ? 'Enrolled'
      : /not enrolled/i.test(enrollRaw) || status === 'Not joining'
        ? 'Not enrolled'
        : 'Pending';

  const payRaw = clean(r[20]) || (isEnrolled ? enr.paymentRaw : '');
  const payment = /paid/i.test(payRaw) ? 'Paid' : /due|refus/i.test(payRaw) ? 'Due' : 'Pending';

  const notesCombined = [clean(r[23]), ...extraNotes].filter(Boolean).join(' · ');
  const sheetViewCategory = clean(r[27]);
  const viewCategory =
    status === 'Cancelled'
      ? 'Cancelled'
      : enrollment === 'Enrolled'
        ? 'Enrolled'
        : ['Pending', 'Past', 'Enrolled', 'Cancelled'].includes(sheetViewCategory)
          ? sheetViewCategory
          : 'Past';

  demos.push({
    id,
    name,
    date: parseDate(r[2]),
    time,
    end,
    contact: clean(r[5]),
    whatsapp: clean(r[6]),
    age: clean(r[7]),
    parent: clean(r[8]),
    teacherPreference: clean(r[9]),
    course: clean(r[10]),
    teacher,
    backup1,
    response1: response1 || (backup1 && teacher === backup1 ? 'Confirmed' : backup1 ? 'Awaiting reply' : ''),
    backup2,
    response2,
    backup3,
    response3,
    status,
    enrollment,
    payment,
    followup: parseDate(r[21]),
    source: clean(r[22]) || 'Whatsapp',
    notes: notesCombined,
    handoffStatus: clean(r[24]),
    viewCategory,
  });
}

// ---------- 7. Sessions merged with Attendance Checklist ----------
const attendanceRows = sections['Attendance'] || [];
const attByKey = {};
for (let i = 19; i < attendanceRows.length; i++) {
  const r = attendanceRows[i];
  const date = parseDate(r[0]);
  const stuName = clean(r[4]);
  if (!date || !stuName || stuName === 'Student') continue;
  attByKey[`${date}|${norm(stuName)}`] = {
    bookingId: clean(r[2]),
    studentPresent: clean(r[6]) === 'TRUE',
    studentExcused: clean(r[7]) === 'TRUE',
    teacherHeld: clean(r[8]) === 'TRUE',
    reviewed: clean(r[9]) === 'TRUE',
    notes: clean(r[10]),
    checkStatus: clean(r[11]),
  };
}

const sessionRows = sections['Sessions'] || [];
const sessions = [];
for (let i = 3; i < sessionRows.length; i++) {
  const r = sessionRows[i];
  const stuName = clean(r[0]);
  const type = clean(r[3]);
  const date = parseDate(r[2]);
  if (!stuName || !date || type !== 'Class') continue;

  const learnerSel = clean(r[1]);
  const idMatch = learnerSel.match(/^(P-\d+)/i);
  const stu = (idMatch && studentById[idMatch[1].toUpperCase()]) || studentByNorm[norm(stuName)];
  const slotId = clean(r[7]);
  const time = parseTime(r[14]) || parseTime(r[4]);
  const end = parseTime(r[15]) || parseTime(r[5]) || (time ? addMinutes(time, 30) : '');
  const teacher = fixTeacher(r[13] || r[6]);
  const att = attByKey[`${date}|${norm(stuName)}`];

  let studentMark = '';
  let teacherMark = '';
  let reviewed = false;

  if (att) {
    if (att.studentPresent) studentMark = 'Present';
    else if (att.studentExcused) studentMark = 'Excused';
    if (att.teacherHeld) teacherMark = 'Present';
    reviewed = att.reviewed;
    if (reviewed && !studentMark && att.checkStatus === 'OK') studentMark = 'Absent';
    if (reviewed && !teacherMark && att.checkStatus === 'OK') teacherMark = 'Absent';
  }
  if (!studentMark && clean(r[9]) === 'TRUE') studentMark = 'Present';
  if (!teacherMark && clean(r[9]) === 'TRUE') teacherMark = 'Present';
  if (!studentMark && ['Present', 'Absent', 'Excused'].includes(clean(r[19]))) studentMark = clean(r[19]);
  if (!teacherMark && ['Present', 'Absent', 'Excused'].includes(clean(r[20]))) teacherMark = clean(r[20]);

  const status = studentMark || teacherMark ? 'Recorded' : 'Pending';

  sessions.push({
    id: `S-${date.replaceAll('-', '')}-${slotId || String(sessions.length + 1).padStart(3, '0')}`,
    student: stu?.id || (idMatch ? idMatch[1].toUpperCase() : ''),
    name: stu?.name || stuName,
    type: 'Class',
    date,
    time,
    end,
    duration: durationBetween(time, end),
    slotId,
    teacher,
    status,
    studentMark,
    teacherMark,
    reviewed,
    bookingCheck: clean(r[12]),
    bookingReadiness: clean(r[22]),
    cancelled: clean(r[16]) === 'TRUE',
    notes: clean(r[18]) || att?.notes || '',
  });
}

// ---------- 8. Zoom Accounts (NEVER include Password!) ----------
const zoomRows = sections['Zoom Accounts'] || [];
const zoom = [];
for (let i = 1; i < zoomRows.length; i++) {
  const r = zoomRows[i];
  const type = clean(r[0]);
  const email = clean(r[1]);
  if (!email) continue;
  const rawAssigned = clean(r[3]);
  // Match canonical teacher/student name where clear
  let person = rawAssigned;
  if (type === 'Teacher') {
    const matchedTeacher = teachers.find(
      (t) => normalizeEqual(t.zoom, email) || norm(rawAssigned).includes(norm(t.name))
    );
    if (matchedTeacher) person = matchedTeacher.name;
  } else if (type === 'Student') {
    const matchedStu = students.find((s) => normalizeEqual(s.zoom, email));
    if (matchedStu) person = matchedStu.name;
  }
  zoom.push({
    id: email,
    type: type || 'Student',
    person,
    source: clean(r[4]),
    meeting: clean(r[5]),
    status: person ? 'Assigned' : clean(r[6]) || 'Available',
    notes: clean(r[7]),
  });
}

function normalizeEqual(a, b) {
  return Boolean(a && b && norm(a) === norm(b));
}

// ---------- 9. Operational Tasks (Real pending actions extracted from the sheet) ----------
const tasks = [
  {
    id: 'T-001',
    title: 'Verify Month-1 payment proofs for 4 enrolled students',
    category: 'Payment',
    priority: 'Urgent',
    status: 'In Progress',
    dueDate: '2026-12-11',
    dueTime: '18:00',
    assignee: 'Admin',
    linkedTable: 'students',
    linkedId: 'P-0001',
    linkedName: 'Muhammad bin Noman, Lisa ahmed, Ayesha Hurrain, Samiul Islam Ridwan',
    notes: 'Ayesha Hurrain & Samiul submitted WhatsApp payment proof screenshots in Enrolled classes; Muhammad & Lisa still have no proof uploaded.',
    checklist: [
      { id: 'c1', text: 'Verify Ayesha Hurrain (P-0003) WhatsApp proof & mark Paid', done: false },
      { id: 'c2', text: 'Verify Samiul Islam Ridwan (P-0006) WhatsApp proof & mark Paid', done: false },
      { id: 'c3', text: 'Request Month-1 fee proof from Lisa ahmed (P-0002)', done: false },
      { id: 'c4', text: 'Request Month-1 fee proof from Muhammad bin Noman (P-0001)', done: false },
    ],
  },
  {
    id: 'T-002',
    title: 'Confirm Humaira Nadeem vs Humaira Iqbal for Raful Khan & Abdul Jabbar',
    category: 'Timetable',
    priority: 'Urgent',
    status: 'To Do',
    dueDate: '2026-12-11',
    dueTime: '16:30',
    assignee: 'Admin',
    linkedTable: 'students',
    linkedId: 'P-0004',
    linkedName: 'Raful Khan',
    notes: 'Enrollment & Weekly Timetable notes flag two Humaira teacher records ("Teacher Humaira"). Confirm whether Humaira Nadeem or Humaira Iqbal teaches Raful Khan (P-0004) and Abdul Jabbar (P-0015).',
    checklist: [
      { id: 'c1', text: 'Confirm class teacher for Raful Khan (P-0004)', done: false },
      { id: 'c2', text: 'Confirm class teacher for Abdul Jabbar (P-0015)', done: false },
    ],
  },
  {
    id: 'T-003',
    title: 'Assign teacher & weekly timetable for Muhammad bin Noman',
    category: 'Enrollment',
    priority: 'High',
    status: 'To Do',
    dueDate: '2026-12-11',
    dueTime: '19:00',
    assignee: 'Admin',
    linkedTable: 'students',
    linkedId: 'P-0001',
    linkedName: 'Muhammad bin Noman',
    notes: 'Joined 28 Sep 2026 (Manzil e huroof, 3 days/week plan). Account notes mention Teacher Humaira Kasim — assign teacher and active weekly slots.',
    checklist: [],
  },
  {
    id: 'T-004',
    title: 'Assign confirmed teacher for upcoming demo DUA (Mon 14 Dec, 2:00 PM PKT)',
    category: 'Demo Follow-up',
    priority: 'High',
    status: 'To Do',
    dueDate: '2026-12-13',
    dueTime: '20:00',
    assignee: 'Admin',
    linkedTable: 'demos',
    linkedId: 'D-036',
    linkedName: 'DUA',
    notes: 'Qaida trial demo scheduled for Mon 14 Dec 2026 at 2:00 PM PKT (92 314 8171248). No backup or confirmed teacher assigned yet.',
    checklist: [
      { id: 'c1', text: 'Check Female Qaida teachers free at 2:00 PM PKT Monday', done: false },
      { id: 'c2', text: 'Confirm teacher & share Zoom link with student', done: false },
    ],
  },
  {
    id: 'T-005',
    title: 'Re-book demo for Dr. Maria (2 kids) — not satisfied with first demo',
    category: 'Demo Follow-up',
    priority: 'High',
    status: 'Waiting',
    dueDate: '2026-12-12',
    dueTime: '15:00',
    assignee: 'Admin',
    linkedTable: 'demos',
    linkedId: 'D-035',
    linkedName: '2 kids',
    notes: 'Parent Dr. Maria (0335-2412812) requested a second demo after D-035. Humaira Iqbal listed as Teacher 2 backup.',
    checklist: [],
  },
  {
    id: 'T-006',
    title: 'Follow up with UK lead Ayesha Begum (Makharij & Sifaat)',
    category: 'Demo Follow-up',
    priority: 'High',
    status: 'To Do',
    dueDate: '2026-12-12',
    dueTime: '21:00',
    assignee: 'Fatima Ubaid',
    linkedTable: 'demos',
    linkedId: 'D-037',
    linkedName: 'Ayesha Begum',
    notes: 'England Demo (+447722328156), 5:00 PM UK time (10:00 PM PKT). Did not respond on Dec 10; confirm Fatima Ubaid or assign backup English-speaking teacher.',
    checklist: [],
  },
  {
    id: 'T-007',
    title: 'Confirm Tashfeen Mon–Fri 9:00 PM PKT slots & check siblings Shailene & Mahnoor',
    category: 'Timetable',
    priority: 'High',
    status: 'In Progress',
    dueDate: '2026-12-12',
    dueTime: '17:00',
    assignee: 'Sumaira Shahid',
    linkedTable: 'students',
    linkedId: 'P-0026',
    linkedName: 'Tashfeen',
    notes: 'Slots W-028..W-032 are marked Review ("Mon-Fri 9:00 PM PKT Unconfirmed"). Also follow up on sibling demos D-027 (Shailene) & D-028 (Mahnoor).',
    checklist: [
      { id: 'c1', text: 'Confirm Mon–Fri 9:00 PM PKT permanently with parent', done: false },
      { id: 'c2', text: 'Approve W-028..W-032 from Review to Active', done: false },
      { id: 'c3', text: 'Check enrollment status of siblings Shailene & Mahnoor', done: false },
    ],
  },
  {
    id: 'T-008',
    title: 'Reconcile Rahib Sahib (Yasmeen) 4 slots vs 2-day enrollment plan',
    category: 'Timetable',
    priority: 'High',
    status: 'To Do',
    dueDate: '2026-12-12',
    dueTime: '14:00',
    assignee: 'Zara Alvi',
    linkedTable: 'students',
    linkedId: 'P-0008',
    linkedName: 'Rahib Sahib (Yasmeen)',
    notes: 'Weekly Timetable has Mon–Thu 11:00 AM PKT (W-018..W-021, Review) while plan states "2 days a week". Confirm which 2 weekdays are active.',
    checklist: [],
  },
  {
    id: 'T-009',
    title: 'Set start times for Lisa ahmed & Raful Khan Review slots (W-001..W-004)',
    category: 'Timetable',
    priority: 'Medium',
    status: 'To Do',
    dueDate: '2026-12-13',
    dueTime: '16:00',
    assignee: 'Fatima Ubaid',
    linkedTable: 'students',
    linkedId: 'P-0002',
    linkedName: 'Lisa ahmed',
    notes: 'W-001/W-002 (Raful Khan) and W-003/W-004 (Lisa ahmed) have blank Start PKT times and Review status.',
    checklist: [],
  },
  {
    id: 'T-010',
    title: 'Confirm Malika 5th weekly class day & resolve Dec 2 overlap',
    category: 'Timetable',
    priority: 'Medium',
    status: 'To Do',
    dueDate: '2026-12-13',
    dueTime: '18:00',
    assignee: 'Zaina',
    linkedTable: 'students',
    linkedId: 'P-0005',
    linkedName: 'Malika',
    notes: 'Weekly Timetable lists 4 days (Mon/Wed/Fri/Sat 9:00 PM) while Enrollment plan says 5 days/week.',
    checklist: [],
  },
  {
    id: 'T-011',
    title: 'Finalize Atif Manzoor Dec 9 review tick & clear Dec 1–10 pending attendance',
    category: 'Attendance',
    priority: 'Medium',
    status: 'To Do',
    dueDate: '2026-12-11',
    dueTime: '22:00',
    assignee: 'Admin',
    linkedTable: 'sessions',
    linkedId: '',
    linkedName: 'Atif Manzoor',
    notes: 'Attendance B-016 (Wed 09 Dec) has Student Present & Teacher Held ticked, awaiting Reviewed ✓. Also mark overdue Dec 1–10 sessions for Ayesha Hurrain, Malika & Samiul.',
    checklist: [
      { id: 'c1', text: 'Tick Reviewed on Atif Manzoor Wed 09 Dec session', done: false },
      { id: 'c2', text: 'Verify Dec 1–10 attendance for Ayesha Hurrain & Malika with Zaina', done: false },
    ],
  },
  {
    id: 'T-012',
    title: 'Call Ali Raza (D-029) for fee payment & class schedule',
    category: 'Payment',
    priority: 'High',
    status: 'To Do',
    dueDate: '2026-12-11',
    dueTime: '17:30',
    assignee: 'Humaira Iqbal',
    linkedTable: 'demos',
    linkedId: 'D-029',
    linkedName: 'Ali Raza',
    notes: 'Demo done Dec 8 with Humaira Iqbal; lead note says "Call for payment tomorrow, Pending" (0312-4545726).',
    checklist: [],
  },
  {
    id: 'T-013',
    title: 'Follow up with converted demo leads: M. Ramzan, Fuzail & Alizay',
    category: 'Enrollment',
    priority: 'Medium',
    status: 'Waiting',
    dueDate: '2026-12-13',
    dueTime: '15:00',
    assignee: 'Admin',
    linkedTable: 'demos',
    linkedId: 'D-016',
    linkedName: 'M. Ramzan',
    notes: 'M. Ramzan (Mon/Fri 7 PM), Fuzail (Mon–Thu), and Alizay completed demos and are marked Converted in Leads but pending enrollment.',
    checklist: [
      { id: 'c1', text: 'Confirm M. Ramzan (0347-0404347) Mon & Fri 7 PM enrollment', done: false },
      { id: 'c2', text: 'Confirm Fuzail (3070685584) Mon–Thu schedule with Zaina', done: false },
      { id: 'c3', text: 'Follow up with Alizay (0336-2067637) for joining date', done: false },
    ],
  },
  {
    id: 'T-014',
    title: 'Schedule Jan 2027 onboarding for Abdullah Sarfaraz & Jannat Fatima',
    category: 'Demo Follow-up',
    priority: 'Low',
    status: 'Waiting',
    dueDate: '2026-12-28',
    dueTime: '18:00',
    assignee: 'Sumaira Shahid',
    linkedTable: 'demos',
    linkedId: 'D-021',
    linkedName: 'Abdullah Sarfaraz',
    notes: 'Both children (ages 3 & 4, parent phone 0313-2868894) want to join in January 2027 with an English-speaking teacher.',
    checklist: [],
  },
  {
    id: 'T-015',
    title: 'Reconnect with Hayam Khan (network issue) & no-response demos',
    category: 'Demo Follow-up',
    priority: 'Medium',
    status: 'To Do',
    dueDate: '2026-12-12',
    dueTime: '16:00',
    assignee: 'Admin',
    linkedTable: 'demos',
    linkedId: 'D-034',
    linkedName: 'Hayam Khan',
    notes: 'D-034 Hayam Khan had network issues & wants to rejoin. Also check D-023/D-024 (Ayesha & Meerub), D-032 (Bisma), D-033 (Ikram Ullah).',
    checklist: [],
  },
  {
    id: 'T-016',
    title: 'Audit shared Zoom/Web accounts (student001 & student005)',
    category: 'Zoom & Setup',
    priority: 'Low',
    status: 'To Do',
    dueDate: '2026-12-15',
    dueTime: '14:00',
    assignee: 'Admin',
    linkedTable: 'zoom',
    linkedId: 'student001@sybhedayat.com',
    linkedName: 'student001@sybhedayat.com',
    notes: 'Enrollment P-0037 flags verifying Student Muhammad identity for student001; Accounts tab shows student005 web account listed for both Samiul & Rahib.',
    checklist: [],
  },
];

// ---------- 10. Academy Events & Calendar Milestones ----------
const events = [
  {
    id: 'E-001',
    title: 'Weekly Academy Operations & Teacher Sync',
    category: 'Teacher Meeting',
    date: '2026-12-11',
    time: '17:00',
    end: '17:45',
    allDay: false,
    status: 'Confirmed',
    teacher: '',
    student: '',
    location: 'Zoom Admin Room',
    link: '',
    attendees: 'Admin, Sumaira Shahid, Zaina, Humaira Iqbal, Fatima Ubaid',
    notes: 'Review weekly slot conflicts, Review-status timetables, and Dec 1–10 attendance completion.',
  },
  {
    id: 'E-002',
    title: 'December Attendance Audit & Review Checkpoint',
    category: 'Academy Event',
    date: '2026-12-12',
    time: '18:00',
    end: '18:30',
    allDay: false,
    status: 'Scheduled',
    teacher: '',
    student: '',
    location: 'Academy Desk',
    link: '',
    attendees: 'Admin, Attendance Team',
    notes: 'Clear overdue attendance marks and verify Reviewed ✓ status across all December sessions.',
  },
  {
    id: 'E-003',
    title: 'Month-1 Fee Reconciliation & Proof Verification',
    category: 'Fee Milestone',
    date: '2026-12-13',
    time: '15:00',
    end: '16:00',
    allDay: false,
    status: 'Scheduled',
    teacher: '',
    student: 'Ayesha Hurrain',
    location: 'Finance Desk',
    link: '',
    attendees: 'Admin',
    notes: 'Verify Drive payment proofs for Ayesha Hurrain, Samiul Islam Ridwan, and follow up on pending invoices.',
  },
  {
    id: 'E-004',
    title: 'DUA Demo Preparation & Teacher Briefing',
    category: 'Follow-up',
    date: '2026-12-14',
    time: '13:30',
    end: '14:00',
    allDay: false,
    status: 'Scheduled',
    teacher: '',
    student: 'DUA',
    location: 'Zoom',
    link: '',
    attendees: 'Admin, Assigned Demo Teacher',
    notes: 'Pre-demo readiness check 30 minutes before D-036 (2:00 PM PKT Qaida demo).',
  },
  {
    id: 'E-005',
    title: 'Dr. Maria (2 Kids) Re-Demo Consultation Call',
    category: 'Parent Meeting',
    date: '2026-12-14',
    time: '16:00',
    end: '16:30',
    allDay: false,
    status: 'Scheduled',
    teacher: 'Humaira Iqbal',
    student: '2 kids',
    location: 'WhatsApp / Zoom',
    link: '',
    attendees: 'Admin, Dr. Maria, Humaira Iqbal',
    notes: 'Coordinate second demo session with Humaira Iqbal for 2 kids (D-035).',
  },
  {
    id: 'E-006',
    title: 'Tashfeen & Siblings Schedule Finalization Call',
    category: 'Parent Meeting',
    date: '2026-12-15',
    time: '20:00',
    end: '20:30',
    allDay: false,
    status: 'Scheduled',
    teacher: 'Sumaira Shahid',
    student: 'Tashfeen',
    location: 'WhatsApp Call',
    link: '',
    attendees: 'Admin, Sumaira Shahid, Parent',
    notes: 'Lock in Tashfeen Mon–Fri 9:00 PM PKT slots and confirm Shailene & Mahnoor demo times.',
  },
  {
    id: 'E-007',
    title: 'UK & International Student Slot Alignment (GMT/PKT)',
    category: 'Teacher Meeting',
    date: '2026-12-16',
    time: '21:00',
    end: '21:45',
    allDay: false,
    status: 'Scheduled',
    teacher: 'Fatima Ubaid',
    student: 'Ayesha Begum',
    location: 'Zoom',
    link: '',
    attendees: 'Admin, Fatima Ubaid, Humaira Iqbal',
    notes: 'Review UK evening availability (5:00 PM GMT / 10:00 PM PKT) for Ayesha Begum and Lisa ahmed.',
  },
  {
    id: 'E-008',
    title: 'Tajweed & Qaida Curriculum Quality Huddle',
    category: 'Teacher Meeting',
    date: '2026-12-18',
    time: '17:30',
    end: '18:15',
    allDay: false,
    status: 'Scheduled',
    teacher: 'Zaina',
    student: '',
    location: 'Zoom',
    link: '',
    attendees: 'All Active Teachers',
    notes: 'Monthly Tajweed & Qaida pacing review and student progress check.',
  },
  {
    id: 'E-009',
    title: 'December Month-End Attendance & Fee Close',
    category: 'Fee Milestone',
    date: '2026-12-30',
    time: '18:00',
    end: '19:00',
    allDay: false,
    status: 'Scheduled',
    teacher: '',
    student: '',
    location: 'Academy Desk',
    link: '',
    attendees: 'Admin',
    notes: 'Finalize all December 2026 attendance logs and generate January renewal invoices.',
  },
  {
    id: 'E-010',
    title: 'January 2027 Intake Orientation (Abdullah & Jannat)',
    category: 'Orientation',
    date: '2027-01-02',
    time: '18:00',
    end: '18:45',
    allDay: false,
    status: 'Scheduled',
    teacher: 'Sumaira Shahid',
    student: 'Abdullah Sarfaraz',
    location: 'Zoom',
    link: '',
    attendees: 'Admin, Sumaira Shahid, Parent (0313-2868894)',
    notes: 'Onboard Abdullah Sarfaraz & Jannat Fatima for January 2027 start (D-021 & D-022).',
  },
];

const seed = {
  version: 5,
  intake,
  students,
  demos,
  leads,
  teachers,
  sessions,
  slots,
  zoom,
  tasks,
  events,
  users: [
    {
      id: 'USR-001',
      name: 'Admin',
      email: 'sybhedayat.teachers@gmail.com',
      role: 'Admin',
      status: 'Active',
    },
  ],
};

const header = `// Auto-generated from SYB Hedayat Academy Management System Google Sheet (v5).
// Re-run scripts/build-seed-from-gsheet.cjs to update. Timings are 24-hour HH:MM PKT (GMT+5).
`;
fs.writeFileSync('src/seedData.js', header + 'export const seed = ' + JSON.stringify(seed, null, 1) + ';\n');

console.log(
  JSON.stringify(
    {
      version: seed.version,
      intake: intake.length,
      students: students.length,
      demos: demos.length,
      leads: leads.length,
      teachers: teachers.length,
      slots: slots.length,
      sessions: sessions.length,
      zoom: zoom.length,
      tasks: tasks.length,
      events: events.length,
      markedSessions: sessions.filter((s) => s.studentMark || s.teacherMark).length,
      reviewedSessions: sessions.filter((s) => s.reviewed).length,
    },
    null,
    2
  )
);
