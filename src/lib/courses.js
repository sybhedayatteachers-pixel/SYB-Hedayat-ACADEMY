// SYB Hedayat Academy course catalog.
// Mirrors the public course listing at https://sybhedayat.com/courses
// (source: https://api.sybhedayat.com/api/courses). Keep this list in sync
// whenever the academy adds, renames, or removes a course.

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
      },
      {
        title: 'Noorani Qaida (Urdu)',
        slug: 'noorani-qaida-urdu',
        tagline: 'A Gentle Guide to Quranic Recitation (with Urdu nuances)',
      },
      {
        title: 'Six Kalimas (with meanings)',
        slug: 'six-kalimas-with-meanings',
        tagline: 'Learn essential Islamic Kalimas with translation',
      },
      {
        title: 'Masnoon Duas',
        slug: 'masnoon-duas',
        tagline: 'Daily life supplications with meaning',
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
      },
      {
        title: 'Tajweed Course',
        slug: 'tajweed-course',
        tagline: 'Perfecting Quran Recitation Through Correct Pronunciation and Beautiful Delivery',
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
      },
      {
        title: 'Tafseer Course',
        slug: 'tafseer-course',
        tagline: 'Understanding the Quran Through Context, History, and Divine Wisdom',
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
      },
      {
        title: 'Islamic Studies Course',
        slug: 'islamic-studies-course',
        tagline: 'Building Strong Islamic Knowledge Through Faith, History, and Character',
      },
      {
        title: 'Salat Course',
        slug: 'salat-course',
        tagline: 'The Pillar of Faith and the Key to Success',
      },
      {
        title: 'Funeral Prayer Course',
        slug: 'funeral-prayer-course',
        tagline: 'Fulfilling a Sacred Duty with Knowledge and Confidence',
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
      },
      {
        title: 'Life of Prophet Muhammad (PBUH)',
        slug: 'life-of-prophet-muhammad-pbuh',
        tagline: 'Learn Seerah and follow the Sunnah',
      },
    ],
  },
];

export const SYB_COURSE_COUNT = SYB_COURSE_CATEGORIES.reduce(
  (total, category) => total + category.courses.length,
  0
);

/** Plain-text catalog (no links) for quick copy-paste sharing. */
export function buildCoursesText() {
  return SYB_COURSE_CATEGORIES.map((category) => {
    const lines = category.courses.map((course) => `- ${course.title} — ${course.tagline}`);
    return [category.name, ...lines].join('\n');
  }).join('\n\n');
}
