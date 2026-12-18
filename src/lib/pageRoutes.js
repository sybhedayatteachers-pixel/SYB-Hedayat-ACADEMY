/**
 * Canonical page <-> URL hash routing.
 *
 * The hash is the only thing a refresh keeps, so every page must round-trip
 * exactly: the slug written by `go()` must parse back to the same page.
 * Pages are compared with all punctuation and spacing removed, so
 * `#follow-ups`, `#followups` and `#Follow-Ups` all resolve to "Follow-ups"
 * and `#whatsapp-inbox` resolves to "WhatsApp Inbox" (a plain title-case
 * guess would produce "Follow Ups" / "Whatsapp Inbox" and silently drop the
 * page back to Dashboard on refresh).
 */

export const APP_PAGES = [
  'Dashboard',
  'Tasks',
  'Events',
  'Schedule',
  'Attendance',
  'Reschedule',
  'Issues',
  'Enrollment Intake',
  'Leads',
  'Lead Messages',
  'Student Links',
  'Demos',
  'Follow-ups',
  'Students',
  'Courses',
  'Payment Details',
  'Quick Copy',
  'Teachers',
  'Teacher Payouts',
  'Zoom Accounts',
  'Zoom Meetings',
  'Staff Access',
  'WhatsApp Inbox',
  'WhatsApp Web',
  'WhatsApp Bot',
  'Settings',
];

// Old bookmarks / links that used a different name or a schedule sub-view.
const LEGACY_ROUTES = {
  overview: { page: 'Dashboard' },
  home: { page: 'Dashboard' },
  'student-intake': { page: 'Enrollment Intake' },
  'user-management': { page: 'Staff Access' },
  'daily-schedule': { page: 'Schedule', options: { scheduleTab: 'Daily' } },
  'weekly-schedule': { page: 'Schedule', options: { scheduleTab: 'Weekly' } },
  'class-schedule': { page: 'Schedule', options: { scheduleTab: 'Slots' } },
};

const routeKey = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');

const PAGE_BY_KEY = new Map(APP_PAGES.map((page) => [routeKey(page), page]));

/** URL slug for a page, e.g. "Follow-ups" -> "follow-ups". */
export function pageSlug(page) {
  return String(page || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Parse `location.hash` into `{ page, options }`, or null when it is not an
 * app page (demo filter links are handled separately by demoFilters.js).
 */
export function pageFromHash(hash) {
  const raw = String(hash || '')
    .replace(/^#/, '')
    .split('?')[0]
    .trim()
    .toLowerCase()
    .replace(/^\/+|\/+$/g, '');
  if (!raw) return null;
  const legacy = LEGACY_ROUTES[raw];
  if (legacy) return { page: legacy.page, options: { ...(legacy.options || {}) } };
  const page = PAGE_BY_KEY.get(routeKey(raw));
  return page ? { page, options: {} } : null;
}
