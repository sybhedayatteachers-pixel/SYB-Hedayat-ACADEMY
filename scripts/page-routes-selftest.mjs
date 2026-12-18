// Page <-> URL hash routing: a refresh must reopen the page the admin was on.
import assert from 'node:assert/strict';
import { APP_PAGES, pageFromHash, pageSlug } from '../src/lib/pageRoutes.js';

let checks = 0;
const ok = (condition, message) => {
  assert.ok(condition, message);
  checks += 1;
};
const eq = (actual, expected, message) => {
  assert.equal(actual, expected, message);
  checks += 1;
};

// 1. Every page round-trips exactly (this is the refresh path).
for (const page of APP_PAGES) {
  const parsed = pageFromHash(`#${pageSlug(page)}`);
  ok(parsed, `${page}: #${pageSlug(page)} must parse`);
  eq(parsed.page, page, `${page}: must reopen the same page`);
}

// 2. The reported bug: multi-word pages used to fall back to Dashboard.
eq(pageFromHash('#follow-ups').page, 'Follow-ups', 'Follow-ups must survive refresh');
eq(pageFromHash('#whatsapp-inbox').page, 'WhatsApp Inbox', 'WhatsApp Inbox must survive refresh');
eq(pageFromHash('#whatsapp-bot').page, 'WhatsApp Bot', 'WhatsApp Bot must survive refresh');
eq(pageFromHash('#whatsapp-web').page, 'WhatsApp Web', 'WhatsApp Web must survive refresh');
eq(pageFromHash('#reschedule').page, 'Reschedule', 'Reschedule must survive refresh');
eq(pageFromHash('#quick-copy').page, 'Quick Copy', 'Quick Copy must survive refresh');
eq(pageFromHash('#enrollment-intake').page, 'Enrollment Intake', 'Enrollment Intake must survive refresh');
eq(pageFromHash('#lead-messages').page, 'Lead Messages', 'Lead Messages must survive refresh');
eq(pageFromHash('#teacher-payouts').page, 'Teacher Payouts', 'Teacher Payouts must survive refresh');

// 3. Hand-typed / older spellings still resolve to the same page.
eq(pageFromHash('#followups').page, 'Follow-ups', 'no hyphen still resolves');
eq(pageFromHash('#Follow-Ups').page, 'Follow-ups', 'case does not matter');
eq(pageFromHash('#whatsapp_inbox').page, 'WhatsApp Inbox', 'underscore still resolves');

// 4. Legacy links keep their extra options.
eq(pageFromHash('#overview').page, 'Dashboard', 'Overview -> Dashboard');
eq(pageFromHash('#student-intake').page, 'Enrollment Intake', 'Student Intake -> Enrollment Intake');
eq(pageFromHash('#user-management').page, 'Staff Access', 'User Management -> Staff Access');
eq(pageFromHash('#daily-schedule').page, 'Schedule', 'legacy daily schedule');
eq(pageFromHash('#daily-schedule').options.scheduleTab, 'Daily', 'legacy daily schedule tab');
eq(pageFromHash('#weekly-schedule').options.scheduleTab, 'Weekly', 'legacy weekly schedule tab');
eq(pageFromHash('#class-schedule').options.scheduleTab, 'Slots', 'legacy slots schedule tab');

// 5. Demo filter links still target Demos; unknown hashes are ignored.
eq(pageFromHash('#demos?status=Pending&when=today').page, 'Demos', 'demo link targets Demos');
eq(pageFromHash('#'), null, 'empty hash');
eq(pageFromHash('#not-a-page'), null, 'unknown page');

// 6. Slugs never contain spaces or punctuation.
for (const page of APP_PAGES) {
  ok(/^[a-z0-9-]+$/.test(pageSlug(page)), `${page}: slug is URL-safe`);
}

console.log(`page-routes self-test: ${checks} checks passed`);
