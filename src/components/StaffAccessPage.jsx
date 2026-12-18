import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  LoaderCircle,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  PERMISSION_ITEMS,
  ROLE_HELP,
  ROLE_ORDER,
  canChangeMemberRole,
  canRemoveMember,
  normalizeRole,
  resolveRolePermissions,
  summarizePermissions,
  usePermissions,
} from '../lib/permissions.js';
import { Badge, Button, Card, EmptyState, FormSection, ModalShell, PageHeader } from './ui.jsx';

const safeText = (value, fallback = '') => {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return fallback;
};

function generateStrongPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$';
  let out = '';
  for (let i = 0; i < 12; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function PermissionChecklist({ role, permissions, onChange, disabled = false }) {
  const normalizedRole = normalizeRole(role);
  const isLockedRole = normalizedRole === 'Admin' || normalizedRole === 'Viewer' || disabled;
  const resolved = resolveRolePermissions(normalizedRole, permissions);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-ink">What this staff member can do</span>
        <span className="text-[11px] text-muted">
          {normalizedRole === 'Admin'
            ? 'Administrators always have full access'
            : normalizedRole === 'Viewer'
              ? 'Viewers can only read and copy records'
              : 'Customize access for this staff member'}
        </span>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {PERMISSION_ITEMS.map((item) => {
          const checked = Boolean(resolved[item.key]);
          return (
            <label
              key={item.key}
              className={`flex items-start gap-2.5 rounded-xl border p-2.5 text-left transition ${
                checked ? 'border-brand/30 bg-mint/40' : 'border-line bg-pale/50'
              } ${isLockedRole ? 'cursor-not-allowed opacity-75' : 'cursor-pointer hover:border-brand/40'}`}
            >
              <input
                type="checkbox"
                checked={checked}
                disabled={isLockedRole}
                onChange={(e) => onChange?.({ ...resolved, [item.key]: e.target.checked })}
                className="mt-0.5 size-4 shrink-0 accent-brand"
              />
              <span className="min-w-0">
                <b className="block text-xs font-semibold text-ink">{item.label}</b>
                <small className="block text-[11px] leading-snug text-muted">{item.description}</small>
              </span>
            </label>
          );
        })}
      </div>
    </div>
  );
}

export function StaffAccountModal({
  mode = 'create',
  initialMember = null,
  onCreateMember,
  onUpdateMember,
  onClose,
}) {
  const isEdit = mode === 'edit' && Boolean(initialMember);
  const initialRole = normalizeRole(initialMember?.role || 'Manager');

  const [name, setName] = useState(safeText(initialMember?.name));
  const [email, setEmail] = useState(safeText(initialMember?.email));
  const [role, setRole] = useState(initialRole);
  const [status, setStatus] = useState(safeText(initialMember?.status, 'Active') || 'Active');
  const [creationMethod, setCreationMethod] = useState('password');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [permissions, setPermissions] = useState(() =>
    resolveRolePermissions(initialRole, initialMember?.permissions)
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [createdSummary, setCreatedSummary] = useState(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

  const inputCls =
    'mt-1.5 h-10 w-full rounded-lg border border-line bg-pale/50 px-3 text-xs text-ink outline-0 transition focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint';

  const handleRoleChange = (nextRole) => {
    const cleanRole = normalizeRole(nextRole);
    setRole(cleanRole);
    setPermissions(resolveRolePermissions(cleanRole));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanName) {
      setError('Please enter the staff member’s full name.');
      return;
    }
    if (!isEdit && (!cleanEmail || !cleanEmail.includes('@'))) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!isEdit && creationMethod === 'password' && password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    if (isEdit && password && password.length < 6) {
      setError('New password must be at least 6 characters long.');
      return;
    }

    setBusy(true);
    try {
      if (isEdit) {
        const res = await onUpdateMember?.({
          userId: initialMember.user_id || initialMember.id,
          name: cleanName,
          role,
          status,
          permissions,
          ...(password ? { password } : {}),
        });
        if (!res?.ok) {
          setError(res?.error || 'Could not save staff changes.');
          setBusy(false);
          return;
        }
        onClose?.();
      } else {
        const res = await onCreateMember?.({
          name: cleanName,
          email: cleanEmail,
          role,
          mode: creationMethod,
          password: creationMethod === 'password' ? password : '',
          permissions,
        });
        if (!res?.ok) {
          setError(res?.error || 'Could not create staff account.');
          setBusy(false);
          return;
        }
        if (creationMethod === 'password') {
          setCreatedSummary({ name: cleanName, email: cleanEmail, password, role });
          setBusy(false);
          return;
        }
        onClose?.();
      }
    } catch (err) {
      setError(err?.message || 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (createdSummary) {
    const credsText = `SYB Hedayat Academy Desk Login\nName: ${createdSummary.name}\nEmail: ${createdSummary.email}\nPassword: ${createdSummary.password}\nRole: ${createdSummary.role}`;
    return (
      <ModalShell
        eyebrow="STAFF ACCESS"
        title="Staff account created"
        sub="Share these sign-in details securely with your team member."
        maxWidth="max-w-[480px]"
        onClose={onClose}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(credsText);
                  setCopiedCreds(true);
                  setTimeout(() => setCopiedCreds(false), 1800);
                } catch {
                  // ignore clipboard failure
                }
              }}
            >
              {copiedCreds ? <Check size={14} /> : <Copy size={14} />}
              {copiedCreds ? 'Copied details' : 'Copy login details'}
            </Button>
            <Button variant="primary" onClick={onClose}>
              Done
            </Button>
          </>
        }
      >
        <div className="space-y-3 rounded-xl border border-brand/20 bg-mint/40 p-4 text-xs">
          <div>
            <span className="text-[11px] font-medium text-muted">Staff member</span>
            <b className="block text-sm font-bold text-ink">{createdSummary.name}</b>
          </div>
          <div>
            <span className="text-[11px] font-medium text-muted">Email</span>
            <b className="block font-semibold text-ink">{createdSummary.email}</b>
          </div>
          <div>
            <span className="text-[11px] font-medium text-muted">Temporary password</span>
            <b className="block font-mono text-sm font-bold text-brand">{createdSummary.password}</b>
          </div>
          <div>
            <span className="text-[11px] font-medium text-muted">Assigned role</span>
            <b className="block font-semibold text-ink">{createdSummary.role}</b>
          </div>
        </div>
      </ModalShell>
    );
  }

  return (
    <ModalShell
      eyebrow="STAFF ACCESS"
      title={isEdit ? `Edit ${safeText(initialMember?.name, 'staff member')}` : 'Create a staff account'}
      sub={
        isEdit
          ? 'Update their role, permissions, or account status.'
          : 'Add a team member and choose exactly what they can view and edit.'
      }
      maxWidth="max-w-[640px]"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="staff-account-form" variant="primary" disabled={busy}>
            {busy ? (
              <LoaderCircle size={14} className="animate-spin" />
            ) : isEdit ? (
              <Check size={14} />
            ) : (
              <UserPlus size={14} />
            )}
            {isEdit
              ? 'Save changes'
              : creationMethod === 'password'
                ? 'Create account'
                : 'Send invitation'}
          </Button>
        </>
      }
    >
      <form id="staff-account-form" onSubmit={handleSubmit} className="space-y-4">
        {!isEdit && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setCreationMethod('password')}
              className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition ${
                creationMethod === 'password'
                  ? 'border-brand bg-mint/60 text-brand'
                  : 'border-line bg-pale/50 text-ink hover:border-brand/30'
              }`}
            >
              <KeyRound size={16} className="mt-0.5 shrink-0" />
              <span>
                <b className="block text-xs font-bold">Set email &amp; password</b>
                <small className="block text-[11px] text-muted">
                  Ready to sign in immediately without waiting for email links.
                </small>
              </span>
            </button>
            <button
              type="button"
              onClick={() => setCreationMethod('invite')}
              className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition ${
                creationMethod === 'invite'
                  ? 'border-brand bg-mint/60 text-brand'
                  : 'border-line bg-pale/50 text-ink hover:border-brand/30'
              }`}
            >
              <Mail size={16} className="mt-0.5 shrink-0" />
              <span>
                <b className="block text-xs font-bold">Send email invitation</b>
                <small className="block text-[11px] text-muted">
                  Staff member receives an email link to set their own password.
                </small>
              </span>
            </button>
          </div>
        )}

        <FormSection
          title="Staff member"
          desc="Name and the email this person signs in with."
          tone="brand"
          icon={UserPlus}
        >
          <label className="block text-xs font-semibold text-ink">
            Full name <span className="text-danger">*</span>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Ayesha Tariq"
              className={inputCls}
            />
          </label>

          <label className="block text-xs font-semibold text-ink">
            Email address <span className="text-danger">*</span>
            <input
              required
              type="email"
              disabled={isEdit}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="staff@sybhedayat.com"
              className={`${inputCls} ${isEdit ? 'cursor-not-allowed opacity-70' : ''}`}
            />
          </label>
        </FormSection>

        <FormSection
          title="Access & role"
          desc="What this staff member can open and change."
          tone="violet"
          icon={Shield}
        >
          <label className="block text-xs font-semibold text-ink">
            Role
            <select
              value={role}
              onChange={(e) => handleRoleChange(e.target.value)}
              className={inputCls}
            >
              {ROLE_ORDER.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>

          {isEdit ? (
            <label className="block text-xs font-semibold text-ink">
              Account status
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className={inputCls}
              >
                <option value="Active">Active</option>
                <option value="Disabled">Disabled</option>
                <option value="Invited">Invited</option>
              </select>
            </label>
          ) : (
            <div className="rounded-xl border border-line bg-white/60 px-3 py-2.5 text-[11px] leading-relaxed text-muted">
              <b className="block text-xs font-semibold text-ink">{role} role</b>
              <span>{ROLE_HELP[role]}</span>
            </div>
          )}
        </FormSection>

        {(isEdit || creationMethod === 'password') && (
          <FormSection
            title="Password"
            desc={isEdit ? 'Leave blank to keep the current password.' : 'Set the first password for this account.'}
            tone="amber"
            icon={KeyRound}
          >
          <div className="space-y-1.5 sm:col-span-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-ink">
                {isEdit ? 'Reset password (optional)' : 'Initial password'}
                {!isEdit && <span className="ml-0.5 text-danger">*</span>}
              </label>
              <button
                type="button"
                onClick={() => {
                  setPassword(generateStrongPassword());
                  setShowPassword(true);
                }}
                className="text-[11px] font-semibold text-brand hover:underline"
              >
                Generate password
              </button>
            </div>
            <div className="relative flex items-center">
              <input
                type={showPassword ? 'text' : 'password'}
                required={!isEdit && creationMethod === 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isEdit ? 'Leave blank to keep current password' : 'Minimum 6 characters'}
                className={`${inputCls} mt-0 pr-10`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2 grid size-7 place-items-center rounded-md text-muted hover:bg-pale hover:text-ink"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </div>
          </FormSection>
        )}

        <FormSection
          title="Permissions"
          desc="Choose exactly what this staff member can view and edit."
          tone="sky"
          icon={Check}
        >
          <div className="sm:col-span-2">
            <PermissionChecklist role={role} permissions={permissions} onChange={setPermissions} />
          </div>
        </FormSection>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-danger/25 bg-danger/10 px-3 py-2.5 text-xs font-medium text-danger">
            <AlertTriangle size={15} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex items-start gap-2 rounded-xl border border-line bg-pale p-3 text-[11px] leading-relaxed text-muted">
          <Shield size={15} className="mt-0.5 shrink-0 text-brand-2" />
          <span>
            Only authorized staff accounts created here can sign in. Public sign-up remains disabled.
          </span>
        </div>
      </form>
    </ModalShell>
  );
}

export function StaffAccessPage({
  users = [],
  hasCloudAuth = false,
  isSignedIn = false,
  loadingDirectory = false,
  directoryError = '',
  onRefreshMembers,
  onCreateMember,
  onUpdateMember,
  onRemoveMember,
  askPrompt,
}) {
  const { member, canManageStaff } = usePermissions();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [modalState, setModalState] = useState(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState('');
  const [busyRemoveId, setBusyRemoveId] = useState('');

  useEffect(() => {
    if (hasCloudAuth && isSignedIn && onRefreshMembers) {
      onRefreshMembers({ silent: true });
    }
  }, [hasCloudAuth, isSignedIn]);

  const safeUsers = useMemo(() => {
    if (!Array.isArray(users)) return [];
    return users
      .filter((u) => u && typeof u === 'object')
      .map((u, idx) => {
        const role = normalizeRole(safeText(u.role, 'Viewer'));
        return {
          id: safeText(u.id || u.user_id || u.email, `staff-${idx}`),
          user_id: safeText(u.user_id || u.id),
          name: safeText(u.name, safeText(u.email, 'Staff member').split('@')[0] || 'Staff member'),
          email: safeText(u.email),
          role,
          status: safeText(u.status, 'Active') || 'Active',
          permissions: resolveRolePermissions(role, u.permissions),
          lastSignInAt: safeText(u.lastSignInAt),
        };
      });
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return safeUsers.filter((u) => {
      if (statusFilter !== 'All' && u.status.toLowerCase() !== statusFilter.toLowerCase()) {
        return false;
      }
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q) ||
        u.status.toLowerCase().includes(q)
      );
    });
  }, [safeUsers, query, statusFilter]);

  const statusTabs = ['All', 'Active', 'Invited', 'Disabled'];

  const handleConfirmRemove = async (target) => {
    setBusyRemoveId(target.id);
    try {
      await onRemoveMember?.(target);
      setConfirmRemoveId('');
    } finally {
      setBusyRemoveId('');
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="TEAM & PERMISSIONS"
        title="Staff Access"
        sub="Create staff login accounts, assign roles, and control what each team member can view or change."
        primaryAction={
          <>
            {askPrompt && <Button variant="soft" onClick={() => askPrompt('Explain our staff roles (Admin, Manager, Attendance, Viewer) and suggest which role to assign for a new coordinator or attendance staff.')}><Sparkles size={14} /> Ask Assistant</Button>}
            {canManageStaff && <Button variant="primary" onClick={() => setModalState({ mode: 'create' })}><Plus size={15} /> Create staff account</Button>}
          </>
        }
        action={
          <>
            {hasCloudAuth && isSignedIn && onRefreshMembers && (
              <Button
                variant="secondary"
                disabled={loadingDirectory}
                onClick={() => onRefreshMembers({ silent: false })}
              >
                <RefreshCw size={14} className={loadingDirectory ? 'animate-spin' : ''} />
                Refresh
              </Button>
            )}
          </>
        }
      />

      {!canManageStaff && (
        <div className="flex items-start gap-2.5 rounded-xl border border-gold/30 bg-[#fbf7ec] px-4 py-3 text-xs text-[#755d34]">
          <Shield size={16} className="mt-0.5 shrink-0 text-gold" />
          <div>
            <b className="font-bold">View-only staff directory</b>
            <p className="mt-0.5 text-[11px]">
              Only an active Administrator can create new accounts, assign roles, or change staff permissions.
            </p>
          </div>
        </div>
      )}

      {directoryError && (
        <div className="flex items-start gap-2.5 rounded-xl border border-gold/30 bg-[#fbf7ec] px-4 py-3 text-xs text-[#755d34]">
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-gold" />
          <span>{directoryError}</span>
        </div>
      )}

      {/* Role Overview Guide */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {ROLE_ORDER.map((r) => {
          const count = safeUsers.filter((u) => u.role === r && u.status !== 'Disabled').length;
          return (
            <Card key={r} className="p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold text-ink">
                  <Shield size={14} className="text-brand" />
                  {r}
                </span>
                <span className="rounded-full bg-mint px-2 py-0.5 text-[11px] font-bold text-brand">
                  {count}
                </span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-muted">{ROLE_HELP[r]}</p>
            </Card>
          );
        })}
      </div>

      {/* Staff Directory */}
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1">
            {statusTabs.map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                  statusFilter === tab
                    ? 'bg-mint text-brand'
                    : 'text-muted hover:bg-pale hover:text-ink'
                }`}
              >
                {tab}
                {tab === 'All' && <span className="ml-1 text-muted">({safeUsers.length})</span>}
              </button>
            ))}
          </div>

          <div className="flex h-8 items-center gap-1.5 rounded-lg border border-line bg-pale px-2.5 sm:w-60">
            <Search size={14} className="text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, email, or role…"
              className="w-full border-0 bg-transparent text-xs text-ink outline-0 placeholder:text-muted"
            />
          </div>
        </div>

        {filteredUsers.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No staff accounts found"
            sub={
              safeUsers.length
                ? 'Try clearing your search or status filter.'
                : 'Create your first staff account and choose their role and permissions.'
            }
            action={
              canManageStaff && !safeUsers.length ? (
                <Button variant="primary" onClick={() => setModalState({ mode: 'create' })}>
                  <Plus size={14} /> Create staff account
                </Button>
              ) : null
            }
          />
        ) : (
          <div className="divide-y divide-line">
            {filteredUsers.map((u) => {
              const summary = summarizePermissions(u.role, u.permissions);
              const isSelf =
                (member?.id && u.user_id && member.id === u.user_id) ||
                (member?.email && u.email && member.email.toLowerCase() === u.email.toLowerCase());
              const canEditRow = canManageStaff && canChangeMemberRole(member, u);
              const canRemoveRow = canManageStaff && canRemoveMember(member, u);

              return (
                <div
                  key={u.id}
                  className="flex flex-col justify-between gap-3 px-4 py-3.5 transition hover:bg-pale/40 md:flex-row md:items-center"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="grid size-10 shrink-0 place-items-center rounded-full bg-mint text-sm font-bold text-brand">
                      {u.name[0]?.toUpperCase() || 'S'}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <b className="min-w-0 break-words text-sm font-bold text-ink">{u.name}</b>
                        {isSelf && (
                          <span className="rounded-md bg-pale px-1.5 py-0.5 text-[10px] font-semibold text-muted">
                            You
                          </span>
                        )}
                        <Badge status={u.role === 'Admin' ? 'Active' : u.role === 'Viewer' ? 'Pending' : 'Scheduled'}>
                          {u.role}
                        </Badge>
                        <Badge status={u.status}>{u.status}</Badge>
                      </div>

                      <div className="text-xs text-muted">{u.email || 'No email'}</div>

                      <div className="flex flex-wrap items-center gap-1 pt-0.5">
                        {summary.map((label) => (
                          <span
                            key={label}
                            className="inline-flex items-center gap-1 rounded-md border border-line bg-pale/80 px-2 py-0.5 text-[10px] font-medium text-ink"
                          >
                            <UserCheck size={10} className="text-brand" />
                            {label}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  {canManageStaff && (
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {canEditRow ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setModalState({ mode: 'edit', member: u })}
                        >
                          <Edit3 size={13} /> Edit role &amp; access
                        </Button>
                      ) : (
                        <span className="text-[11px] font-medium text-muted">
                          {isSelf ? 'Current admin' : 'Protected admin'}
                        </span>
                      )}

                      {canRemoveRow &&
                        (confirmRemoveId === u.id ? (
                          <div className="flex items-center gap-1.5">
                            <Button
                              size="sm"
                              variant="danger"
                              disabled={busyRemoveId === u.id}
                              onClick={() => handleConfirmRemove(u)}
                            >
                              {busyRemoveId === u.id ? (
                                <LoaderCircle size={13} className="animate-spin" />
                              ) : (
                                <Trash2 size={13} />
                              )}
                              Confirm remove
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setConfirmRemoveId('')}
                            >
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-danger hover:bg-danger/10 hover:text-danger"
                            onClick={() => setConfirmRemoveId(u.id)}
                          >
                            <Trash2 size={13} /> Remove
                          </Button>
                        ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {modalState && (
        <StaffAccountModal
          mode={modalState.mode}
          initialMember={modalState.member || null}
          onCreateMember={onCreateMember}
          onUpdateMember={onUpdateMember}
          onClose={() => setModalState(null)}
        />
      )}
    </div>
  );
}
