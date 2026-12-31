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

// Foreign monthly fee tiers per currency: the academy's agreed monthly prices
// for students abroad (currently the UK in pounds). They are the single source
// for the fee-plan comparison, the Lead Messages payment section and the SYB
// Agent. Only currencies listed here have published tiers - every other
// foreign fee is compared only when a manual exchange rate is saved, and no
// price is ever invented.
const FOREIGN_FEE_TIERS = {
  GBP: [
    { daysPerWeek: 2, fee: '20' },
    { daysPerWeek: 3, fee: '30' },
    { daysPerWeek: 4, fee: '40' },
    { daysPerWeek: 5, fee: '50' },
    { daysPerWeek: 6, fee: '60' },
  ],
};

export const FOREIGN_FEE_PLANS = Object.fromEntries(
  Object.entries(FOREIGN_FEE_TIERS).map(([currency, tiers]) => [
    currency,
    tiers.map((tier) => ({
      ...tier,
      currency,
      label: `${tier.daysPerWeek} days a week`,
      formatted: `${fmtMoney(tier.fee, currency)}/month`,
    })),
  ])
);

export function getForeignFeePlans(currency) {
  return FOREIGN_FEE_PLANS[normalizeCurrency(currency)] || [];
}

export function getForeignFeePlan(currency, daysPerWeek) {
  return getForeignFeePlans(currency).find((plan) => plan.daysPerWeek === Number(daysPerWeek)) || null;
}

// Countries with published fee plans and the currency their students pay in,
// so a lead/demo country ("United Kingdom", "UK", "England") picks the right
// price list. Add a country here together with its FOREIGN_FEE_PLANS tiers.
export const FEE_PLAN_COUNTRIES = [
  { country: 'Pakistan', currency: 'PKR', dial: '92', aliases: ['pakistan', 'pk'] },
  {
    country: 'United Kingdom',
    currency: 'GBP',
    dial: '44',
    aliases: ['united kingdom', 'uk', 'england', 'britain', 'great britain', 'scotland', 'wales', 'northern ireland', 'london'],
  },
];

export function feePlanCountryEntry(country) {
  const wanted = normalize(country);
  if (!wanted) return null;
  return (
    FEE_PLAN_COUNTRIES.find(
      (entry) => normalize(entry.country) === wanted || entry.aliases.some((alias) => normalize(alias) === wanted)
    ) || null
  );
}

export function feePlanCurrencyForCountry(country) {
  return feePlanCountryEntry(country)?.currency || null;
}

export function feePlanCountryLabel(currency) {
  const code = normalizeCurrency(currency);
  return FEE_PLAN_COUNTRIES.find((entry) => entry.currency === code)?.country || '';
}

// All monthly fee plans for one currency: the PKR tiers or the foreign tiers.
export function getFeePlansForCurrency(currency) {
  const code = normalizeCurrency(currency) || DEFAULT_CURRENCY;
  if (code === 'PKR') return ACADEMY_FEE_PLANS.map((plan) => ({ ...plan, currency: 'PKR' }));
  return getForeignFeePlans(code);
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

// ---------------------------------------------------------------------------
// Fee-plan check (discount watch)
//
// Compares a student/demo/intake record's saved monthly fee with the standard
// PKR fee for its plan (days per week). A student paying less than the plan
// fee is flagged as discounted with the exact gap, so the admin sees it in the
// UI instead of having to do the arithmetic. Foreign-currency records are only
// compared when a manual fxRateToPKR exists (never at an invented rate), and
// a plan of "2 days a week" with 5 class days set is reported as a mismatch.
// ---------------------------------------------------------------------------

export function planDaysFromRecord(record = {}) {
  const fromPlan = String(record.plan || '').match(/\b([1-7])\s*days?\b/i);
  if (fromPlan) return Number(fromPlan[1]);
  const fromDays = countScheduledDays(record);
  return fromDays || null;
}

// One class day can carry more than one 30-minute class: two back-to-back
// 30/30 classes (or a single 1-hour class) are 2 plan units. Without slots this
// is read from an explicit duration or from the plan text itself
// ("2 days a week (1 day 1 hour class)").
export function classUnitsPerDay(record = {}) {
  const duration = Number(record.duration) || 0;
  if (duration >= 60) return Math.max(1, Math.round(duration / 30));
  const plan = String(record.plan || '').toLowerCase();
  const hours = plan.match(/(\d+(?:\.\d+)?)\s*(?:hours?|hrs?)\b/);
  if (hours && Number(hours[1]) > 0) return Math.max(1, Math.round((Number(hours[1]) * 60) / 30));
  if (/30\s*\/\s*30|30\s*\+\s*30/.test(plan)) return 2;
  return 1;
}

// Plan vs picked class days: a "4 days a week" plan with only 2 weekdays
// selected has missingDays = 2 (negative = more days picked than the plan).
// A day that holds a 1-hour class (two 30/30 classes) counts as 2 plan days, so
// "2 days a week (1 day 1 hour class)" on one selected day is NOT a mismatch.
// When the caller has the student's active weekly slots they are the ground
// truth (one slot = one 30-minute class). Works without a fee, so forms and
// Issues can warn before payment exists.
export function getPlanDaysInfo(record = {}, options = {}) {
  const match = String(record.plan || '').match(/\b([1-7])\s*days?\b/i);
  const planDays = match ? Number(match[1]) : null;
  const scheduledDays = countScheduledDays(record) || 0;
  const unitsPerDay = classUnitsPerDay(record);
  let scheduledUnits = scheduledDays * unitsPerDay;
  const slots = Array.isArray(options.slots) ? options.slots : null;
  if (slots) {
    const unitsByDay = {};
    for (const sl of slots) {
      if (!sl?.weekday) continue;
      unitsByDay[sl.weekday] =
        (unitsByDay[sl.weekday] || 0) + Math.max(1, Math.round((Number(sl.duration) || 30) / 30));
    }
    // A day without saved slots yet follows the student's usual per-day load
    // (a 1-hour student stays 2 units when their class day is moved).
    const perDay = Math.max(unitsPerDay, ...Object.values(unitsByDay), 0);
    const selected = parseWeekdays(record.days);
    const slotUnits = selected.length
      ? selected.reduce((sum, day) => sum + (unitsByDay[day] || perDay), 0)
      : Object.values(unitsByDay).reduce((a, b) => a + b, 0);
    if (slotUnits) scheduledUnits = Math.max(scheduledDays, slotUnits);
  }
  const missingDays = planDays ? planDays - scheduledUnits : 0;
  return { planDays, scheduledDays, scheduledUnits, unitsPerDay, missingDays };
}

// Weekdays listed in `days` ("Monday, Wednesday") or a bare count ("3",
// which some imported sheets use) → number of class days per week.
function countScheduledDays(record = {}) {
  const named = parseWeekdays(record.days).length;
  if (named) return named;
  const bare = String(record.days || '').trim().match(/^([1-7])$/);
  return bare ? Number(bare[1]) : null;
}

export function getFeePlanCheck(record = {}, options = {}) {
  const currency = getRecordCurrency(record);
  const feeNum =
    parseMoneyAmount(record.fee).numeric ?? parseMoneyAmount(record.paymentAmount).numeric;
  if (feeNum == null) return null;
  const planDays = planDaysFromRecord(record);
  const scheduledDays = countScheduledDays(record);
  // A 1-hour class day counts as 2 classes, so "2 days a week (1 day 1 hour)"
  // is not reported as a day mismatch.
  const scheduledUnits = getPlanDaysInfo(record, options).scheduledUnits;
  // If the student attends more classes than the plan says, compare against the
  // bigger count: 5 classes on a 2-day fee is exactly the "fees low, days high"
  // case that must be pointed out.
  const compareDays = Math.max(planDays || 0, scheduledUnits || 0);
  const daysMismatch = scheduledUnits && planDays ? scheduledUnits - planDays : 0;
  const rate = getRecordFxRate(record);
  // Foreign currencies with published tiers (e.g. GBP) are compared in their
  // own currency, so a UK student's £20.12 is checked against the £20 plan
  // without needing an exchange rate.
  const foreignPlan = currency !== 'PKR' ? getForeignFeePlan(currency, compareDays) : null;
  const standard =
    foreignPlan || ACADEMY_FEE_PLANS.find((plan) => plan.daysPerWeek === compareDays);
  if (!standard) return null;
  const standardFee = Number(standard.fee);
  const standardCurrency = foreignPlan ? currency : 'PKR';

  const base = {
    planDays,
    compareDays,
    planLabel: standard.label,
    standardFee,
    standardFeeFormatted: fmtMoney(standardFee, standardCurrency),
    feeNum,
    scheduledDays,
    scheduledUnits,
    daysMismatch,
    currency,
    converted: false,
    foreignPlan: Boolean(foreignPlan),
  };

  if (currency !== 'PKR' && !foreignPlan) {
    if (!rate) {
      return {
        ...base,
        status: 'foreign',
        label: 'Foreign fee',
        detail: `No ${currency} plan is saved for ${compareDays} days a week and no exchange rate is saved, so it cannot be compared yet.`,
        feePkr: null,
        gap: null,
        gapPct: null,
        gapFormatted: '',
      };
    }
    base.converted = true;
  }

  const feePkr =
    currency === 'PKR' ? Math.round(feeNum) : rate ? Math.round(feeNum * rate) : null;
  // Compare in the record's own currency when a foreign tier exists,
  // otherwise in PKR (a foreign fee only via its saved exchange rate).
  const compareCurrency = foreignPlan ? currency : 'PKR';
  const feeForCompare = foreignPlan ? feeNum : currency === 'PKR' ? feeNum : feeNum * rate;
  const gap = standardFee - feeForCompare; // positive = paying less than the plan
  const gapPct = Math.round((Math.abs(gap) / standardFee) * 100);
  const status = gap > 0 ? (gapPct >= 25 ? 'heavy-discount' : 'discount') : gap < 0 ? 'above' : 'exact';
  const gapFormatted = fmtMoney(Math.abs(gap), compareCurrency);
  const label =
    status === 'exact'
      ? 'Matches plan'
      : status === 'above'
        ? `${gapFormatted} above plan`
        : `${gapFormatted} below plan (${gapPct}%)`;
  return { ...base, status, label, feePkr, gap, gapPct, gapFormatted };
}

// Short plain-text version for hover previews and AI summaries.
export function feePlanCheckText(record = {}) {
  const check = getFeePlanCheck(record);
  if (!check) return '';
  const parts = [check.label];
  if (check.status !== 'foreign') {
    parts.push(`standard for ${check.planLabel} = ${check.standardFeeFormatted}`);
  } else {
    parts.push(check.detail);
  }
  if (check.daysMismatch > 0) {
    parts.push(`${check.scheduledUnits} classes set but plan says ${check.planDays} days`);
  }
  return parts.join(' · ');
}

// Adds up discounted fee-plan gaps per currency so £ and PKR are never mixed
// in one total (a £5 gap is not "PKR 5").
export function groupFeePlanGaps(items = []) {
  const totals = {};
  for (const item of items) {
    const check = item?.check || item;
    if (!check || check.gap == null || check.gap <= 0) continue;
    const code = check.currency || DEFAULT_CURRENCY;
    totals[code] = (totals[code] || 0) + check.gap;
  }
  return totals;
}

export function formatFeePlanGapTotals(totals = {}) {
  return Object.entries(totals)
    .map(([currency, amount]) => fmtMoney(amount, currency))
    .join(' + ');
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
      ['age', 'Age', 'text'],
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
      ['country', 'Country', 'text'],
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
      ['status', 'Status', 'select', 'Active|Inactive|Left'],
      ['contact', 'Contact number', 'text'],
      ['email', 'Personal email', 'email'],
      ['age', 'Age', 'text'],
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

// ---------------------------------------------------------------------------
// Record form sections
//
// The record form is generated from TABLES[table].fields. These sections say
// which fields belong together (and in what order) so every form reads as
// labelled groups (student details, contact, payment, …) instead of one long
// random list. Any field not listed here still renders, in a final
// "More details" group, so a new field can never silently disappear.
// `tone` picks the colour used by the FormSection component in ui.jsx and
// `icon` is resolved in Modals.jsx.
// ---------------------------------------------------------------------------
export const FORM_SECTIONS = {
  students: [
    { key: 'identity', title: 'Student details', desc: 'Name, age, status and family information.', tone: 'brand', icon: 'user', fields: ['name', 'age', 'joined', 'status', 'parent', 'country'] },
    { key: 'contact', title: 'Contact', desc: 'Numbers and email used for messages.', tone: 'sky', icon: 'phone', fields: ['contact', 'whatsapp', 'email'] },
    { key: 'course', title: 'Course & teacher', desc: 'What the student learns and with whom.', tone: 'indigo', icon: 'book', fields: ['course', 'teacher', 'zoom', 'link', 'webAccount', 'roll'] },
    { key: 'schedule', title: 'Class days & time', desc: 'Weekly plan, class days and timing.', tone: 'violet', icon: 'calendar', fields: ['days', 'time', 'plan'] },
    { key: 'payment', title: 'Fees & payment', desc: 'Monthly fee, paid amount, currency and payment status.', tone: 'amber', icon: 'wallet', fields: ['fee', 'paymentAmount', 'currency', 'fxRateToPKR', 'payment', 'paymentDate', 'paymentProof', 'followup'] },
    { key: 'family', title: 'Siblings & shared class', desc: 'Related students and shared-teacher confirmation.', tone: 'rose', icon: 'family', fields: ['relatedTo', 'relationType', 'studyTogether', 'relationNotes'] },
    { key: 'notes', title: 'Notes', desc: 'Anything else the team should know.', tone: 'slate', icon: 'note', fields: ['notes'] },
  ],
  demos: [
    { key: 'identity', title: 'Student details', desc: 'Who the demo is for and when it happens.', tone: 'brand', icon: 'user', fields: ['name', 'date', 'time', 'end', 'contact', 'whatsapp', 'email', 'age', 'parent'] },
    { key: 'course', title: 'Course & teachers', desc: 'Course, preference and teacher confirmations.', tone: 'indigo', icon: 'book', fields: ['course', 'teacherPreference', 'teacher', 'backup1', 'response1', 'backup2', 'response2', 'backup3', 'response3'] },
    { key: 'outcome', title: 'Demo outcome', desc: 'How the trial went and the enrollment decision.', tone: 'violet', icon: 'check', fields: ['status', 'enrollment'] },
    { key: 'payment', title: 'Fees & payment', desc: 'Agreed fee, amount paid and follow-up.', tone: 'amber', icon: 'wallet', fields: ['payment', 'fee', 'paymentAmount', 'currency', 'fxRateToPKR', 'plan', 'days', 'paymentProof', 'followup'] },
    { key: 'family', title: 'Siblings & shared demo', desc: 'Related students taking the demo together.', tone: 'rose', icon: 'family', fields: ['relatedTo', 'relationType', 'studyTogether', 'relationNotes'] },
    { key: 'notes', title: 'Source & notes', desc: 'Where this demo came from and extra notes.', tone: 'slate', icon: 'note', fields: ['source', 'notes'] },
  ],
  intake: [
    { key: 'identity', title: 'Applicant details', desc: 'Who is applying and their personal information.', tone: 'brand', icon: 'user', fields: ['name', 'gender', 'age', 'country', 'parent', 'joined'] },
    { key: 'contact', title: 'Contact', desc: 'Numbers and email for the applicant.', tone: 'sky', icon: 'phone', fields: ['contact', 'whatsapp', 'email'] },
    { key: 'enrollment', title: 'Enrollment stage', desc: 'Where the applicant stands in the process.', tone: 'violet', icon: 'check', fields: ['route', 'enrollmentRequest', 'rosterStatus', 'payment', 'needsAttention'] },
    { key: 'course', title: 'Course & teacher', desc: 'Course, teacher and portal details.', tone: 'indigo', icon: 'book', fields: ['course', 'teacher', 'teacherPreference', 'zoom', 'webAccount', 'roll'] },
    { key: 'schedule', title: 'Plan & class days', desc: 'Weekly plan and chosen class days.', tone: 'teal', icon: 'calendar', fields: ['plan', 'days'] },
    { key: 'payment', title: 'Fees & payment', desc: 'Fee, currency, proof and follow-up.', tone: 'amber', icon: 'wallet', fields: ['fee', 'paymentAmount', 'currency', 'fxRateToPKR', 'paymentProof', 'followup'] },
    { key: 'links', title: 'References', desc: 'Linked lead or demo records.', tone: 'slate', icon: 'link', fields: ['sourceLeadId', 'sourceDemoId'] },
    { key: 'notes', title: 'Notes', desc: 'Extra information for the team.', tone: 'slate', icon: 'note', fields: ['notes'] },
  ],
  teachers: [
    { key: 'profile', title: 'Teacher profile', desc: 'Name, age, staff ID, status and contact.', tone: 'brand', icon: 'user', fields: ['name', 'id', 'status', 'contact', 'email', 'age'] },
    { key: 'teaching', title: 'Teaching', desc: 'Subjects, languages and preferences.', tone: 'indigo', icon: 'book', fields: ['subjects', 'languages', 'preferences'] },
    { key: 'zoom', title: 'Zoom & meeting', desc: 'Accounts and links used for online classes.', tone: 'sky', icon: 'video', fields: ['zoom', 'link', 'webAccount'] },
    { key: 'hours', title: 'Weekly working hours', desc: 'Availability notes and per-day working hours.', tone: 'violet', icon: 'clock', fields: ['availability'] },
  ],
  sessions: [
    { key: 'class', title: 'Class details', desc: 'Student, date, time and teacher.', tone: 'brand', icon: 'calendar', fields: ['name', 'type', 'date', 'makeupForDate', 'time', 'end', 'teacher'] },
    { key: 'attendance', title: 'Attendance & payout', desc: 'Marks, conducted state and verification.', tone: 'emerald', icon: 'check', fields: ['studentMark', 'teacherMark', 'conducted', 'reviewed'] },
    { key: 'family', title: 'Siblings & shared class', desc: 'Related students sharing this class.', tone: 'rose', icon: 'family', fields: ['relatedTo', 'relationType', 'studyTogether', 'relationNotes'] },
    { key: 'notes', title: 'Notes', desc: 'Extra details for this class.', tone: 'slate', icon: 'note', fields: ['notes'] },
  ],
  slots: [
    { key: 'booking', title: 'Class booking', desc: 'Student, teacher and weekly timing.', tone: 'brand', icon: 'calendar', fields: ['studentName', 'teacher', 'weekday', 'time', 'duration', 'status'] },
    { key: 'dates', title: 'Effective dates', desc: 'When this weekly class starts and ends.', tone: 'sky', icon: 'clock', fields: ['from', 'until'] },
    { key: 'family', title: 'Siblings & shared class', desc: 'Related students sharing this slot.', tone: 'rose', icon: 'family', fields: ['relatedTo', 'relationType', 'studyTogether', 'relationNotes'] },
    { key: 'notes', title: 'Notes', desc: 'Extra details for this weekly class.', tone: 'slate', icon: 'note', fields: ['notes'] },
  ],
  leads: [
    { key: 'person', title: 'Lead details', desc: 'Name and basic information.', tone: 'brand', icon: 'user', fields: ['name', 'gender', 'age'] },
    { key: 'contact', title: 'Contact', desc: 'How to reach this lead.', tone: 'sky', icon: 'phone', fields: ['contact', 'whatsapp', 'email', 'country'] },
    { key: 'interest', title: 'Interest & status', desc: 'Course, source, status and assigned teacher.', tone: 'indigo', icon: 'book', fields: ['course', 'source', 'status', 'teacher', 'created', 'demoId'] },
    { key: 'notes', title: 'Notes', desc: 'Anything else about this lead.', tone: 'slate', icon: 'note', fields: ['notes'] },
  ],
  zoom: [
    { key: 'account', title: 'Zoom account', desc: 'Who it belongs to and how it is used.', tone: 'brand', icon: 'video', fields: ['person', 'type', 'id', 'meeting', 'status', 'source'] },
    { key: 'family', title: 'Siblings & shared demo', desc: 'Related students sharing this account.', tone: 'rose', icon: 'family', fields: ['relatedTo', 'relationType', 'studyTogether', 'relationNotes'] },
    { key: 'notes', title: 'Notes', desc: 'Extra details for this account.', tone: 'slate', icon: 'note', fields: ['notes'] },
  ],
  tasks: [
    { key: 'task', title: 'Task details', desc: 'What needs to be done and how urgent it is.', tone: 'brand', icon: 'check', fields: ['title', 'category', 'priority', 'status'] },
    { key: 'timing', title: 'Due date & time', desc: 'When this task should be finished.', tone: 'sky', icon: 'clock', fields: ['dueDate', 'dueTime'] },
    { key: 'link', title: 'Assignment & link', desc: 'Who owns it and which record it belongs to.', tone: 'indigo', icon: 'link', fields: ['assignee', 'linkedTable', 'linkedName'] },
    { key: 'notes', title: 'Notes', desc: 'Extra instructions for this task.', tone: 'slate', icon: 'note', fields: ['notes'] },
  ],
  events: [
    { key: 'event', title: 'Event details', desc: 'What the event is and its status.', tone: 'brand', icon: 'calendar', fields: ['title', 'category', 'status', 'allDay'] },
    { key: 'timing', title: 'Date & time', desc: 'When the event starts and ends.', tone: 'sky', icon: 'clock', fields: ['date', 'time', 'end'] },
    { key: 'people', title: 'People & place', desc: 'Who is involved and where it happens.', tone: 'indigo', icon: 'user', fields: ['teacher', 'student', 'attendees', 'location', 'link'] },
    { key: 'notes', title: 'Notes', desc: 'Extra details about this event.', tone: 'slate', icon: 'note', fields: ['notes'] },
  ],
  users: [
    { key: 'person', title: 'Staff member', desc: 'Name and sign-in email.', tone: 'brand', icon: 'user', fields: ['name', 'email'] },
    { key: 'access', title: 'Access', desc: 'Role and account status.', tone: 'violet', icon: 'shield', fields: ['role', 'status'] },
  ],
};

// Distinct colour families for status badges across the whole app, so a
// Present mark, a Paid fee, a Scheduled demo, a Coverup class or an Urgent
// task never all look the same. Exact statuses use these first; the older
// keyword fallback below still covers anything not listed.
const BADGE_TONES = {
  green: 'bg-mint text-brand border border-brand/15',
  emerald: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  teal: 'bg-teal-50 text-teal-700 border border-teal-200',
  sky: 'bg-sky-50 text-sky-700 border border-sky-200',
  blue: 'bg-blue-50 text-blue-700 border border-blue-200',
  violet: 'bg-violet-50 text-violet-700 border border-violet-200',
  amber: 'bg-amber-50 text-amber-700 border border-amber-200',
  gold: 'bg-[#f7f1e5] text-gold border border-gold/20',
  orange: 'bg-orange-50 text-orange-700 border border-orange-200',
  rose: 'bg-rose-50 text-rose-700 border border-rose-200',
  red: 'bg-danger/10 text-danger border border-danger/20',
  slate: 'bg-slate-100 text-slate-600 border border-slate-200',
  gray: 'bg-gray-100 text-gray-500 border border-gray-200',
};

const BADGE_EXACT = {
  // Attendance marks
  present: 'green',
  absent: 'rose',
  excused: 'amber',
  pending: 'gold',
  // Payment
  paid: 'green',
  due: 'red',
  free: 'violet',
  // Demo outcomes
  scheduled: 'sky',
  done: 'teal',
  successful: 'emerald',
  unsuccessful: 'rose',
  'no show': 'orange',
  reschedule: 'violet',
  cancelled: 'gray',
  'not joining': 'red',
  // Enrollment & leads
  enrolled: 'green',
  'follow-up': 'gold',
  new: 'sky',
  contacted: 'amber',
  'demo booked': 'violet',
  converted: 'green',
  'not interested': 'gray',
  // Class & calendar kinds
  'regular class': 'teal',
  demo: 'amber',
  'demo class': 'amber',
  coverup: 'violet',
  'coverup class': 'violet',
  event: 'emerald',
  'academy event': 'emerald',
  'teacher meeting': 'blue',
  'parent meeting': 'rose',
  'fee milestone': 'gold',
  orientation: 'violet',
  holiday: 'teal',
  // Tasks
  urgent: 'red',
  high: 'orange',
  medium: 'amber',
  low: 'slate',
  'to do': 'slate',
  'in progress': 'sky',
  waiting: 'gold',
  'task due': 'red',
  // People & Zoom
  active: 'green',
  inactive: 'gray',
  disabled: 'gray',
  invited: 'gold',
  assigned: 'blue',
  available: 'teal',
  review: 'violet',
  paused: 'gray',
  closed: 'gray',
  withdrawn: 'gray',
  // General
  conflict: 'red',
  overdue: 'red',
  completed: 'green',
  confirmed: 'green',
  ready: 'green',
  booked: 'blue',
  recorded: 'blue',
  ok: 'green',
  unavailable: 'rose',
  'no answer': 'gray',
  'not called': 'slate',
  'awaiting reply': 'amber',
  committed: 'amber',
  'awaiting payment': 'gold',
  'post-demo': 'amber',
  'post-demo pending': 'gold',
  'unpaid in students': 'red',
};

export function statusBadgeClass(status) {
  const s = String(status || '').toLowerCase().trim();
  const exactTone = BADGE_EXACT[s];
  if (exactTone) return BADGE_TONES[exactTone];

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
