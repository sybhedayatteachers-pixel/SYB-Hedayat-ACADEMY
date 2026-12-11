import React, { createContext, useContext } from 'react';

export const ROLE_RANK = { Viewer: 0, Attendance: 1, Manager: 2, Admin: 3 };

export const ROLE_HELP = {
  Admin: 'Full access, including creating accounts and managing staff.',
  Manager: 'Can view and update all academy records.',
  Attendance: 'Can view and update academy records.',
  Viewer: 'Can only view and copy information.',
};

const lower = (v) => String(v || '').trim().toLowerCase();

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
    };
  }

  const email = lower(user.email);
  const local = (users || []).find((u) => lower(u.email) === email) || null;
  const metadata = user.user_metadata || {};
  const role = memberRow?.role || local?.role || metadata.role || 'Attendance';
  const status = memberRow?.status || local?.status || 'Active';

  return {
    id: user.id,
    name: memberRow?.name || local?.name || metadata.display_name || email.split('@')[0] || 'Team member',
    email: user.email || local?.email || '',
    role,
    rank: ROLE_RANK[role] ?? 0,
    status,
    isGuest: false,
  };
}

export function canEditData(member, hasCloudAuth = false) {
  if (!member) return false;
  if (!hasCloudAuth) return true; // Local-only mode has no account system.
  return !member.isGuest && member.status === 'Active' && member.rank >= 1;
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
  const targetRank = ROLE_RANK[target.role] ?? 0;
  return actor.rank > targetRank;
}

export function canChangeMemberRole(actor, target) {
  if (!actor || !target || actor.isGuest) return false;
  if (target.id === actor.id) return false;
  const targetRank = ROLE_RANK[target.role] ?? 0;
  return actor.rank > targetRank;
}

const DEFAULT_PERMISSIONS = {
  member: { id: 'local', name: 'Admin', email: '', role: 'Admin', rank: 3, status: 'Active', isGuest: false },
  canEdit: true,
  isAdmin: true,
  canManageStaff: true,
  isGuest: false,
};

export const PermissionsContext = createContext(DEFAULT_PERMISSIONS);

export function PermissionsProvider({ value, children }) {
  return React.createElement(PermissionsContext.Provider, { value }, children);
}

export function usePermissions() {
  return useContext(PermissionsContext);
}
