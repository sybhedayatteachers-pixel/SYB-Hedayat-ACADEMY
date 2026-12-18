import React, { createContext, useContext } from 'react';

export const ROLE_RANK = { Viewer: 0, Attendance: 1, Teacher: 1, Manager: 2, Admin: 3 };

export const ROLE_ORDER = ['Admin', 'Manager', 'Attendance', 'Teacher', 'Viewer'];

export const ROLE_HELP = {
  Admin: 'Full access to all academy sections, teacher payouts, backups, and creating/managing staff accounts.',
  Manager: 'Day-to-day academy operations: admissions, students, attendance, teachers, and Zoom.',
  Attendance: 'Focused on daily classes: mark attendance, schedule coverups, and view timetables.',
  Teacher: 'Teacher login: mark own classes, schedule coverups, and view timetables only.',
  Viewer: 'View-only access: can read and copy information without adding, editing, or deleting.',
};

export const PERMISSION_ITEMS = [
  {
    key: 'attendance',
    label: 'Attendance & Timetable',
    description: 'Mark class attendance, manage weekly schedules, and schedule coverup classes.',
  },
  {
    key: 'admissions',
    label: 'Leads, Demos & Follow-ups',
    description: 'Manage inquiries, book demo classes, and handle enrollment follow-ups.',
  },
  {
    key: 'students',
    label: 'Students & Courses',
    description: 'Enroll or update student profiles, timings, and academy courses.',
  },
  {
    key: 'teachers',
    label: 'Teachers & Zoom',
    description: 'Manage teacher profiles, Zoom accounts, and Zoom meetings.',
  },
  {
    key: 'finance',
    label: 'Fees & Teacher Payouts',
    description: 'Confirm fee payments, update payment plans, and view teacher payouts.',
  },
  {
    key: 'messaging',
    label: 'Tasks, Events & WhatsApp',
    description: 'Manage tasks and events, use WhatsApp Inbox/Bot, and apply assistant updates.',
  },
  {
    key: 'deleteRecords',
    label: 'Delete Records',
    description: 'Permanently delete students, demos, leads, classes, or tasks.',
  },
  {
    key: 'manageBackups',
    label: 'Backups & Imports',
    description: 'Restore backup files and import spreadsheets from Settings.',
  },
];

export const ROLE_PERMISSION_PRESETS = {
  Admin: {
    attendance: true,
    admissions: true,
    students: true,
    teachers: true,
    finance: true,
    messaging: true,
    deleteRecords: true,
    manageBackups: true,
  },
  Manager: {
    attendance: true,
    admissions: true,
    students: true,
    teachers: true,
    finance: true,
    messaging: true,
    deleteRecords: false,
    manageBackups: false,
  },
  Attendance: {
    attendance: true,
    admissions: false,
    students: false,
    teachers: false,
    finance: false,
    messaging: true,
    deleteRecords: false,
    manageBackups: false,
  },
  // Teacher login: attendance/timetable work only (mark classes, coverups,
  // own tasks/events). No admissions, students, teachers/Zoom, finance,
  // deletes, backups or WhatsApp control. Kept in sync with
  // functions/api/members.js ROLE_PRESETS.
  Teacher: {
    attendance: true,
    admissions: false,
    students: false,
    teachers: false,
    finance: false,
    messaging: true,
    deleteRecords: false,
    manageBackups: false,
  },
  Viewer: {
    attendance: false,
    admissions: false,
    students: false,
    teachers: false,
    finance: false,
    messaging: false,
    deleteRecords: false,
    manageBackups: false,
  },
};

export const TABLE_PERMISSION_MAP = {
  sessions: 'attendance',
  slots: 'attendance',
  leads: 'admissions',
  demos: 'admissions',
  intake: 'admissions',
  students: 'students',
  teachers: 'teachers',
  zoom: 'teachers',
  zoomMeetings: 'teachers',
  tasks: 'messaging',
  events: 'messaging',
  courses: 'students',
};

// Which app pages/sections each role may SEE in the UI. A page key maps to a
// permission key (or a special gate): the nav entry, mobile bar entry and page
// body are hidden unless the signed-in member has that permission. Pages not
// listed here stay visible to every signed-in member (read-only where the
// role lacks the matching write permission). Signed-out/Preview visitors only
// ever get the limited preview pages — never finance, staff or settings.
//
// Read-only viewers (Viewer role, signed-out/Preview, or any signed-in
// member with no write permission at all) must NEVER see Course details,
// Payment Details, or Lead Messages — neither the pages/nav nor course,
// fee-plan or lead-message content anywhere else in the app. Courses is
// therefore gated on the `students` permission (course management), not
// merely "any write", so Attendance/Teacher logins don't see it either.
export const PAGE_PERMISSION_MAP = {
  'Teacher Payouts': 'finance',
  'Payment Details': 'finance',
  'Lead Messages': 'admissions',
  'Staff Access': '__admin',
  Settings: '__admin',
  'WhatsApp Inbox': 'messaging',
  'WhatsApp Web': 'messaging',
  'WhatsApp Bot': 'messaging',
  'Zoom Meetings': 'teachers',
  'Zoom Accounts': 'teachers',
  Courses: 'students',
};

// AI action -> permission key(s) required to execute it. The SYB Agent (and
// Goal Mode) may only perform actions the signed-in role is allowed to do;
// anything else is refused with a plain-language explanation. Keyed by the
// action type emitted in ```academy-action blocks.
export const AI_ACTION_PERMISSION_MAP = {
  mark_attendance: 'attendance',
  toggle_conducted: 'attendance',
  approve_slot: 'attendance',
  bulk_mark_attendance: 'attendance',
  schedule_coverup_class: 'attendance',
  reschedule_coverup_class: 'attendance',
  cancel_coverup_class: 'attendance',
  add_record: '__table',
  update_record: '__table',
  bulk_update_records: '__table',
  enroll_from_demo: 'students',
  move_to_followup: 'admissions',
  update_followup: 'admissions',
  mark_followup_not_joining: 'admissions',
  confirm_payment_and_enroll: 'finance',
  convert_lead_to_demo: 'admissions',
  complete_task: 'messaging',
  update_task_status: 'messaging',
  add_task_checklist_item: 'messaging',
  toggle_task_checklist_item: 'messaging',
  assign_zoom_accounts: 'teachers',
  create_zoom_meeting: 'teachers',
  send_zoom_links: 'teachers',
  add_course: 'students',
  update_course: 'students',
  delete_course: 'deleteRecords',
  delete_record: 'deleteRecords',
  sync_database_audit: 'manageBackups',
  send_whatsapp_message: 'messaging',
  import_whatsapp_bookings: 'messaging',
  share_demo_view: '__signedIn',
  prepare_lead_message: 'admissions',
  prepare_teacher_info: 'teachers',
  copy_student_info: 'students',
  copy_demo_info: 'admissions',
  copy_demos_list: 'admissions',
  copy_schedule_info: '__signedIn',
  copy_event_info: '__signedIn',
  copy_attendance_info: '__signedIn',
  export_spreadsheet: '__table',
  add_student_link: 'attendance',
  delete_student_link: 'attendance',
  // Copying a saved student link is read-only, so any signed-in team member
  // (including Viewer) may run it — the same rule as share_demo_view.
  share_student_link: '__signedIn',
};

export function aiActionPermissionKey(action) {
  if (!action || typeof action !== 'object') return null;
  if (action.action === 'batch_actions' && Array.isArray(action.actions)) return null; // checked per sub-action
  const mapped = AI_ACTION_PERMISSION_MAP[action.action];
  if (mapped === undefined) return '__none'; // unknown action type: never executable for anyone
  if (mapped === '__table') return TABLE_PERMISSION_MAP[action.table] || '__none';
  return mapped;
}

const lower = (v) => String(v || '').trim().toLowerCase();

export function normalizeRole(role) {
  const r = String(role || '').trim();
  return Object.prototype.hasOwnProperty.call(ROLE_RANK, r) ? r : 'Viewer';
}

export function resolveRolePermissions(role, customPermissions = null) {
  const safeRole = normalizeRole(role);
  const preset = ROLE_PERMISSION_PRESETS[safeRole] || ROLE_PERMISSION_PRESETS.Viewer;
  if (safeRole === 'Admin') return { ...ROLE_PERMISSION_PRESETS.Admin };
  if (safeRole === 'Viewer') return { ...ROLE_PERMISSION_PRESETS.Viewer };
  const custom = customPermissions && typeof customPermissions === 'object' ? customPermissions : {};
  const merged = {};
  for (const item of PERMISSION_ITEMS) {
    merged[item.key] =
      typeof custom[item.key] === 'boolean' ? custom[item.key] : Boolean(preset[item.key]);
  }
  return merged;
}

export function summarizePermissions(role, customPermissions = null) {
  const safeRole = normalizeRole(role);
  if (safeRole === 'Admin') return ['Full Access'];
  if (safeRole === 'Viewer') return ['View Only'];
  const perms = resolveRolePermissions(safeRole, customPermissions);
  const active = PERMISSION_ITEMS.filter((item) => perms[item.key]).map((item) => item.label);
  return active.length ? active : ['View Only'];
}

export function resolveMember({ user, memberRow, users } = {}) {
  if (!user) {
    return {
      id: 'guest',
      name: 'Guest',
      email: '',
      role: 'Viewer',
      rank: 0,
      status: 'Guest',
      isGuest: true,
      permissions: { ...ROLE_PERMISSION_PRESETS.Viewer },
    };
  }

  const email = lower(user.email);
  const safeUsers = Array.isArray(users) ? users.filter((u) => u && typeof u === 'object') : [];
  const local = safeUsers.find((u) => lower(u.email) === email) || null;
  const metadata = user.user_metadata && typeof user.user_metadata === 'object' ? user.user_metadata : {};
  const appMeta = user.app_metadata && typeof user.app_metadata === 'object' ? user.app_metadata : {};

  // If DB constraint only stored 'Attendance' while metadata/local explicitly marks 'Viewer', honor 'Viewer'.
  const dbRole = memberRow?.role ? String(memberRow.role) : '';
  const metaRole = appMeta.role || metadata.role || '';
  const rawRole =
    (dbRole === 'Attendance' && (metaRole === 'Viewer' || local?.role === 'Viewer')
      ? 'Viewer'
      : dbRole) ||
    local?.role ||
    metaRole ||
    'Viewer';
  const role = normalizeRole(rawRole);
  const status = String(memberRow?.status || local?.status || 'Active');
  const memberPerms =
    memberRow?.permissions && typeof memberRow.permissions === 'object' && Object.keys(memberRow.permissions).length
      ? memberRow.permissions
      : null;
  const rawPermissions =
    memberPerms || appMeta.permissions || local?.permissions || metadata.permissions || null;

  return {
    id: user.id,
    name: String(
      memberRow?.name || local?.name || metadata.display_name || email.split('@')[0] || 'Team member'
    ),
    email: String(user.email || local?.email || ''),
    role,
    rank: ROLE_RANK[role] ?? 0,
    status,
    isGuest: false,
    permissions: resolveRolePermissions(role, rawPermissions),
  };
}

export function canEditData(member, hasCloudAuth = false) {
  if (!member) return false;
  if (!hasCloudAuth) return true; // Local-only mode has no account system.
  if (member.isGuest || member.status !== 'Active' || member.rank < 1) return false;
  if (member.rank >= ROLE_RANK.Admin) return true;
  const perms = resolveRolePermissions(member.role, member.permissions);
  return Object.values(perms).some(Boolean);
}

export function hasMemberPermission(member, permissionKey, hasCloudAuth = false) {
  if (!member) return false;
  if (!hasCloudAuth) return true;
  if (member.isGuest || member.status !== 'Active' || member.rank < 1) return false;
  if (member.rank >= ROLE_RANK.Admin) return true;
  const perms = resolveRolePermissions(member.role, member.permissions);
  return Boolean(perms[permissionKey]);
}

export function canEditTable(member, table, hasCloudAuth = false) {
  if (table === 'users') return canManageStaff(member);
  const permKey = TABLE_PERMISSION_MAP[table];
  if (!permKey) return canEditData(member, hasCloudAuth);
  return hasMemberPermission(member, permKey, hasCloudAuth);
}

export function canManageStaff(member) {
  return Boolean(member && member.rank >= ROLE_RANK.Admin && member.status === 'Active');
}

export function canViewAllHistories(member) {
  return Boolean(member && member.rank >= ROLE_RANK.Admin);
}

/** Plain-language label for a permission key (for role-blocked messages). */
export function permissionLabel(permKey) {
  const item = PERMISSION_ITEMS.find((p) => p.key === permKey);
  return item ? item.label : 'this change';
}

/**
 * Can the member execute this AI action type? Uses the per-action permission
 * map so the SYB Agent (Normal + Goal) can never perform a change the
 * signed-in role is not allowed to make in the normal UI either.
 */
export function canMemberRunAiAction(member, action, hasCloudAuth = false) {
  if (!member || !action) return false;
  if (action.action === 'batch_actions' && Array.isArray(action.actions)) {
    return action.actions.length > 0 && action.actions.every((sub) => canMemberRunAiAction(member, sub, hasCloudAuth));
  }
  const key = aiActionPermissionKey(action);
  if (key === '__none') return false;
  if (key === '__signedIn') {
    if (!hasCloudAuth) return true; // Local-only mode has no account system.
    return !member.isGuest && member.status === 'Active';
  }
  if (key === '__admin') return canManageStaff(member);
  return hasMemberPermission(member, key, hasCloudAuth);
}

/** Human-readable list of blocked AI actions (for refusal messages). */
export function blockedAiActions(member, action, hasCloudAuth = false) {
  if (!action) return [];
  const flat = action.action === 'batch_actions' && Array.isArray(action.actions) ? action.actions : [action];
  return flat
    .filter((sub) => !canMemberRunAiAction(member, sub, hasCloudAuth))
    .map((sub) => {
      const key = aiActionPermissionKey(sub);
      const label =
        key === '__signedIn'
          ? 'signed-in access'
          : key === '__admin'
            ? 'administrator access'
            : key === '__none'
              ? 'unsupported action'
              : permissionLabel(key);
      return `${sub.action || 'action'} (${label})`;
    });
}

/**
 * Is this member effectively read-only? True for signed-out/Preview
 * visitors, the Viewer role, disabled/invited members, and any signed-in
 * member whose role/custom permissions grant no write capability at all.
 * Read-only members must not see Course details, Payment Details or Lead
 * Messages anywhere (pages, dashboard cards, palette, record actions,
 * hover previews, or the AI snapshot/prompt).
 */
export function isReadOnlyMember(member, hasCloudAuth = false) {
  if (!member) return true;
  if (!hasCloudAuth) return false; // Local-only mode has no account system.
  return !canEditData(member, hasCloudAuth);
}

/** Can the member see this app page? (Nav/page-body visibility gate.) */
export function canMemberViewPage(member, page, hasCloudAuth = false) {
  const key = PAGE_PERMISSION_MAP[page];
  if (!key) return true;
  // Courses / Payment Details / Lead Messages are never shown read-only.
  if (
    (page === 'Courses' || page === 'Payment Details' || page === 'Lead Messages') &&
    isReadOnlyMember(member, hasCloudAuth)
  ) {
    return false;
  }
  if (key === '__admin') return canManageStaff(member);
  if (key === '__anyWrite') return canEditData(member, hasCloudAuth);
  return hasMemberPermission(member, key, hasCloudAuth);
}

// Teacher logins only see/mark their own classes. A teacher account is linked
// to a teacher record by portal email, Zoom email, or name.
export function linkedTeacherNames(member, data) {
  if (!member || member.isGuest) return [];
  const email = lower(member.email);
  const name = lower(member.name);
  return (data?.teachers || [])
    .filter(
      (t) =>
        (email && [t.webAccount, t.zoom].some((v) => lower(v) === email)) ||
        (name && lower(t.name) === name)
    )
    .map((t) => lower(t.name))
    .filter(Boolean);
}

export function canMemberAccessSession(member, session, data) {
  if (!member || member.role !== 'Teacher') return true;
  const ownNames = linkedTeacherNames(member, data);
  if (!ownNames.length) return false;
  return ownNames.includes(lower(session?.teacher));
}

export function canRemoveMember(actor, target) {
  if (!actor || !target || actor.isGuest) return false;
  if (target.id === actor.id) return false;
  if (target.email && actor.email && lower(target.email) === lower(actor.email)) return false;
  const targetRank = ROLE_RANK[target.role] ?? 0;
  return actor.rank > targetRank;
}

export function canChangeMemberRole(actor, target) {
  if (!actor || !target || actor.isGuest) return false;
  if (target.id === actor.id) return false;
  if (target.email && actor.email && lower(target.email) === lower(actor.email)) return false;
  const targetRank = ROLE_RANK[target.role] ?? 0;
  return actor.rank > targetRank;
}

const DEFAULT_PERMISSIONS = {
  member: {
    id: 'local',
    name: 'Admin',
    email: '',
    role: 'Admin',
    rank: 3,
    status: 'Active',
    isGuest: false,
    permissions: { ...ROLE_PERMISSION_PRESETS.Admin },
  },
  canEdit: true,
  isAdmin: true,
  canManageStaff: true,
  isGuest: false,
  can: () => true,
  canEditTable: () => true,
};

export const PermissionsContext = createContext(DEFAULT_PERMISSIONS);

export function PermissionsProvider({ value, children }) {
  return React.createElement(PermissionsContext.Provider, { value }, children);
}

export function usePermissions() {
  return useContext(PermissionsContext);
}
