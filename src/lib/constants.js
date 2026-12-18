import {
  BookOpen,
  CalendarDays,
  CalendarRange,
  CheckSquare,
  ClipboardList,
  GraduationCap,
  ListChecks,
  Shield,
  Users,
  Video,
} from 'lucide-react';
import { seed } from '../seedData.js';

const envList = (value) =>
  String(value || '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

const env = import.meta.env || {};

const DEFAULT_ZENMUX_MODELS = [
  'meta/muse-ember-1.1',
  'inclusionai/lingsante-3.1-air-vl',
  'sapiens-ai/agnes-2.5-flash',
  'dots-studio/dots3-note-prev',
  'z-ai/glm-4.7-flash-free',
  'z-ai/glm-4.6v-flash-free',
];

const configuredModels = envList(env.VITE_ZENMUX_MODELS || env.VITE_ZENMUX_MODEL);

export const CONFIG = {
  supabaseUrl: env.VITE_SUPABASE_URL || '',
  supabaseAnonKey: env.VITE_SUPABASE_ANON_KEY || '',
  zenmuxKey: env.VITE_ZENMUX_API_KEY || '',
  zenmuxBase: env.VITE_ZENMUX_BASE_URL || 'https://zenmux.ai/api/v1',
  zenmuxModels: [
    ...new Set(configuredModels.length ? configuredModels : DEFAULT_ZENMUX_MODELS),
  ],
};

export const DATA_VERSION = seed.version || 5;
export const ENTITY_KEYS = [
  'intake',
  'students',
  'demos',
  'leads',
  'teachers',
  'sessions',
  'slots',
  'zoom',
  'tasks',
  'events',
  'users',
];
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const TASK_CATEGORIES = [
  'Enrollment',
  'Demo Follow-up',
  'Payment',
  'Timetable',
  'Attendance',
  'Zoom & Setup',
  'Operations',
];
export const TASK_PRIORITIES = ['Urgent', 'High', 'Medium', 'Low'];
export const TASK_STATUSES = ['To Do', 'In Progress', 'Waiting', 'Done'];

export const EVENT_CATEGORIES = [
  'Academy Event',
  'Teacher Meeting',
  'Parent Meeting',
  'Fee Milestone',
  'Orientation',
  'Follow-up',
  'Holiday',
];
export const EVENT_STATUSES = ['Scheduled', 'Confirmed', 'Completed', 'Cancelled'];

export const ACADEMY_FEE_PLANS = [
  { daysPerWeek: 2, label: '2 days a week', fee: '3000', formatted: '3,000 PKR/month' },
  { daysPerWeek: 3, label: '3 days a week', fee: '4000', formatted: '4,000 PKR/month' },
  { daysPerWeek: 4, label: '4 days a week', fee: '5000', formatted: '5,000 PKR/month' },
  { daysPerWeek: 5, label: '5 days a week', fee: '6000', formatted: '6,000 PKR/month' },
];

export const ACADEMY_PAYMENT_DETAILS = {
  academyName: 'SYB Hedayat Academy',
  bankName: 'HBL (Habib Bank Limited)',
  accountTitle: 'Shaheryaar',
  accountNumber: '53117000249203',
  iban: 'PK53HABB0053117000249203',
  branch: 'IBB LAKE CITY BR, LHR',
  qrImagePath: '/hbl-qr.png',
};

// ---------------------------------------------------------------------------
// Multi-currency fees & payments
//
// Every student/demo/intake record carries its own `currency` code (PKR by
// default) for its `fee` and `paymentAmount`, plus an optional manual
// `fxRateToPKR` (how many PKR one foreign unit was worth when paid, e.g.
// 340 for GBP) so the PKR equivalent can be shown without ever re-pricing
// history at today's rate. Amounts are stored as plain numbers; typed text
// like "£30", "30 pounds" or "PKR 3,000" is parsed into amount + currency
// by parseMoneyAmount. The standard PKR fee plans only auto-fill PKR
// records — a foreign-currency fee is always the agreed local amount.
// ---------------------------------------------------------------------------

export const DEFAULT_CURRENCY = 'PKR';
export const PAYMENT_CURRENCIES = [
  { code: 'PKR', label: 'Pakistani Rupee', symbol: 'PKR' },
  { code: 'GBP', label: 'British Pound', symbol: '£' },
  { code: 'USD', label: 'US Dollar', symbol: '$' },
  { code: 'EUR', label: 'Euro', symbol: '€' },
  { code: 'AED', label: 'UAE Dirham', symbol: 'AED' },
  { code: 'SAR', label: 'Saudi Riyal', symbol: 'SAR' },
];
const CURRENCY_CODES = new Set(PAYMENT_CURRENCIES.map((c) => c.code));
const CURRENCY_DETECTORS = [
  ['GBP', /(£|\bgbp\b|british\s*pounds?|pounds?\b|sterling)/i],
  ['USD', /(\$|\busd\b|dollars?\b)/i],
  ['EUR', /(€|\beur\b|euros?\b)/i],
  ['AED', /(\baed\b|dirhams?\b)/i],
  ['SAR', /(\bsar\b|riyals?\b|saudi)/i],
  ['PKR', /(\bpkr\b|\brs\.?\b|rupees?\b|rupay)/i],
];

export function detectCurrencyFromText(text) {
  const s = String(text ?? '');
  for (const [code, re] of CURRENCY_DETECTORS) {
    if (re.test(s)) return code;
  }
  return null;
}

export function normalizeCurrency(value) {
  const s = String(value ?? '').trim();
  if (!s) return null;
  const upper = s.toUpperCase();
  if (CURRENCY_CODES.has(upper)) return upper;
  return detectCurrencyFromText(s);
}

export function currencyLabel(code) {
  const found = PAYMENT_CURRENCIES.find((c) => c.code === normalizeCurrency(code));
  return found ? found.label : String(code || DEFAULT_CURRENCY);
}

export function currencySymbol(code) {
  const found = PAYMENT_CURRENCIES.find((c) => c.code === normalizeCurrency(code));
  return found ? found.symbol : String(code || DEFAULT_CURRENCY);
}

// Splits typed money text ("£30", "30 pounds", "PKR 3,000", "5000") into a
// plain numeric amount string and the currency it names (if any).
export function parseMoneyAmount(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return { amount: '', currency: null, numeric: null };
  const m = raw.replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
  const currency = detectCurrencyFromText(raw);
  if (!m) return { amount: raw, currency, numeric: null };
  const numeric = Number(m[1]);
  return {
    amount: m[1],
    currency,
    numeric: Number.isFinite(numeric) ? numeric : null,
  };
}

export function resolveMoneyCurrency(value, recordOrCurrency) {
  const parsedCurrency = parseMoneyAmount(value).currency;
  if (recordOrCurrency && typeof recordOrCurrency === 'object') {
    return (
      parsedCurrency ||
      normalizeCurrency(recordOrCurrency.currency || recordOrCurrency.paymentCurrency) ||
      DEFAULT_CURRENCY
    );
  }
  return parsedCurrency || normalizeCurrency(recordOrCurrency) || DEFAULT_CURRENCY;
}

export function getRecordCurrency(record) {
  if (!record || typeof record !== 'object') return normalizeCurrency(record) || DEFAULT_CURRENCY;
  return (
    normalizeCurrency(record.currency || record.paymentCurrency) ||
    parseMoneyAmount(record.fee).currency ||
    parseMoneyAmount(record.paymentAmount).currency ||
    DEFAULT_CURRENCY
  );
}

export function getRecordFxRate(record) {
  if (!record || typeof record !== 'object') return null;
  if (getRecordCurrency(record) === 'PKR') return null;
  const n = Number(String(record.fxRateToPKR ?? record.exchangeRate ?? '').replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
}

const groupMoneyNumber = (n) => Number(n).toLocaleString('en-PK', { maximumFractionDigits: 2 });

// "£30", "PKR 3,000", "$40" — the amount in its own currency, never assumed PKR.
export function fmtMoney(value, recordOrCurrency) {
  const s = String(value ?? '').trim();
  if (!s) return '—';
  const parsed = parseMoneyAmount(s);
  if (parsed.numeric == null) return s;
  const currency = resolveMoneyCurrency(s, recordOrCurrency);
  const grouped = groupMoneyNumber(parsed.numeric);
  return currency === 'PKR' || currency === 'AED' || currency === 'SAR'
    ? `${currency} ${grouped}`
    : `${currencySymbol(currency)}${grouped}`;
}

export function toPkrEquivalent(value, recordOrCurrency) {
  const parsed = parseMoneyAmount(value);
  if (parsed.numeric == null) return null;
  const currency = resolveMoneyCurrency(value, recordOrCurrency);
  if (currency === 'PKR') return Math.round(parsed.numeric);
  const rate =
    recordOrCurrency && typeof recordOrCurrency === 'object' ? getRecordFxRate(recordOrCurrency) : null;
  return rate ? Math.round(parsed.numeric * rate) : null;
}

// Foreign amount plus its saved PKR equivalent, e.g. "£30 (≈ PKR 10,200)".
// Without a saved exchange rate it stays just "£30" — no rate is ever invented.
export function fmtMoneyWithPkr(value, recordOrCurrency) {
  const base = fmtMoney(value, recordOrCurrency);
  const currency = resolveMoneyCurrency(value, recordOrCurrency);
  const pkr = toPkrEquivalent(value, recordOrCurrency);
  return pkr != null && currency !== 'PKR' ? `${base} (≈ PKR ${groupMoneyNumber(pkr)})` : base;
}

// Money labels for a record's payment cell: the agreed fee when set, plus the
// amount actually paid when it differs. A foreign-currency payment can be
// saved with only `paymentAmount` (e.g. £30) while `fee` stays empty, so the
// paid amount must still be visible, and it is never duplicated when equal.
export function moneySummaryParts(record = {}) {
  const parts = [];
  if (record.fee) parts.push(fmtMoney(record.fee, record));
  const paid = parseMoneyAmount(record.paymentAmount).numeric;
  const fee = parseMoneyAmount(record.fee).numeric;
  if (paid != null && paid !== fee) parts.push(`paid ${fmtMoney(record.paymentAmount, record)}`);
  return parts;
}

// The payment screenshot / receipt link saved on a record. `paymentProof` is
// the stored field (the form's "Payment link" option); `paymentLink` is read as
// an alias so older or imported data keeps working. Only a real http(s) link is
// returned, so a plain file label never renders an eye button.
export function getPaymentLink(record) {
  if (!record || typeof record !== 'object') return '';
  const raw = String(record.paymentLink || record.paymentProof || '').trim();
  return /^https?:\/\//i.test(raw) ? raw : '';
}

export function feeForPlan(planText) {
  const s = String(planText || '').trim().toLowerCase();
  if (!s) return '';
  const m = s.match(/\b([2-5])\b/);
  if (!m) return '';
  const match = ACADEMY_FEE_PLANS.find((p) => String(p.daysPerWeek) === m[1]);
  return match ? match.fee : '';
}

export function buildPaymentShareText({
  studentName = '',
  plan = '',
  fee = '',
  currency = '',
  fxRateToPKR = '',
  includePlans = true,
  includeAccount = true,
} = {}) {
  const lines = [];
  const cleanName = String(studentName || '').trim();
  const greeting = cleanName ? `Assalamu Alaikum ${cleanName},` : 'Assalamu Alaikum,';
  lines.push(greeting);
  lines.push('');

  if (includePlans) {
    const feeCurrency =
      normalizeCurrency(currency) || parseMoneyAmount(fee).currency || DEFAULT_CURRENCY;
    const moneyRecord = { currency: feeCurrency, fxRateToPKR };
    // Standard PKR plan fees only fill PKR records — a foreign-currency
    // student always gets their own agreed amount, never a PKR tier in £.
    const matchedFee =
      String(fee || '').trim() || (feeCurrency === 'PKR' ? feeForPlan(plan) : '');
    if (plan && matchedFee) {
      lines.push(`Selected Plan (${plan}): ${fmtMoneyWithPkr(matchedFee, moneyRecord)}/month`);
      lines.push('');
    } else if (matchedFee) {
      lines.push(`Monthly Fee: ${fmtMoneyWithPkr(matchedFee, moneyRecord)}/month`);
      lines.push('');
    } else {
      lines.push(`${ACADEMY_PAYMENT_DETAILS.academyName} — Monthly Fee Plans:`);
      for (const p of ACADEMY_FEE_PLANS) {
        lines.push(`- ${p.label}: ${p.formatted}`);
      }
      lines.push('');
    }
  }

  if (includeAccount) {
    lines.push('Bank Account Details for Fee Payment:');
    lines.push(`Bank: ${ACADEMY_PAYMENT_DETAILS.bankName}`);
    lines.push(`Account Title: ${ACADEMY_PAYMENT_DETAILS.accountTitle}`);
    lines.push(`Account Number: ${ACADEMY_PAYMENT_DETAILS.accountNumber}`);
    lines.push(`IBAN: ${ACADEMY_PAYMENT_DETAILS.iban}`);
    lines.push(`Branch: ${ACADEMY_PAYMENT_DETAILS.branch}`);
    lines.push('');
    lines.push('Please share a screenshot after completing the transfer.');
  }

  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export const todayISO = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });

export function shiftDate(date, by) {
  const d = new Date(`${date || todayISO()}T12:00:00`);
  d.setDate(d.getDate() + by);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function prettyDate(x) {
  if (!x) return '—';
  const d = new Date(`${x}T12:00:00`);
  return Number.isNaN(d.getTime())
    ? x
    : d.toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' });
}

export const pad2 = (n) => String(n).padStart(2, '0');

export const timeParts = (t) => {
  const m = String(t || '').match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  return { h: +m[1] % 24, m: +m[2] };
};

export const clock12 = (h, m) => `${h % 12 || 12}:${pad2(m)} ${h >= 12 ? 'PM' : 'AM'}`;

export const pktClock = (t) => {
  const p = timeParts(t);
  return p ? clock12(p.h, p.m) : null;
};

export const gmtClock = (t) => {
  const p = timeParts(t);
  if (!p) return null;
  const mins = p.h * 60 + p.m;
  const total = (mins - 300 + 1440) % 1440;
  return {
    label: clock12(Math.floor(total / 60), total % 60),
    prevDay: mins < 300,
  };
};

export const fmtFee = (v, recordOrCurrency) => fmtMoney(v, recordOrCurrency);

export const fmtTime = (t) => {
  const p = pktClock(t);
  if (!p) return t || '—';
  const g = gmtClock(t);
  return `${p} PKT · ${g.label} GMT${g.prevDay ? ' (prev day)' : ''}`;
};

export function getGreetingPKT() {
  const hourStr = new Date().toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Karachi',
    hour: '2-digit',
    hour12: false,
  });
  const hour = Number(hourStr);
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export const normalize = (s) =>
  String(s ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

export function whatsappHref(phone, text = '') {
  let digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 7) return '';
  if (digits.startsWith('0') && digits.length === 11) {
    digits = `92${digits.slice(1)}`;
  }
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

// Timestamp + randomness: a 5-character random ID collides eventually across
// thousands of records, and a duplicate session ID makes one attendance click
// update several classes.
export const genId = (prefix) =>
  `${prefix}-${Date.now().toString(36).slice(-5).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

// Size of the shared academy document (UTF-8 bytes), for the Settings sync card.
export const jsonByteSize = (value) => {
  try {
    return new TextEncoder().encode(JSON.stringify(value ?? null)).length;
  } catch {
    return 0;
  }
};

export const formatBytes = (bytes) => {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
};

export function parseWeekdays(text) {
  const raw = String(text || '').trim();
  if (!raw) return [];
  const lower = raw.toLowerCase();
  if (/\b(daily|every\s*day|7\s*days)\b/.test(lower)) return [...WEEKDAYS];

  const found = [];
  const aliases = [
    ['Monday', /\b(mon|monday)\b/i],
    ['Tuesday', /\b(tue|tues|tuesday)\b/i],
    ['Wednesday', /\b(wed|wednesday)\b/i],
    ['Thursday', /\b(thu|thur|thurs|thursday)\b/i],
    ['Friday', /\b(fri|friday)\b/i],
    ['Saturday', /\b(sat|saturday)\b/i],
    ['Sunday', /\b(sun|sunday)\b/i],
  ];

  for (const [day, regex] of aliases) {
    if (regex.test(raw)) found.push(day);
  }
  return found;
}

export const TABLES = {
  intake: {
    title: 'Enrollment Intake',
    singular: 'enrollment',
    icon: ClipboardList,
    fields: [
      ['name', 'Name', 'text', true],
      ['route', 'Entry Route', 'select', 'Demo|Direct|Account only'],
      ['enrollmentRequest', 'Enrollment Status', 'select', 'Enrolled|Pending|Refused'],
      ['rosterStatus', 'Current Stage', 'select', 'Enrolled|Follow-up|Lead'],
      ['payment', 'Payment', 'select', 'Paid|Pending|Due|Free'],
      ['joined', 'Joining date', 'date'],
      ['teacher', 'Class teacher', 'teacher-select'],
      ['course', 'Course', 'course-select'],
      ['plan', 'Plan', 'text'],
      ['days', 'Class days', 'weekdays'],
      ['fee', 'Fee', 'text'],
      ['paymentAmount', 'Amount paid', 'text'],
      ['currency', 'Fee currency', 'currency-select'],
      ['fxRateToPKR', 'Exchange rate (1 unit = PKR)', 'text'],
      ['contact', 'Contact number', 'text'],
      ['whatsapp', 'WhatsApp number', 'text'],
      ['email', 'Personal email', 'email'],
      ['parent', 'Parent / guardian', 'text'],
      ['country', 'Country', 'text'],
      ['gender', 'Gender', 'select', 'Male|Female|Kids'],
      ['age', 'Age', 'text'],
      ['teacherPreference', 'Teacher preference', 'text'],
      ['zoom', 'Zoom account', 'zoom-select'],
      ['webAccount', 'Portal email', 'text'],
      ['roll', 'Roll number', 'text'],
      ['paymentProof', 'Payment link (screenshot / proof)', 'text'],
      ['followup', 'Follow-up date', 'date'],
      ['sourceLeadId', 'Lead Reference', 'text'],
      ['sourceDemoId', 'Demo Reference', 'text'],
      ['needsAttention', 'Needs attention', 'text'],
      ['notes', 'Notes', 'textarea'],
    ],
  },
  students: {
    title: 'Students',
    singular: 'student',
    icon: GraduationCap,
    fields: [
      ['name', 'Student name', 'text', true],
      ['course', 'Course', 'course-select'],
      ['teacher', 'Class teacher', 'teacher-select'],
      ['joined', 'Joining date', 'date'],
      ['status', 'Status', 'select', 'Enrolled|Follow-up|Paused|Withdrawn'],
      ['contact', 'Contact number', 'text'],
      ['whatsapp', 'WhatsApp number', 'text'],
      ['email', 'Personal email', 'email'],
      ['parent', 'Parent / guardian', 'text'],
      ['country', 'Country', 'text'],
      ['plan', 'Classes per week / Plan', 'text'],
      ['fee', 'Monthly fee', 'text'],
      ['paymentAmount', 'Amount paid', 'text'],
      ['currency', 'Fee currency', 'currency-select'],
      ['fxRateToPKR', 'Exchange rate (1 unit = PKR)', 'text'],
      ['days', 'Class days', 'weekdays'],
      ['time', 'Class Time (PKT)', 'time'],
      ['payment', 'Payment status', 'select', 'Paid|Pending|Due|Free'],
      ['paymentDate', 'Payment date', 'date'],
      ['paymentProof', 'Payment link (screenshot / proof)', 'text'],
      ['followup', 'Follow-up date', 'date'],
      ['roll', 'Roll number', 'text'],
      ['zoom', 'Zoom account', 'zoom-select'],
      ['link', 'Meeting link', 'url'],
      ['webAccount', 'Portal Email', 'text'],
      ['relatedTo', 'Related Student / Sibling', 'related-select'],
      ['relationType', 'Relation', 'select', 'Sibling|Brother|Sister|Cousin|Parent / Child|Family'],
      ['studyTogether', 'Study Together (Same Teacher & Time)', 'checkbox'],
      ['relationNotes', 'Shared Class / Relation Notes', 'text'],
      ['notes', 'Notes', 'textarea'],
    ],
  },
  demos: {
    title: 'Demos',
    singular: 'demo',
    icon: Video,
    fields: [
      ['name', 'Student name', 'text', true],
      ['date', 'Demo date', 'date', true],
      ['time', 'Start Time (PKT)', 'time'],
      ['end', 'End Time (PKT)', 'time'],
      ['contact', 'Contact number', 'text'],
      ['whatsapp', 'WhatsApp number', 'text'],
      ['email', 'Personal email (optional)', 'email'],
      ['age', 'Age', 'text'],
      ['parent', 'Parent / guardian', 'text'],
      ['course', 'Course', 'course-select'],
      ['teacherPreference', 'Teacher preference', 'text'],
      ['teacher', 'Confirmed teacher', 'teacher-select'],
      ['backup1', 'Teacher 1', 'teacher-select'],
      ['response1', 'Response 1', 'select', 'Not called|No answer|Unavailable|Awaiting reply|Confirmed'],
      ['backup2', 'Teacher 2', 'teacher-select'],
      ['response2', 'Response 2', 'select', 'Not called|No answer|Unavailable|Awaiting reply|Confirmed'],
      ['backup3', 'Teacher 3', 'teacher-select'],
      ['response3', 'Response 3', 'select', 'Not called|No answer|Unavailable|Awaiting reply|Confirmed'],
      ['status', 'Demo status', 'select', 'Scheduled|Done|Successful|Unsuccessful|No show|Reschedule|Not joining|Cancelled'],
      ['enrollment', 'Enrollment decision', 'select', 'Pending|Follow-up|Enrolled|Not enrolled'],
      ['payment', 'Payment', 'select', 'Pending|Paid|Due|Free'],
      ['fee', 'Agreed fee', 'text'],
      ['paymentAmount', 'Amount paid', 'text'],
      ['currency', 'Fee currency', 'currency-select'],
      ['fxRateToPKR', 'Exchange rate (1 unit = PKR)', 'text'],
      ['plan', 'Classes per week / Plan', 'text'],
      ['days', 'Preferred class days', 'weekdays'],
      ['paymentProof', 'Payment link (screenshot / proof)', 'text'],
      ['followup', 'Follow-up date', 'date'],
      ['source', 'Source', 'text'],
      ['relatedTo', 'Related Student / Sibling', 'related-select'],
      ['relationType', 'Relation', 'select', 'Sibling|Brother|Sister|Cousin|Parent / Child|Family'],
      ['studyTogether', 'Take Demo Together (Same Teacher & Time)', 'checkbox'],
      ['relationNotes', 'Shared Demo / Relation Notes', 'text'],
      ['notes', 'Notes', 'textarea'],
    ],
  },
  leads: {
    title: 'Leads',
    singular: 'lead',
    icon: Users,
    fields: [
      ['name', 'Name', 'text', true],
      ['gender', 'Gender', 'select', 'Male|Female|Kids'],
      ['age', 'Age', 'text'],
      ['course', 'Interested course', 'course-select'],
      ['contact', 'Contact number', 'text'],
      ['whatsapp', 'WhatsApp number', 'text'],
      ['email', 'Email', 'email'],
      ['source', 'Source', 'text'],
      ['demoId', 'Linked Demo', 'text'],
      ['status', 'Lead status', 'select', 'New|Contacted|Demo Booked|Converted|Not Interested'],
      ['teacher', 'Assigned teacher', 'teacher-select'],
      ['created', 'Created date', 'date'],
      ['notes', 'Notes', 'textarea'],
    ],
  },
  teachers: {
    title: 'Teachers',
    singular: 'teacher',
    icon: BookOpen,
    fields: [
      ['name', 'Teacher name', 'text', true],
      ['id', 'Staff ID', 'text'],
      ['status', 'Status', 'select', 'Active|Inactive'],
      ['contact', 'Contact number', 'text'],
      ['subjects', 'Subjects', 'text'],
      ['languages', 'Languages', 'text'],
      ['preferences', 'Teaching preferences', 'text'],
      ['zoom', 'Zoom account email', 'zoom-select'],
      ['link', 'Personal meeting link', 'url'],
      ['webAccount', 'Portal Email', 'text'],
      ['availability', 'Availability / notes', 'textarea'],
    ],
  },
  sessions: {
    title: 'Attendance',
    singular: 'class',
    icon: ListChecks,
    fields: [
      ['name', 'Student', 'student-select', true],
      ['type', 'Class Type', 'select', 'Class|Coverup|Demo'],
      ['date', 'Class Date', 'date', true],
      ['makeupForDate', 'Missed Class Date', 'date'],
      ['time', 'Start Time (PKT)', 'time'],
      ['end', 'End Time (PKT)', 'time'],
      ['teacher', 'Teacher', 'teacher-select'],
      ['studentMark', 'Student Attendance', 'select', 'Present|Absent|Excused'],
      ['teacherMark', 'Teacher Attendance', 'select', 'Present|Absent|Excused'],
      ['conducted', 'Class Conducted (Payable)', 'checkbox'],
      ['reviewed', 'Verified (uncheck to reopen for editing)', 'checkbox'],
      ['relatedTo', 'Related Student / Sibling', 'related-select'],
      ['relationType', 'Relation', 'select', 'Sibling|Brother|Sister|Cousin|Parent / Child|Family'],
      ['studyTogether', 'Study Together (Same Teacher & Time)', 'checkbox'],
      ['relationNotes', 'Shared Class / Relation Notes', 'text'],
      ['notes', 'Notes', 'textarea'],
    ],
  },
  slots: {
    title: 'Schedule',
    singular: 'weekly class',
    icon: CalendarDays,
    fields: [
      ['studentName', 'Student', 'student-select', true],
      ['teacher', 'Teacher', 'teacher-select', true],
      ['weekday', 'Day of Week', 'select', 'Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday'],
      ['time', 'Start Time (PKT)', 'time', true],
      ['duration', 'Duration (minutes)', 'number'],
      ['status', 'Status', 'select', 'Active|Review|Paused|Closed'],
      ['from', 'Start Date', 'date'],
      ['until', 'End Date', 'date'],
      ['relatedTo', 'Related Student / Sibling', 'related-select'],
      ['relationType', 'Relation', 'select', 'Sibling|Brother|Sister|Cousin|Parent / Child|Family'],
      ['studyTogether', 'Study Together (Same Teacher & Time)', 'checkbox'],
      ['relationNotes', 'Shared Class / Relation Notes', 'text'],
      ['notes', 'Notes', 'textarea'],
    ],
  },
  zoom: {
    title: 'Zoom Accounts',
    singular: 'Zoom account',
    icon: Video,
    fields: [
      ['person', 'Assigned to', 'text', true],
      ['type', 'Account type', 'select', 'Admin|Teacher|Student|Test'],
      ['id', 'Account email', 'email'],
      ['meeting', 'Meeting link', 'url'],
      ['status', 'Status', 'select', 'Assigned|Available|Active|Inactive'],
      ['source', 'Source', 'text'],
      ['relatedTo', 'Related Student / Sibling', 'related-select'],
      ['relationType', 'Relation', 'select', 'Sibling|Brother|Sister|Cousin|Parent / Child|Family'],
      ['studyTogether', 'Take Demo Together (Same Teacher & Time)', 'checkbox'],
      ['relationNotes', 'Shared Demo / Relation Notes', 'text'],
      ['notes', 'Notes', 'textarea'],
    ],
  },
  tasks: {
    title: 'Tasks',
    singular: 'task',
    icon: CheckSquare,
    fields: [
      ['title', 'Task title', 'text', true],
      ['category', 'Category', 'select', TASK_CATEGORIES.join('|')],
      ['priority', 'Priority', 'select', TASK_PRIORITIES.join('|')],
      ['status', 'Status', 'select', TASK_STATUSES.join('|')],
      ['dueDate', 'Due date', 'date'],
      ['dueTime', 'Due Time (PKT)', 'time'],
      ['assignee', 'Assigned To', 'teacher-select'],
      ['linkedTable', 'Related Section', 'select', 'students|demos|leads|teachers|sessions|slots|zoom|events'],
      ['linkedName', 'Related Person / Item', 'text'],
      ['notes', 'Notes', 'textarea'],
    ],
  },
  events: {
    title: 'Events',
    singular: 'event',
    icon: CalendarRange,
    fields: [
      ['title', 'Event title', 'text', true],
      ['category', 'Category', 'select', EVENT_CATEGORIES.join('|')],
      ['date', 'Date', 'date', true],
      ['time', 'Start Time (PKT)', 'time'],
      ['end', 'End Time (PKT)', 'time'],
      ['allDay', 'All-day event', 'checkbox'],
      ['status', 'Status', 'select', EVENT_STATUSES.join('|')],
      ['teacher', 'Teacher / host', 'teacher-select'],
      ['student', 'Related student', 'student-select'],
      ['location', 'Location / platform', 'text'],
      ['link', 'Meeting link', 'url'],
      ['attendees', 'Attendees', 'text'],
      ['notes', 'Notes', 'textarea'],
    ],
  },
  users: {
    title: 'Staff Access',
    singular: 'staff member',
    icon: Shield,
    fields: [
      ['name', 'Name', 'text', true],
      ['email', 'Email', 'email', true],
      ['role', 'Role', 'select', 'Admin|Manager|Attendance|Teacher|Viewer'],
      ['status', 'Status', 'select', 'Active|Disabled|Invited'],
    ],
  },
};

export function statusBadgeClass(status) {
  const s = String(status || '').toLowerCase();
  if (
    s.includes('enroll') ||
    s === 'active' ||
    s === 'paid' ||
    s === 'present' ||
    s === 'recorded' ||
    s === 'successful' ||
    s === 'done' ||
    s === 'assigned' ||
    s === 'converted' ||
    s === 'confirmed' ||
    s === 'completed' ||
    s === 'ready' ||
    s === 'booked' ||
    s === 'ok' ||
    s === 'available' ||
    s === 'in progress' ||
    s === 'regular class' ||
    s === 'conducted'
  ) {
    return 'bg-mint text-brand border border-brand/15';
  }
  if (
    s.includes('pending') ||
    s.includes('review') ||
    s.includes('resolve') ||
    s === 'scheduled' ||
    s === 'demo booked' ||
    s === 'awaiting reply' ||
    s === 'contacted' ||
    s === 'new' ||
    s === 'invited' ||
    s === 'not created' ||
    s === 'waiting' ||
    s === 'high' ||
    s === 'fee milestone' ||
    s === 'follow-up' ||
    s.includes('reschedule') ||
    s === 'awaiting payment' ||
    s === 'committed' ||
    s === 'post-demo' ||
    s === 'post-demo pending' ||
    s === 'demo class'
  ) {
    return 'bg-[#f7f1e5] text-gold border border-gold/20';
  }
  if (
    s.includes('not joining') ||
    s.includes('blocked') ||
    s.includes('conflict') ||
    s === 'unpaid in students' ||
    s === 'absent' ||
    s === 'disabled' ||
    s === 'withdrawn' ||
    s === 'inactive' ||
    s === 'closed' ||
    s === 'cancelled' ||
    s === 'due' ||
    s === 'no show' ||
    s === 'unsuccessful' ||
    s === 'unavailable' ||
    s === 'urgent' ||
    s === 'task due'
  ) {
    return 'bg-danger/10 text-danger border border-danger/20';
  }
  if (
    s === 'medium' ||
    s === 'teacher meeting' ||
    s === 'orientation' ||
    s === 'coverup' ||
    s === 'coverup class' ||
    s.includes('shared') ||
    s.includes('together')
  ) {
    return 'bg-[#edf2f2] text-brand-2 border border-brand-2/15';
  }
  return 'bg-pale text-muted border border-line';
}
