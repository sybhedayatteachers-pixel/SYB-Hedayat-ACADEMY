// SYB Hedayat Academy course catalog.
// Mirrors the public course listing at https://sybhedayat.com/courses
// (source: https://api.sybhedayat.com/api/courses). Keep this list in sync
// whenever the academy adds, renames, or removes a course.

import { ACADEMY_FEE_PLANS, ACADEMY_PAYMENT_DETAILS, normalize } from './constants.js';

export const COURSE_LEVELS = ['Beginner', 'Intermediate', 'Advanced', 'All Ages'];

export const SYB_COURSE_CATEGORIES = [
  {
    id: 1,
    name: 'Manzil-e-Huroof',
    slug: 'manzil-e-huroof',
    badge: 'The First Steps Towards the Quranic Excellence',
    courses: [
      {
        title: 'Noorani Qaida (English)',
        slug: 'noorani-qaida-english',
        tagline: 'Building a Strong Foundation for Quran Reading with Correct Tajweed',
        level: 'Beginner',
        audience: 'Kids & Beginners',
        recommendedPlan: '5 days a week',
        highlights: [
          'Arabic alphabets, Harakat, and letter joining taught in plain English',
          'Correct Makharij and foundational Tajweed rules from day one',
          'Interactive one-on-one practice for reading confidence',
        ],
        short:
          'This Noorani Qaida in English course is designed specifically for students who wish to master how to read the Holy Quran with correct pronunciation, confidence and understanding. In this online one-on-one Quran class, each lesson is taught in plain English so students can grasp Quranic recitation rules and apply them in everyday reading.',
      },
      {
        title: 'Noorani Qaida (Urdu)',
        slug: 'noorani-qaida-urdu',
        tagline: 'A Gentle Guide to Quranic Recitation (with Urdu nuances)',
        level: 'Beginner',
        audience: 'Kids & Beginners',
        recommendedPlan: '5 days a week',
        highlights: [
          'Step-by-step Arabic alphabet and Harakat mastery with Urdu explanations',
          'Clear focus on Makharij and foundational Tajweed rules',
          'Ideal for families preferring Urdu-assisted instruction',
        ],
        short:
          'This Noorani Qaida in Urdu course is designed for students who wish to master Quran reading with correct pronunciation, confidence and understanding. It provides basic English instructions with vital Urdu explanations, so students quickly grasp Arabic alphabets, Makharij, Harakat and the fundamental Tajweed rules.',
      },
      {
        title: 'Six Kalimas (with meanings)',
        slug: 'six-kalimas-with-meanings',
        tagline: 'Learn essential Islamic Kalimas with translation',
        level: 'Beginner',
        audience: 'Kids & All Ages',
        recommendedPlan: '2 days a week',
        highlights: [
          'Accurate Arabic memorization of all six foundational Kalimas',
          'Word-by-word understanding and translation in clear language',
          'Builds strong Islamic identity and daily faith practice',
        ],
        short:
          'This Six Kalimas with meanings course helps students memorize, understand and remember the six fundamental declarations of Islam with correct pronunciation and meaning. These sacred Kalimas strengthen a person’s relationship with Allah and build a solid foundation for Islamic faith, identity and daily practice.',
      },
      {
        title: 'Masnoon Duas',
        slug: 'masnoon-duas',
        tagline: 'Daily life supplications with meaning',
        level: 'Beginner',
        audience: 'Kids & Beginners',
        recommendedPlan: '2 days a week',
        highlights: [
          'Everyday Sunnah duas for waking, eating, travelling, and sleeping',
          'Correct Arabic pronunciation with simple meanings',
          'Practical guidance on applying duas in daily routine',
        ],
        short:
          'This Masnoon Duas course is created for beginners, children and students who wish to learn everyday Islamic supplications with correct pronunciation, meaning and understanding. Learners cover the most important Sunnah duas and how to apply them in daily life to build a stronger connection with Allah.',
      },
    ],
  },
  {
    id: 2,
    name: 'Bayaan-ul-Quran',
    slug: 'bayaan-ul-quran',
    badge: 'Empowering Students to Recite, Memorize, and Excel.',
    courses: [
      {
        title: 'Nazra Quran Course',
        slug: 'nazra-quran-course',
        tagline: 'Illuminating Hearts with the Words of Allah',
        level: 'Intermediate',
        audience: 'Kids & Adults',
        recommendedPlan: '4 days a week',
        highlights: [
          'Fluent Quran reading from Juz Amma through complete Mushaf',
          'Ongoing correction of Makharij and applied Tajweed rules',
          'Steady one-on-one pacing tailored to each learner',
        ],
        short:
          'The Nazra Quran Course helps students learn to read the Holy Quran fluently, correctly and with confidence. Qualified online teachers focus on Tajweed rules, correct pronunciation and proper Makharij so every learner can read the Quran with ease, understanding and love.',
      },
    ],
  },
  {
    id: 3,
    name: 'Tarteel-ul-Quran',
    slug: 'tarteel-ul-quran',
    badge: 'From perfect Tajweed to Certified Quranic Excellence',
    courses: [
      {
        title: 'Quran Recitation Course',
        slug: 'quran-recitation-course',
        tagline: 'Master all ten Qirat styles',
        level: 'Advanced',
        audience: 'Teens & Adults',
        recommendedPlan: '3 days a week',
        highlights: [
          'Polished Tilawah with fluency, melody, and precise stopping (Waqf)',
          'Mastery of Madd, Ghunnah, Sifaat, and Makharij',
          'Guided practice with experienced Qirat instructors',
        ],
        short:
          'The Quran Recitation Course helps students improve their Tilawah with confidence, fluency and correct Tajweed. Experienced instructors focus on Sifaat, Makharij, Madd, Ghunnah, Waqf and precise pronunciation so each student can recite the Holy Quran beautifully and correctly.',
      },
      {
        title: 'Tajweed Course',
        slug: 'tajweed-course',
        tagline: 'Perfecting Quran Recitation Through Correct Pronunciation and Beautiful Delivery',
        level: 'Advanced',
        audience: 'Kids & Adults',
        recommendedPlan: '3 days a week',
        highlights: [
          'Detailed articulation points (Makharij) and letter characteristics (Sifaat)',
          'Rules of Noon Sakinah, Meem Sakinah, Qalqalah, Madd, and Waqf',
          'Step-by-step live recitation correction on every verse',
        ],
        short:
          'The Tajweed Course teaches students to recite the Holy Quran with accuracy, elegance and confidence. Instructors focus specifically on Makharij, Sifaat, Madd, Ghunnah, Noon Sakinah, Meem Sakinah, Qalqalah and Waqf so every student improves their Quran pronunciation step by step.',
      },
    ],
  },
  {
    id: 4,
    name: 'Faham-ul-Quran',
    slug: 'faham-ul-quran',
    badge: 'Understanding the Quran with Clarity and Purpose',
    courses: [
      {
        title: 'Quran Translation Course',
        slug: 'quran-translation-course',
        tagline: 'Understanding the Divine Message Beyond Words',
        level: 'Advanced',
        audience: 'Teens & Adults',
        recommendedPlan: '3 days a week',
        highlights: [
          'Clear word-for-word and contextual translation of Quranic verses',
          'Key Quranic vocabulary and recurring themes explained simply',
          'Encourages thoughtful reflection and daily connection with the Quran',
        ],
        short:
          'The Quran Translation Course helps students understand the meanings and message of the Holy Quran in a simple, clear manner. It is designed for those who wish to go beyond recitation and build real understanding of Allah’s words through reflection and contemplation.',
      },
      {
        title: 'Tafseer Course',
        slug: 'tafseer-course',
        tagline: 'Understanding the Quran Through Context, History, and Divine Wisdom',
        level: 'Advanced',
        audience: 'Teens & Adults',
        recommendedPlan: '2 days a week',
        highlights: [
          'Context of revelation (Shan-e-Nuzool) and historical background',
          'Stories of the Prophets and practical moral wisdom',
          'Structured verse-by-verse explanation for deeper understanding',
        ],
        short:
          'The Tafseer Course helps students understand the Holy Quran through explanation, reflection and genuine guidance. It covers Quranic significance, Shan-e-Nuzool, stories of the Prophets, Islamic history, moral lessons and practical advice to help students connect deeply with Allah’s words.',
      },
    ],
  },
  {
    id: 5,
    name: 'Dirasaat-ul-Islamiyaah',
    slug: 'dirasaat-ul-islamiyaah',
    badge: 'Foundation of Faith, Guidance for Life',
    courses: [
      {
        title: 'Fundamentals of Islamic Studies',
        slug: 'fundamentals-of-islamic-studies',
        tagline: 'Build a strong foundation of Islamic beliefs and practices',
        level: 'Beginner',
        audience: 'Beginners & Reverts',
        recommendedPlan: '3 days a week',
        highlights: [
          'Core Islamic beliefs (Aqeedah) and the five pillars explained clearly',
          'Designed gently for young learners, beginners, and new Muslims',
          'Practical daily manners and purposeful Muslim living',
        ],
        short:
          'This foundational module is designed for beginners, young learners and new Muslims (reverts) who wish to build a strong understanding of Islam from the very beginning. Students are introduced to the essential beliefs of Islam (Aqeedah), developing a firm connection with Allah and clarity about their purpose as Muslims.',
      },
      {
        title: 'Islamic Studies Course',
        slug: 'islamic-studies-course',
        tagline: 'Building Strong Islamic Knowledge Through Faith, History, and Character',
        level: 'Intermediate',
        audience: 'Kids & Adults',
        recommendedPlan: '3 days a week',
        highlights: [
          'Balanced curriculum covering Aqeedah, Seerah, and Islamic history',
          'Character building (Akhlaq) and everyday Islamic etiquette',
          'Structured modules tailored for youngsters and families',
        ],
        short:
          'The Islamic Studies Course helps students develop strong Islamic knowledge through faith, Seerah, Islamic history, character development and practical daily guidance. It suits youngsters, new students, families and adults who want to understand Islam in an easy, structured way.',
      },
      {
        title: 'Salat Course',
        slug: 'salat-course',
        tagline: 'The Pillar of Faith and the Key to Success',
        level: 'Intermediate',
        audience: 'All Ages',
        recommendedPlan: '2 days a week',
        highlights: [
          'Complete practical method of Wudu, Taharah, and five daily prayers',
          'Accurate memorization of Salah recitations and essential duas',
          'Focus on understanding meanings and building Khushu',
        ],
        short:
          'The Salat Course teaches students how to perform Salah in accordance with the Quran and Sunnah. It focuses on Wudu, Taharah, the steps of prayer, essential recitations, the duas and Khushu, as well as daily prayers, so every student can offer Salah confidently and correctly.',
      },
      {
        title: 'Funeral Prayer Course',
        slug: 'funeral-prayer-course',
        tagline: 'Fulfilling a Sacred Duty with Knowledge and Confidence',
        level: 'Intermediate',
        audience: 'Teens & Adults',
        recommendedPlan: '2 days a week',
        highlights: [
          'Step-by-step method and Takbeerat of Salat al-Janazah',
          'Authentic Janazah supplications with pronunciation and meaning',
          'Essential rulings and etiquette of honoring the deceased',
        ],
        short:
          'The Funeral Prayer (Salat al-Janazah) Course teaches the importance, virtues and correct method of performing this essential communal obligation in Islam. Salat al-Janazah is a profound act of mercy and supplication for a deceased Muslim, reflecting the unity, compassion and brotherhood that Islam encourages.',
      },
    ],
  },
  {
    id: 6,
    name: 'Ilm-ul-Hadees',
    slug: 'ilm-ul-hadees',
    badge: 'Connecting Hearts to the Sunnah and the Seerah of the Prophet (ﷺ)',
    courses: [
      {
        title: 'Hadith Course',
        slug: 'hadith-course',
        tagline: 'Timeless Teachings from the words of Prophet Muhammad ﷺ',
        level: 'Advanced',
        audience: 'Teens & Adults',
        recommendedPlan: '2 days a week',
        highlights: [
          'Study 40 carefully chosen authentic Ahadith with Arabic text',
          'Clear translation, context, and source references',
          'Applying Sunnah principles in everyday life and character',
        ],
        short:
          'The Hadith Course helps students study 40 carefully chosen authentic Ahadith with Arabic texts, translations, explanation, context and source references. The program is designed to help students understand the words of the Prophet Muhammad ﷺ and apply the principles of the Sunnah to daily life.',
      },
      {
        title: 'Life of Prophet Muhammad (PBUH)',
        slug: 'life-of-prophet-muhammad-pbuh',
        tagline: 'Learn Seerah and follow the Sunnah',
        level: 'Intermediate',
        audience: 'All Ages',
        recommendedPlan: '2 days a week',
        highlights: [
          'Chronological journey through Makkan and Madinan Seerah',
          'Lessons from the noble character and mercy of the Prophet ﷺ',
          'Practical Sunnah habits for children and adults',
        ],
        short:
          'The Life of Prophet Muhammad ﷺ (PBUH) course helps students understand the wonderful Seerah in a simple and practical manner. Students examine his noble character, his prophethood, the Sunnah and timeless guidance for everyday life.',
      },
    ],
  },
];

export const SYB_COURSE_COUNT = SYB_COURSE_CATEGORIES.reduce(
  (total, category) => total + category.courses.length,
  0
);

export function slugifyCourse(text) {
  const base = String(text || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || `course-${Math.random().toString(36).slice(2, 7)}`;
}

export function findCourseCategory(slug, categories = SYB_COURSE_CATEGORIES) {
  return categories.find((category) =>
    category.courses.some((course) => course.slug === slug)
  );
}

/**
 * Merges built-in SYB_COURSE_CATEGORIES with any admin overrides, custom courses,
 * or archived course flags persisted in `data.courses`.
 */
export function getMergedCourseCatalog(data = {}) {
  const overrides = Array.isArray(data?.courses) ? data.courses : [];
  const overrideBySlug = new Map();
  for (const item of overrides) {
    if (item?.slug) overrideBySlug.set(String(item.slug), item);
  }

  const builtInSlugs = new Set();
  const categories = SYB_COURSE_CATEGORIES.map((category) => {
    const nextCourses = [];
    for (const baseCourse of category.courses) {
      builtInSlugs.add(baseCourse.slug);
      const ov = overrideBySlug.get(baseCourse.slug);
      if (ov?.archived) continue;
      nextCourses.push({
        ...baseCourse,
        ...(ov || {}),
        program: ov?.program || category.name,
        programBadge: ov?.programBadge || category.badge,
        highlights: Array.isArray(ov?.highlights)
          ? ov.highlights
          : Array.isArray(baseCourse.highlights)
            ? baseCourse.highlights
            : [],
        isCustom: false,
      });
    }
    return {
      ...category,
      courses: nextCourses,
    };
  });

  // Allow moving an overridden built-in course to a different program or adding custom courses
  const customOrMoved = [];
  for (const cat of categories) {
    const stay = [];
    for (const c of cat.courses) {
      if (normalize(c.program) !== normalize(cat.name)) {
        customOrMoved.push(c);
      } else {
        stay.push(c);
      }
    }
    cat.courses = stay;
  }

  for (const ov of overrides) {
    if (!ov || ov.archived || builtInSlugs.has(ov.slug)) continue;
    customOrMoved.push({
      slug: ov.slug || slugifyCourse(ov.title),
      title: ov.title || 'Untitled Course',
      tagline: ov.tagline || '',
      short: ov.short || '',
      level: ov.level || 'All Ages',
      audience: ov.audience || 'All Ages',
      recommendedPlan: ov.recommendedPlan || '3 days a week',
      highlights: Array.isArray(ov.highlights) ? ov.highlights : [],
      program: ov.program || 'Academy Programs',
      programBadge: ov.programBadge || 'Custom Academy Program',
      isCustom: true,
    });
  }

  for (const course of customOrMoved) {
    const targetName = course.program || 'Academy Programs';
    let targetCat = categories.find((cat) => normalize(cat.name) === normalize(targetName));
    if (!targetCat) {
      targetCat = {
        id: slugifyCourse(targetName),
        name: targetName,
        slug: slugifyCourse(targetName),
        badge: course.programBadge || 'Specialized Program',
        courses: [],
      };
      categories.push(targetCat);
    }
    targetCat.courses.push(course);
  }

  const nonEmptyCategories = categories.filter((cat) => cat.courses.length > 0);
  const flatCourses = nonEmptyCategories.flatMap((cat) =>
    cat.courses.map((course) => ({
      ...course,
      program: cat.name,
      programSlug: cat.slug,
      programBadge: cat.badge,
    }))
  );

  return {
    categories: nonEmptyCategories,
    courses: flatCourses,
    totalCount: flatCourses.length,
    hasCustomChanges: overrides.length > 0,
  };
}

export function getAllCourseTitles(data = {}) {
  const { courses } = getMergedCourseCatalog(data);
  const seen = new Set();
  const out = [];
  const push = (val) => {
    const s = String(val || '').trim();
    if (!s) return;
    const key = normalize(s);
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push(s);
  };
  for (const c of courses) push(c.title);
  for (const tbl of ['students', 'demos', 'leads', 'intake']) {
    for (const r of data?.[tbl] || []) push(r?.course);
  }
  return out;
}

const COURSE_KEYWORD_ALIASES = {
  'noorani-qaida-english': ['qaida', 'noorani'],
  'noorani-qaida-urdu': ['qaida', 'noorani'],
  'six-kalimas-with-meanings': ['kalima', 'kalimas'],
  'masnoon-duas': ['masnoon', 'dua', 'duas'],
  'nazra-quran-course': ['nazra', 'nazira'],
  'quran-recitation-course': ['recitation', 'qirat', 'tilawah'],
  'tajweed-course': ['tajweed'],
  'quran-translation-course': ['translation', 'tarjuma'],
  'tafseer-course': ['tafseer', 'tafsir'],
  'fundamentals-of-islamic-studies': ['fundamentals', 'aqeedah'],
  'islamic-studies-course': ['islamicstudies', 'islamic'],
  'salat-course': ['salat', 'salah', 'namaz'],
  'funeral-prayer-course': ['funeral', 'janazah'],
  'hadith-course': ['hadith', 'hadees'],
  'life-of-prophet-muhammad-pbuh': ['seerah', 'prophet'],
};

function matchesCourseText(rawText, course) {
  const hay = normalize(rawText);
  if (!hay) return false;
  const titleNorm = normalize(course.title);
  const slugNorm = normalize(course.slug);
  if (titleNorm && (hay.includes(titleNorm) || titleNorm.includes(hay))) return true;
  if (slugNorm && hay.includes(slugNorm)) return true;

  const progNorm = normalize(course.program);
  if (progNorm && hay === progNorm) return true;

  const aliases = COURSE_KEYWORD_ALIASES[course.slug] || [];
  if (aliases.some((kw) => hay.includes(normalize(kw)))) return true;

  // For custom courses, match significant words (>= 4 chars)
  const words = String(course.title || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 5 && !['course', 'quran', 'islamic', 'studies'].includes(w));
  return words.some((w) => hay.includes(w));
}

export function getCourseMetricsMap(data = {}, catalogCourses = []) {
  const map = new Map();
  const enrolledStudents = (data?.students || []).filter((s) => s.status === 'Enrolled');
  const activeDemos = (data?.demos || []).filter((d) => d.status !== 'Cancelled');
  const activeLeads = (data?.leads || []).filter((l) => l.status !== 'Not Interested');
  const activeTeachers = (data?.teachers || []).filter((t) => !t.status || t.status === 'Active');

  for (const course of catalogCourses) {
    map.set(course.slug, {
      students: enrolledStudents.filter((s) => matchesCourseText(s.course, course)),
      demos: activeDemos.filter((d) => matchesCourseText(d.course, course)),
      leads: activeLeads.filter((l) => matchesCourseText(l.course, course)),
      teachers: activeTeachers.filter((t) => matchesCourseText(t.subjects, course)),
    });
  }
  return map;
}

/** Plain-text catalog (no links) for quick copy-paste sharing. */
export function buildCoursesText(categories = SYB_COURSE_CATEGORIES) {
  return categories
    .map((category) => {
      const lines = category.courses.map((course) => `- ${course.title} — ${course.tagline}`);
      return [category.name, ...lines].join('\n');
    })
    .join('\n\n');
}

/**
 * WhatsApp-ready plain-text course message (strictly zero links).
 * @param {object} options
 * @param {Array<{title: string, tagline?: string, short?: string, highlights?: string[], program?: string}>} options.courses
 * @param {boolean} options.includeDetails
 * @param {boolean} options.includeProgram
 * @param {boolean} options.includeTagline
 * @param {boolean} options.includeHighlights
 * @param {boolean} options.includeFeePlans
 * @param {boolean} options.includeBankDetails
 * @param {string} options.recipientName
 * @param {string} options.greeting
 */
export function buildCourseShareText({
  courses = [],
  includeDetails = true,
  includeProgram = true,
  includeTagline = true,
  includeHighlights = false,
  includeFeePlans = false,
  includeBankDetails = false,
  recipientName = '',
  greeting = '',
} = {}) {
  if (!courses.length) return '';
  const groups = new Map();
  for (const course of courses) {
    const key = includeProgram ? course.program || 'Courses' : 'Courses';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(course);
  }
  const blocks = [];
  for (const [program, list] of groups) {
    const lines = [];
    if (includeProgram && program !== 'Courses') lines.push(`*${program}*`);
    for (const course of list) {
      lines.push(
        `• ${course.title}${includeTagline && course.tagline ? ` — ${course.tagline}` : ''}`
      );
      if (includeDetails && course.short) lines.push(`  ${course.short}`);
      if (includeHighlights && Array.isArray(course.highlights) && course.highlights.length) {
        for (const h of course.highlights) lines.push(`  - ${h}`);
      }
    }
    blocks.push(lines.join('\n'));
  }

  const cleanRecipient = String(recipientName || '').trim();
  const header =
    String(greeting || '').trim() ||
    (cleanRecipient
      ? `Assalamu Alaikum ${cleanRecipient}! Here are the courses offered at SYB Hedayat Academy:`
      : 'Assalamu Alaikum! Here are the courses offered at SYB Hedayat Academy:');

  const sections = [header, ...blocks];

  if (includeFeePlans) {
    sections.push(
      [
        'Monthly Fee Plans:',
        ...ACADEMY_FEE_PLANS.map((plan) => `- ${plan.label}: ${plan.formatted}`),
      ].join('\n')
    );
  }

  if (includeBankDetails) {
    sections.push(
      [
        'Bank Account Details for Fee Payment:',
        `Bank: ${ACADEMY_PAYMENT_DETAILS.bankName}`,
        `Account Title: ${ACADEMY_PAYMENT_DETAILS.accountTitle}`,
        `Account Number: ${ACADEMY_PAYMENT_DETAILS.accountNumber}`,
        `IBAN: ${ACADEMY_PAYMENT_DETAILS.iban}`,
        `Branch: ${ACADEMY_PAYMENT_DETAILS.branch}`,
      ].join('\n')
    );
  }

  return sections.join('\n\n');
}
