import React, { createContext, useContext } from 'react';

export const ROLE_RANK = { Viewer: 0, Attendance: 1, Manager: 2, Admin: 3 };

export const ROLE_ORDER = ['Admin', 'Manager', 'Attendance', 'Viewer'];

export const ROLE_HELP = {
  Admin: 'Full access to all academy sections, teacher payouts, backups, and creating/managing staff accounts.',
  Manager: 'Day-to-day academy operations: admissions, students, attendance, teachers, and Zoom.',
  Attendance: 'Focused on daily classes: mark attendance, schedule coverups, and view timetables.',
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
  tasks: 'messaging',
  events: 'messaging',
};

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
