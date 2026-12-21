// Ready-to-send WhatsApp messages for brand-new leads.
// Single source for the Lead Messages page and the SYB Agent so the greeting,
// course list, free-demo ask, and monthly fee plans always read identically
// everywhere a lead message is copied. Fee lines are derived from
// ACADEMY_FEE_PLANS / FOREIGN_FEE_PLANS (the same tiers shown on Payment
// Details and used by the fee-plan check) so the screens can never drift
// apart, and pick the price list for the lead's country (UK leads get £).
//
// Every message part can be generated in three languages: English (default),
// Urdu script, and Roman Urdu. The app's own labels stay English; only the
// copied WhatsApp text changes language.

import {
  ACADEMY_PAYMENT_DETAILS,
  feePlanCountryLabel,
  feePlanCurrencyForCountry,
  getFeePlansForCurrency,
  normalizeCurrency,
} from './constants.js';

export const LEAD_MESSAGE_SECTIONS = [
  {
    key: 'greeting',
    label: 'Greeting',
    title: 'Greeting & intro',
    description: 'Assalamu Alaikum with a short welcome for our online Quran classes.',
  },
  {
    key: 'courses',
    label: 'Course info',
    title: 'Course info',
    description: 'Our Courses list — every academy program in one copy-paste block.',
  },
  {
    key: 'demo',
    label: 'Free demo booking details',
    title: 'Free demo booking details',
    description: 'The free first demo, the details we ask for, and the Zoom note.',
  },
  {
    key: 'payment',
    label: 'Payment info',
    title: 'Payment info (monthly fee plans)',
    description: 'SYB Hedayat Academy monthly fee plans, ready to paste as-is.',
  },
];

export const LEAD_MESSAGE_DEFAULT_INCLUDE = {
  greeting: true,
  courses: true,
  demo: true,
  payment: true,
};

export const LEAD_MESSAGE_LANGUAGES = [
  { key: 'en', label: 'English' },
  { key: 'ur', label: 'Urdu', native: 'اردو', rtl: true },
  { key: 'roman', label: 'Roman Urdu', native: 'Roman Urdu' },
];

export const LEAD_MESSAGE_DEFAULT_LANGUAGE = 'en';

/** Accepts en/english, ur/urdu/ur-Latn style values and roman urdu aliases. */
export function normalizeLeadMessageLanguage(value) {
  const v = String(value || '').trim().toLowerCase();
  if (!v) return LEAD_MESSAGE_DEFAULT_LANGUAGE;
  if (['ur', 'urdu', 'ur-pk', 'ur-in', 'urdū', 'اردو'].includes(v)) return 'ur';
  if (
    [
      'roman',
      'roman urdu',
      'roman-urdu',
      'romanurdu',
      'ur-roman',
      'urdu roman',
      'ur-latn',
      'hinglish',
      'transliteration',
    ].includes(v)
  ) {
    return 'roman';
  }
  return 'en';
}

export function leadMessageLanguageLabel(value) {
  const key = normalizeLeadMessageLanguage(value);
  return LEAD_MESSAGE_LANGUAGES.find((language) => language.key === key)?.label || 'English';
}

// Invisible Right-to-Left Mark (U+200F). WhatsApp and other paste targets
// decide each paragraph's alignment from its first strong character, so an
// Urdu line that starts with a neutral "*" or "-", or with a Latin name like
// "SYB Hedayat Academy", renders left-aligned. Prefixing every non-empty line
// keeps a copied Urdu message right-aligned while staying invisible.
const RLM = '\u200f';

export function withRtlMarks(text) {
  return String(text || '')
    .split('\n')
    .map((line) => (line.trim() && !line.startsWith(RLM) ? `${RLM}${line}` : line))
    .join('\n');
}

const cleanName = (name) =>
  String(name || '')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

export function leadGreetingText(name = '', language = LEAD_MESSAGE_DEFAULT_LANGUAGE) {
  const clean = cleanName(name);
  const lang = normalizeLeadMessageLanguage(language);
  if (lang === 'ur') {
    return withRtlMarks(
      `${clean ? `*السلام علیکم، ${clean}!*` : '*السلام علیکم!*'}\n\nہم *آن لائن قرآن کلاسز* فراہم کرتے ہیں۔`
    );
  }
  if (lang === 'roman') {
    return `${clean ? `*Assalamu Alaikum, ${clean}!*` : '*Assalamu Alaikum!*'}\n\nHum *online Quran classes* dete hain.`;
  }
  return `${clean ? `*Assalamu Alaikum, ${clean}!*` : '*Assalamu Alaikum!*'}\n\nWe provide *online Quran classes*.`;
}

export function leadCoursesText(language = LEAD_MESSAGE_DEFAULT_LANGUAGE) {
  const lang = normalizeLeadMessageLanguage(language);
  if (lang === 'ur') {
    return withRtlMarks(
      [
        '*ہمارے کورسز:*',
        '- منزل الحروف (نورانی قاعدہ – قرآن پڑھنے کی بنیاد)',
        '- بیان القرآن (تلاوت اور مخارج)',
        '- ترتیل القرآن (تجوید اور روانی)',
        '- فہم القرآن (ترجمہ اور تفسیر)',
        '- دراساتِ اسلامیہ (اسلامی تعلیمات)',
        '- علم الحدیث (حدیث اور سیرت)',
        '- لسان العرب (عربی زبان)',
      ].join('\n')
    );
  }
  if (lang === 'roman') {
    return [
      '*Hamare Courses:*',
      '- Manzil-e-Huroof (Noorani Qaida – Quran parhne ki buniyad)',
      '- Bayaan-ul-Quran (Tilawat aur makharij)',
      '- Tarteel-ul-Quran (Tajweed aur fluency)',
      '- Faham-ul-Quran (Tarjuma aur Tafseer)',
      '- Dirasaat-ul-Islamiyaah (Islamic Studies)',
      '- Ilm-ul-Hadees (Hadith aur Seerat)',
      '- Lisaan-ul-Arab (Arabic Language)',
    ].join('\n');
  }
  return [
    '*Our Courses:*',
    '- Manzil-e-Huroof (Noorani Qaida – Quran reading basics)',
    '- Bayaan-ul-Quran (Recitation & pronunciation)',
    '- Tarteel-ul-Quran (Tajweed & fluency)',
    '- Faham-ul-Quran (Translation & Tafseer)',
    '- Dirasaat-ul-Islamiyaah (Islamic Studies)',
    '- Ilm-ul-Hadees (Hadith & Seerah)',
    '- Lisaan-ul-Arab (Arabic Language)',
  ].join('\n');
}

export function leadDemoDetailsText(language = LEAD_MESSAGE_DEFAULT_LANGUAGE) {
  const lang = normalizeLeadMessageLanguage(language);
  if (lang === 'ur') {
    return withRtlMarks(
      [
        '- *پہلی ڈیمو کلاس مفت ہے*',
        '- ڈیمو سے مطمئن ہونے کے بعد آپ ہمارے باقاعدہ طالب علم بن جائیں گے',
        '- باقاعدہ کلاسز کی فیس ہوتی ہے',
        '',
        'مفت ڈیمو بک کرانے کے لیے براہ کرم یہ تفصیلات بتائیں:',
        '',
        '*نام:*',
        '*عمر:*',
        '*ترجیح (مرد/خاتون استاد، اردو/انگریزی میڈیم):*',
        '*ڈیمو کی پسندیدہ تاریخ اور وقت:*',
        '',
        'ہم اساتذہ کی دستیابی دیکھ کر آپ کا ڈیمو شیڈول کریں گے۔',
        '',
        '*ڈیمو کلاس سے پہلے اپنے موبائل یا کمپیوٹر پر Zoom انسٹال کر لیں۔*',
        '',
        'آپ کے جواب کا انتظار رہے گا!',
      ].join('\n')
    );
  }
  if (lang === 'roman') {
    return [
      '- *Pehli demo class FREE hai*',
      '- Demo se mutmain hone ke baad aap hamare regular student ban jayenge',
      '- Regular classes ki fees hoti hai',
      '',
      'Free demo book karne ke liye yeh details batayein:',
      '',
      '*Naam:*',
      '*Umar:*',
      '*Pasand (Mard/Khatoon teacher, Urdu/English medium):*',
      '*Demo ki pasandida date aur time:*',
      '',
      'Hum teachers ki availability dekh kar aap ka demo schedule karenge.',
      '',
      '*Demo class se pehle apne device par Zoom install kar lein.*',
      '',
      'Aap ke reply ka intezaar rahega!',
    ].join('\n');
  }
  return [
    '- *First demo class is FREE*',
    '- After you are satisfied with the demo, you will be enrolled as our regular student',
    '- Regular classes are paid',
    '',
    'To book your free demo, please share the following details:',
    '',
    '*Name:*',
    '*Age:*',
    '*Preference (Male/Female teacher, Urdu/English medium):*',
    '*Preferred demo date & time:*',
    '',
    "We will check our teachers' availability and schedule your demo accordingly.",
    '',
    '*Please make sure Zoom is installed on your device before the demo class.*',
    '',
    'Looking forward to hearing from you!',
  ].join('\n');
}

const FEE_PLAN_HEADER = {
  en: 'Monthly Fee Plans:',
  ur: 'ماہانہ فیس پلانز:',
  roman: 'Monthly Fee Plans:',
};

function feePlanLine(plan, lang) {
  if (lang === 'ur') {
    return `- ہفتے میں ${plan.daysPerWeek} دن: ${plan.formatted.replace('/month', ' / ماہ')}`;
  }
  if (lang === 'roman') {
    return `- Hafte mein ${plan.daysPerWeek} din: ${plan.formatted.replace('/month', ' / mah')}`;
  }
  return `- ${plan.label}: ${plan.formatted}`;
}

// Which monthly plan list a lead message shows: an explicit currency wins,
// then the lead's country (United Kingdom -> £ plans), then the PKR plans.
export function resolveLeadFeePlans({ country = '', currency = '' } = {}) {
  const explicit = normalizeCurrency(currency);
  const code = explicit || feePlanCurrencyForCountry(country) || 'PKR';
  return {
    currency: code,
    country: feePlanCountryLabel(code),
    plans: getFeePlansForCurrency(code),
  };
}

export function leadPaymentText(language = LEAD_MESSAGE_DEFAULT_LANGUAGE, options = {}) {
  const lang = normalizeLeadMessageLanguage(language);
  const { currency, country, plans } = resolveLeadFeePlans(options);
  const countrySuffix = country && currency !== 'PKR' && lang !== 'ur' ? ` (${country})` : '';
  const text = [
    `${ACADEMY_PAYMENT_DETAILS.academyName} — ${FEE_PLAN_HEADER[lang] || FEE_PLAN_HEADER.en}${countrySuffix}`,
    ...plans.map((plan) => feePlanLine(plan, lang)),
  ].join('\n');
  return lang === 'ur' ? withRtlMarks(text) : text;
}

export function leadSectionText(
  key,
  { name = '', language = LEAD_MESSAGE_DEFAULT_LANGUAGE, country = '', currency = '' } = {}
) {
  switch (key) {
    case 'greeting':
      return leadGreetingText(name, language);
    case 'courses':
      return leadCoursesText(language);
    case 'demo':
      return leadDemoDetailsText(language);
    case 'payment':
      return leadPaymentText(language, { country, currency });
    default:
      return '';
  }
}

/**
 * Resolves which parts to include from either a page include-object
 * ({ greeting, courses, demo, payment }) or an SYB Agent action shape
 * ({ sections: ['greeting', ...], includeGreeting, includeCourses /
 * includeCourseInfo, includeDemoDetails / includeDemo, includePayment /
 * includeFee }). Missing flags default ON so a bare "prepare the message"
 * request yields the full intro; an explicit sections list wins outright.
 */
export function resolveLeadMessageIncludes(source = {}) {
  const input = source && typeof source === 'object' ? source : {};
  if (Array.isArray(input.sections)) {
    const wanted = new Set(input.sections.filter(Boolean).map((s) => String(s).toLowerCase()));
    return {
      greeting: wanted.has('greeting'),
      courses: wanted.has('courses') || wanted.has('course') || wanted.has('courseinfo') || wanted.has('course-info'),
      demo: wanted.has('demo') || wanted.has('demodetails') || wanted.has('demo-details'),
      payment: wanted.has('payment') || wanted.has('fee') || wanted.has('fees') || wanted.has('paymentinfo') || wanted.has('payment-info'),
    };
  }
  const pick = (...values) => {
    for (const value of values) {
      if (typeof value === 'boolean') return value;
    }
    return true;
  };
  return {
    greeting: pick(input.greeting, input.includeGreeting),
    courses: pick(input.courses, input.courseInfo, input.includeCourses, input.includeCourseInfo),
    demo: pick(input.demo, input.demoDetails, input.includeDemo, input.includeDemoDetails),
    payment: pick(input.payment, input.paymentInfo, input.feeInfo, input.includePayment, input.includePaymentInfo, input.includeFee, input.includeFeeInfo),
  };
}

/**
 * Builds the combined WhatsApp message. When `include` is given as a plain
 * page object, only its truthy keys are used (missing keys are off). When it
 * is omitted, every part is included. `language` accepts en (default), ur or
 * roman (Roman Urdu); unknown values fall back to English. `country`/`currency`
 * pick the fee plan list of the payment part (UK leads get the £ plans).
 */
export function buildLeadMessageText({
  name = '',
  include,
  language = LEAD_MESSAGE_DEFAULT_LANGUAGE,
  country = '',
  currency = '',
} = {}) {
  const parts = LEAD_MESSAGE_SECTIONS.filter((section) =>
    include ? Boolean(include[section.key]) : true
  ).map((section) => leadSectionText(section.key, { name, language, country, currency }));
  return parts.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Leads that still need a first message, newest first. */
export function getNewLeads(data = {}) {
  const leads = Array.isArray(data?.leads) ? data.leads : [];
  return leads
    .filter((lead) => !lead?.status || lead.status === 'New')
    .slice()
    .sort(
      (a, b) =>
        String(b.created || '').localeCompare(String(a.created || '')) ||
        String(a.name || '').localeCompare(String(b.name || ''))
    );
}
