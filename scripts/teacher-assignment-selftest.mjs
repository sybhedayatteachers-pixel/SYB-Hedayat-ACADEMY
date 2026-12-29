// Self-test: the assistant never auto-assigns a teacher the admin did not name.
// Run: node scripts/teacher-assignment-selftest.mjs
import assert from 'node:assert/strict';
import {
  buildSystemPrompt,
  executeAiAction,
  unapprovedTeacherAssignment,
} from '../src/lib/aiEngine.js';

const data = {
  students: [{ id: 'P-1', name: 'Ayesha Khan', teacher: 'Sumaira Malik', status: 'Enrolled' }],
  demos: [{ id: 'D-1', name: 'Bilal Ahmed', teacher: '', status: 'Scheduled', date: '2026-12-30', time: '17:00' }],
  leads: [{ id: 'L-1', name: 'Zaid Ali', status: 'New' }],
  intake: [],
  teachers: [
    { id: 'T-1', name: 'Sumaira Malik', status: 'Active' },
    { id: 'T-2', name: 'Hina Tariq', status: 'Active' },
    { id: 'T-3', name: 'Ayesha Noor', status: 'Active' },
  ],
  sessions: [],
  slots: [],
  zoomMeetings: [],
  tasks: [],
  events: [],
};

// --- Prompt guidance ---
assert.match(buildSystemPrompt(data, {}), /NEVER AUTO-ASSIGN A TEACHER/);

// --- Guard blocks invented teachers across all assignment paths ---
const cases = [
  [{ action: 'add_record', table: 'demos', record: { name: 'Bilal Ahmed', date: '2026-12-30', time: '17:00', teacher: 'Hina Tariq' } }, 'add new demo'],
  [{ action: 'add_record', table: 'students', record: { name: 'Bilal Ahmed', teacher: 'Hina Tariq' } }, 'add new student'],
  [{ action: 'add_demo', record: { name: 'Bilal Ahmed', teacher: 'Hina Tariq' } }, 'add_demo'],
  [{ action: 'update_record', table: 'demos', id: 'D-1', patch: { teacher: 'Hina Tariq' } }, 'update demo teacher'],
  [{ action: 'bulk_update_records', table: 'demos', ids: ['D-1'], patch: { teacher: 'Hina Tariq' } }, 'bulk update teacher'],
  [{ action: 'convert_lead_to_demo', leadId: 'L-1', record: { date: '2026-12-30', time: '17:00', teacher: 'Sumaira Malik' } }, 'convert lead'],
  [{ action: 'enroll_from_demo', demoId: 'D-1', overrides: { teacher: 'Hina Tariq' } }, 'enroll from demo'],
  [{ action: 'confirm_payment_and_enroll', demoId: 'D-1', teacher: 'Hina Tariq', payment: 'Paid', fee: '3000', paymentAmount: '3000' }, 'confirm and enroll'],
  [{ action: 'schedule_coverup_class', studentName: 'Ayesha Khan', date: '2026-12-30', time: '19:00', makeupForDate: '2026-12-28', teacher: 'Hina Tariq' }, 'schedule coverup'],
  [{ action: 'reschedule_coverup_class', coverupId: 'S-9', date: '2026-12-31', time: '19:00', teacher: 'Hina Tariq' }, 'reschedule coverup'],
  [{ action: 'create_zoom_meeting', kind: 'Demo', demoId: 'D-1', date: '2026-12-30', time: '17:00', teacher: 'Hina Tariq' }, 'create zoom meeting'],
  [{ action: 'batch_actions', actions: [{ action: 'update_record', table: 'demos', id: 'D-1', patch: { teacher: 'Hina Tariq' } }] }, 'batch actions'],
];
for (const [action, label] of cases) {
  assert.equal(
    unapprovedTeacherAssignment(action, data, 'Add a demo for Bilal tomorrow at 5 PM'),
    'Hina Tariq' === (action.patch?.teacher || action.record?.teacher || action.overrides?.teacher || action.teacher || action.actions?.[0]?.patch?.teacher)
      ? 'Hina Tariq'
      : 'Sumaira Malik',
    label
  );
}

// --- Named teacher is allowed (English, Roman Urdu, full name, unique first name) ---
assert.equal(
  unapprovedTeacherAssignment(cases[0][0], data, 'Add demo for Bilal tomorrow at 5 with Hina Tariq'),
  null,
  'full teacher name in prompt'
);
assert.equal(
  unapprovedTeacherAssignment(cases[0][0], data, 'Bilal ka demo kal 5 baje Hina Tariq ke sath add karo'),
  null,
  'Roman Urdu prompt naming teacher'
);
assert.equal(
  unapprovedTeacherAssignment(cases[0][0], data, 'Assign Hina for Bilal demo tomorrow'),
  null,
  'unique first name in prompt'
);

// --- Ambiguous first name that belongs to a student must NOT count as naming a teacher ---
assert.equal(
  unapprovedTeacherAssignment(
    { action: 'add_record', table: 'demos', record: { name: 'Bilal Ahmed', teacher: 'Ayesha Noor' } },
    data,
    'Add demo for Ayesha Khan tomorrow'
  ),
  'Ayesha Noor',
  'student name is not a teacher assignment'
);

// --- Keeping an already-saved teacher is not an auto-assignment ---
assert.equal(
  unapprovedTeacherAssignment(
    { action: 'update_record', table: 'students', id: 'P-1', patch: { teacher: 'Sumaira Malik', notes: 'Good progress' } },
    data,
    'Add a note on Ayesha Khan'
  ),
  null,
  'saved teacher preserved'
);
assert.equal(
  unapprovedTeacherAssignment(
    { action: 'add_record', table: 'teachers', record: { name: 'Hina Tariq' } },
    data,
    'Hina Tariq ko teacher add karo'
  ),
  null,
  'creating the teacher record itself'
);

// --- executeAiAction refuses before mutating anything ---
{
  const res = executeAiAction(
    { action: 'update_record', table: 'demos', id: 'D-1', patch: { teacher: 'Hina Tariq' } },
    data,
    null,
    false,
    { userText: 'Bilal ka demo update karo' }
  );
  assert.equal(res.ok, false);
  assert.equal(res.data, data, 'no mutation');
  assert.match(res.summary, /did not name a teacher/);
}
{
  const res = executeAiAction(
    { action: 'update_record', table: 'demos', id: 'D-1', patch: { teacher: 'Hina Tariq' } },
    data,
    null,
    false,
    { userText: 'Bilal ka demo Hina Tariq ke sath update karo' }
  );
  assert.equal(res.ok, true);
}

console.log('teacher-assignment-selftest: all checks passed');
