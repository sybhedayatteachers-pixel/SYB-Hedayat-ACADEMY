// Plain-text daily academy summary for WhatsApp (no links), reused by the
// Overview "Daily Summary" WhatsApp button. Mirrors the data already shown
// on the dashboard: today's demos/classes, pending attendance, overdue
// tasks, and fee follow-ups awaiting payment.

import { normalize, pktClock, prettyDate } from './constants.js';

export function buildDailyWhatsAppSummary(data, today, labels = {}) {
  const demos = (data?.demos || []).filter((d) => d.date === today && d.status !== 'Cancelled');
  const sessions = (data?.sessions || []).filter(
    (s) => s.date === today && s.type !== 'Demo' && !s.cancelled
  );
  const pendingAttendance = sessions.filter((s) => !s.studentMark || !s.teacherMark);
  const overdueTasks = (data?.tasks || []).filter(
    (t) => t.status !== 'Done' && t.dueDate && t.dueDate < today
  );
  const feePending = (data?.students || []).filter(
    (s) =>
      (s.status === 'Enrolled' || s.status === 'Follow-up') &&
      s.payment &&
      !['Paid', 'Free'].includes(s.payment)
  );

  const timeOf = (r) => pktClock(r.time) || r.time || '';

  const lines = [
    `*SYB Hedayat — Daily Summary (${prettyDate(today)} PKT)*`,
    '',
    `*Today's Demos (${demos.length})*`,
    ...(demos.length
      ? demos.map((d) => `- ${d.name}${d.teacher ? ` · ${d.teacher}` : ' · Teacher pending'}${timeOf(d) ? ` · ${timeOf(d)}` : ''}`)
      : ['- No demos today']),
    '',
    `*Today's Classes (${sessions.length})*`,
    ...(sessions.length
      ? sessions.slice(0, 12).map((s) => {
          const who = s.name || s.studentName || s.student || 'Student';
          const st = s.studentMark ? `${s.studentMark}` : 'Pending mark';
          return `- ${who}${timeOf(s) ? ` · ${timeOf(s)}` : ''} · ${st}`;
        })
      : ['- No classes today']),
    '',
    `*Attendance pending: ${pendingAttendance.length}*`,
    `*Overdue tasks: ${overdueTasks.length}*`,
    ...(overdueTasks.length
      ? overdueTasks.slice(0, 6).map((t) => `- ${t.title || t.name || 'Task'} (due ${prettyDate(t.dueDate)})`)
      : []),
    '',
    `*Fee pending students: ${feePending.length}*`,
    ...(feePending.length
      ? feePending.slice(0, 8).map((s) => `- ${s.name} · ${s.plan || s.fee || 'plan pending'} · ${s.payment}`)
      : []),
  ];

  if (labels.footer) lines.push('', labels.footer);
  return lines.join('\n');
}

export function normalizePhoneDigits(phone) {
  let digits = String(phone || '').replace(/\D/g, '');
  if (digits.startsWith('0') && digits.length === 11) digits = `92${digits.slice(1)}`;
  return digits;
}

// The same person is often stored more than once (demo -> student -> lead), so
// linked records are grouped together before flagging a shared phone number.
const PERSON_LINK_FIELDS = ['sourceDemoId', 'sourceLeadId', 'demoId'];

const linkIdsOf = (record) => {
  const ids = new Set();
  for (const field of PERSON_LINK_FIELDS) {
    const value = String(record?.[field] || '').trim();
    if (value) ids.add(value);
  }
  return ids;
};

const nameTokens = (name) =>
  String(name || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

// Two names describe the same person when they are equal after normalizing, or
// when the first name matches exactly and a later part shares at least four
// leading letters (a spelling variant like "Ayesha Hurrien" / "Ayesha Hurrain",
// never two clearly different people).
export function looksLikeSamePersonName(a, b) {
  const ta = nameTokens(a);
  const tb = nameTokens(b);
  if (!ta.length || !tb.length) return false;
  if (normalize(a) === normalize(b)) return true;
  if (ta[0] !== tb[0]) return false;
  const [ra, rb] = [ta.slice(1), tb.slice(1)];
  if (!ra.length || !rb.length) return false;
  return ra.every((x) =>
    rb.some((y) => x === y || (x.length >= 4 && y.length >= 4 && x.slice(0, 4) === y.slice(0, 4)))
  );
}

// `exclude` is either the edited record's id (legacy) or a descriptor
// `{ id, name, sourceDemoId, sourceLeadId, demoId }`. The person's own records
// (the edited record, records linked to it, or records with the same name) are
// never reported as a duplicate of themselves.
export function findDuplicatePhoneOwner(data, phone, exclude = '') {
  const self = typeof exclude === 'string' ? { id: exclude } : exclude || {};
  const selfId = String(self.id || '');
  const selfLinks = linkIdsOf(self);
  const digits = normalizePhoneDigits(phone);
  if (digits.length < 7) return null;
  const same = (v) => normalizePhoneDigits(v) === digits;
  const collections = [
    ['students', (r) => r.whatsapp || r.phone || r.contact],
    ['demos', (r) => r.whatsapp || r.phone || r.contact],
    ['leads', (r) => r.whatsapp || r.phone || r.contact],
    ['intake', (r) => r.whatsapp || r.phone || r.contact],
    ['teachers', (r) => r.whatsapp || r.phone || r.contact],
  ];
  const isSamePerson = (r) => {
    const id = String(r.id || '');
    if (selfId && id === selfId) return true;
    if (id && selfLinks.has(id)) return true;
    if (selfId && linkIdsOf(r).has(selfId)) return true;
    return looksLikeSamePersonName(self.name, r.name || r.person || r.title);
  };
  for (const [key, pick] of collections) {
    for (const r of data?.[key] || []) {
      if (isSamePerson(r)) continue;
      if (same(pick(r))) {
        return {
          collection: key,
          id: r.id,
          name: r.name || r.person || r.title || 'Existing record',
          status: r.status || '',
        };
      }
    }
  }
  return null;
}
