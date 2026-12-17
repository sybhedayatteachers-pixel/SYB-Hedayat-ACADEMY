import { fmtFee, fmtMoney, parseMoneyAmount, pktClock, prettyDate } from './constants.js';

const escapeHtml = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const isEmpty = (v) => v === undefined || v === null || String(v).trim() === '';

const LABELS = {
  date: 'Demo date',
  contact: 'Contact',
  whatsapp: 'WhatsApp',
  email: 'Email',
  age: 'Age',
  parent: 'Parent / guardian',
  course: 'Course',
  teacherPreference: 'Teacher preference',
  teacher: 'Confirmed teacher',
  status: 'Demo status',
  enrollment: 'Enrollment',
  payment: 'Payment',
  fee: 'Agreed fee',
  paymentAmount: 'Amount paid',
  plan: 'Classes per week',
  days: 'Preferred days',
  followup: 'Follow-up date',
  source: 'Source',
  relatedTo: 'Related student',
  relationType: 'Relation',
  studyTogether: 'Study together',
  relationNotes: 'Relation notes',
  notes: 'Notes',
};

const FIELD_ORDER = [
  'date',
  'contact',
  'whatsapp',
  'email',
  'age',
  'parent',
  'course',
  'teacherPreference',
  'teacher',
  'status',
  'enrollment',
  'payment',
  'fee',
  'paymentAmount',
  'plan',
  'days',
  'followup',
  'source',
  'relatedTo',
  'relationType',
  'studyTogether',
  'relationNotes',
  'notes',
];

function formatValue(key, value, row) {
  if (key === 'date' || key === 'followup') return prettyDate(value);
  if (key === 'fee') return fmtFee(value, row);
  if (key === 'paymentAmount' && parseMoneyAmount(value).numeric != null) {
    return fmtMoney(value, row);
  }
  return String(value).trim();
}

function backupEntries(row) {
  const entries = [];
  for (let n = 1; n <= 3; n += 1) {
    const teacher = row[`backup${n}`];
    const response = row[`response${n}`];
    if (isEmpty(teacher) && isEmpty(response)) continue;
    const name = isEmpty(teacher) ? 'Not assigned' : String(teacher).trim();
    entries.push({
      label: `Teacher ${n}`,
      value: isEmpty(response) ? name : `${name} (${String(response).trim()})`,
    });
  }
  return entries;
}

function buildEntries(row) {
  const entries = [];
  const start = pktClock(row.time);
  const end = pktClock(row.end);
  const timeEntry = start
    ? { label: 'Time', value: end ? `${start} – ${end} PKT` : `${start} PKT` }
    : end
      ? { label: 'Time', value: `${end} PKT` }
      : null;

  let timeAdded = false;
  let backupsAdded = false;
  for (const key of FIELD_ORDER) {
    if (key === 'status' && !backupsAdded) {
      entries.push(...backupEntries(row));
      backupsAdded = true;
    }
    const value = row[key];
    if (isEmpty(value)) continue;
    if (key === 'studyTogether' && (value === false || value === 'No')) continue;
    const formatted = formatValue(key, value, row);
    if (isEmpty(formatted)) continue;
    entries.push({
      label: LABELS[key] || key,
      value: key === 'studyTogether' ? 'Yes' : formatted,
    });
    if (key === 'date' && timeEntry) {
      entries.push(timeEntry);
      timeAdded = true;
    }
  }
  if (!backupsAdded) entries.push(...backupEntries(row));
  if (timeEntry && !timeAdded) entries.unshift(timeEntry);

  return entries;
}

export function buildDemoShareContent(row = {}) {
  const name = String(row.name || 'Demo').trim();
  const entries = buildEntries(row);

  const plainLines = ['*DEMO BOOKING*', `*Student:* ${name}`, ''];
  for (const entry of entries) {
    const value = String(entry.value).replace(/\r\n/g, '\n');
    const [first, ...rest] = value.split('\n');
    plainLines.push(`*${entry.label}:* ${first}`);
    for (const line of rest) plainLines.push(line);
  }

  const htmlEntries = entries
    .map(
      (entry) =>
        `<p style="margin:0 0 6px;line-height:1.55;color:#1c2723;"><strong style="color:#174d3f;">${escapeHtml(
          entry.label
        )}:</strong> ${escapeHtml(entry.value).replace(/\n/g, '<br />')}</p>`
    )
    .join('');

  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#1c2723;">
<h2 style="margin:0 0 2px;font-size:17px;color:#174d3f;">Demo Booking</h2>
<p style="margin:0 0 12px;font-size:15px;font-weight:700;color:#1c2723;">${escapeHtml(name)}</p>
${htmlEntries}
</div>`;

  return { plain: plainLines.join('\n').trim(), html };
}
