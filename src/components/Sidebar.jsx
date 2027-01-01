import React, { memo, useMemo } from 'react';
import { History, LogIn, LogOut, X } from 'lucide-react';

// One accent per navigation group so the sidebar is easy to scan: Daily Work
// stays teal, Admissions & Students is indigo, Staff & Settings is violet.
const SECTION_TONES = {
  'Daily Work': { icon: 'text-teal-600', dot: 'bg-teal-500', label: 'text-teal-700' },
  'Admissions & Students': { icon: 'text-indigo-500', dot: 'bg-indigo-500', label: 'text-indigo-700' },
  'Staff & Settings': { icon: 'text-violet-500', dot: 'bg-violet-500', label: 'text-violet-700' },
};
const DEFAULT_SECTION_TONE = { icon: 'text-muted', dot: 'bg-muted', label: 'text-muted' };

const Sidebar = memo(function Sidebar({
  nav,
  page,
  go,
  counts,
  coursesCount,
  member,
  sync,
  lastSyncAt,
  pendingSaves,
  userDisplayName,
  email,
  authUser,
  backend,
  mobileMenu,
  setMobileMenu,
  collapsed,
  setHistoryOpen,
  enterLogin,
  canViewPage,
}) {
  const filteredNav = useMemo(
    () =>
      nav
        .map(([section, items]) => [
          section,
          items.filter((item) =>
            item[2] ? item[2].some(([label]) => canViewPage(label)) : canViewPage(item[0])
          ),
        ])
        .filter(([, items]) => items.length > 0),
    // Only recompute when role/permissions change, not on data mutations
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nav, member?.id, member?.role]
  );

  return (
    <>
      <aside
        id="primary-navigation"
        className={`fixed inset-y-0 left-0 z-30 flex h-[100dvh] w-60 flex-col overscroll-none border-r border-line bg-white pb-3 pt-4 transition-transform duration-200 lg:translate-x-0 lg:transition-[width] ${
          collapsed ? 'px-3.5 lg:w-16 lg:px-2' : 'px-3.5'
        } ${mobileMenu ? 'translate-x-0 shadow-2xl' : '-translate-x-full'}`}
      >
        <div className={`mb-5 flex items-center gap-3 ${collapsed ? 'px-2 lg:justify-center lg:px-0' : 'px-2'}`}>
          <img src="/Hedayat-favicon.png" alt="SYB Hedayat" className="size-9 shrink-0 rounded-xl object-contain" />
          <div className={`min-w-0 ${collapsed ? 'lg:hidden' : ''}`}>
            <strong className="block break-words font-display text-sm font-bold text-ink">SYB Hedayat</strong>
            <span className="block text-[9px] font-bold tracking-[1.6px] text-muted">ACADEMY DESK</span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenu(false)}
            className="ml-auto grid size-8 place-items-center rounded-lg text-muted hover:bg-pale hover:text-ink lg:hidden"
            aria-label="Close menu"
          >
            <X size={18} />
          </button>
        </div>

        <nav
          aria-label="Main navigation"
          className="min-h-0 flex-1 touch-pan-y space-y-5 overflow-y-auto overscroll-contain [scrollbar-width:none]"
        >
          {filteredNav.map(([section, items]) => {
            const sectionTone = SECTION_TONES[section] || DEFAULT_SECTION_TONE;
            return (
            <div key={section}>
              <div className={`mb-1.5 flex items-center gap-1.5 px-2.5 text-[10px] font-bold uppercase tracking-widest ${sectionTone.label} ${collapsed ? 'lg:justify-center lg:px-0' : ''}`}>
                <span className={`size-1.5 shrink-0 rounded-full ${sectionTone.dot}`} aria-hidden="true" />
                <span className={`break-words ${collapsed ? 'lg:hidden' : ''}`}>{section}</span>
              </div>
              <div className="space-y-0.5">
                {items.map(([label, Icon]) => {
                  const active = page === label || (label === 'Tasks & Events' && (page === 'Tasks' || page === 'Events'));
                  const isTasksEvents = label === 'Tasks & Events';
                  const badge = getBadge(label, counts, coursesCount);
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => go(isTasksEvents ? 'Events' : label)}
                      aria-current={active ? 'page' : undefined}
                      title={collapsed ? label : undefined}
                      aria-label={collapsed ? label : undefined}
                      className={`flex h-9 w-full items-center gap-2.5 rounded-lg text-left text-xs font-medium transition ${
                        collapsed ? 'px-2.5 lg:justify-center lg:px-0' : 'px-2.5'
                      } ${active ? 'bg-mint font-bold text-brand' : 'text-ink/75 hover:bg-pale hover:text-ink'}`}
                    >
                      <span className="relative shrink-0">
                        <Icon size={16} className={active ? 'text-brand' : sectionTone.icon} />
                        {collapsed && badge && (
                          <span className={`absolute -right-1 -top-1 hidden size-2 rounded-full ring-2 ring-white lg:block ${badge.dot}`} aria-hidden="true" />
                        )}
                      </span>
                      <span className={`min-w-0 flex-1 break-words ${collapsed ? 'lg:hidden' : ''}`}>{label === 'Teacher Payouts' ? 'Teachers Salaries' : label}</span>
                      {badge && (
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badge.cls} ${collapsed ? 'lg:hidden' : ''}`}>{badge.val}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
            );
          })}
        </nav>

        <div className="mt-3 shrink-0 space-y-2.5 pt-2">
          <div className={`flex items-center gap-2.5 rounded-xl border border-line bg-pale p-2.5 ${collapsed ? 'lg:justify-center lg:p-1.5' : ''}`}>
            <div
              title={sync}
              className={`size-2 shrink-0 rounded-full ${
                sync === 'All changes saved'
                  ? 'bg-[#3b8063] ring-4 ring-mint'
                  : sync === 'Could not save'
                    ? 'bg-danger ring-4 ring-danger/15'
                    : 'bg-gold ring-4 ring-[#f8f1e5]'
              }`}
            />
            <div className={`min-w-0 flex-1 ${collapsed ? 'lg:hidden' : ''}`}>
              <b className="block break-words text-[11px] font-semibold text-ink">{sync}</b>
              <span className="block break-words text-[10px] text-muted">
                {pendingSaves > 0
                  ? `${pendingSaves} change(s) saving…`
                  : sync === 'All changes saved'
                    ? lastSyncAt
                      ? `Connected · synced ${new Date(lastSyncAt).toLocaleTimeString('en-PK', { hour: '2-digit', minute: '2-digit' })}`
                      : 'Connected online'
                    : 'Saved on this device'}
              </span>
            </div>
            <button
              type="button"
              title="Recent changes"
              aria-label="Recent changes"
              onClick={() => setHistoryOpen(true)}
              className={`grid size-7 shrink-0 place-items-center rounded-lg text-muted hover:bg-mint hover:text-brand ${collapsed ? 'lg:hidden' : ''}`}
            >
              <History size={14} />
            </button>
          </div>

          <div className={`flex items-center gap-2.5 border-t border-line px-1 pt-2.5 ${collapsed ? 'lg:justify-center lg:px-0' : ''}`}>
            <div
              title={collapsed ? `${userDisplayName} · ${email || 'Administrator'}` : undefined}
              className="grid size-8 shrink-0 place-items-center rounded-full bg-mint text-xs font-bold text-brand"
            >
              {userDisplayName[0]?.toUpperCase()}
            </div>
            <div className={`min-w-0 flex-1 ${collapsed ? 'lg:hidden' : ''}`}>
              <b className="block break-words text-xs font-semibold leading-tight text-ink">{userDisplayName}</b>
              <span className="block break-words text-[10px] leading-tight text-muted">{email || 'Administrator'}</span>
            </div>
            {authUser ? (
              <button
                type="button"
                title="Sign out"
                onClick={() => backend?.auth.signOut()}
                className={`grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-pale hover:text-danger ${collapsed ? 'lg:hidden' : ''}`}
              >
                <LogOut size={15} />
              </button>
            ) : backend ? (
              <button
                type="button"
                title="Sign in"
                onClick={enterLogin}
                className={`grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-pale hover:text-brand ${collapsed ? 'lg:hidden' : ''}`}
              >
                <LogIn size={15} />
              </button>
            ) : null}
          </div>
        </div>
      </aside>

      {mobileMenu && (
        <div
          className="fixed inset-0 z-20 touch-none bg-ink/30 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileMenu(false)}
        />
      )}
    </>
  );
});

function getBadge(label, counts, coursesCount) {
  if (label === 'Enrollment Intake' && counts.intakeCount > 0) {
    return { val: counts.intakeCount, cls: 'bg-pale text-muted', dot: 'bg-muted' };
  }
  if (label === 'Attendance' && counts.pendingCount > 0) {
    return { val: counts.pendingCount, cls: 'bg-[#f8f1e5] text-gold', dot: 'bg-gold' };
  }
  if (label === 'Tasks' && counts.openTasksCount > 0) {
    return { val: counts.openTasksCount, cls: 'bg-mint text-brand', dot: 'bg-brand' };
  }
  if (label === 'Events' && counts.todayEventsCount > 0) {
    return { val: counts.todayEventsCount, cls: 'bg-[#edf2f2] text-brand-2', dot: 'bg-brand-2' };
  }
  if (label === 'Issues' && counts.scheduleConflicts > 0) {
    return { val: counts.scheduleConflicts, cls: 'bg-danger/10 text-danger', dot: 'bg-danger' };
  }
  if (label === 'Follow-ups' && counts.followUpTotal > 0) {
    return { val: counts.followUpTotal, cls: 'bg-[#f8f1e5] text-gold', dot: 'bg-gold' };
  }
  if (label === 'Demos' && counts.pendingDemosCount > 0) {
    return { val: counts.pendingDemosCount, cls: 'bg-[#f8f1e5] text-gold', dot: 'bg-gold' };
  }
  if (label === 'Courses') {
    return { val: coursesCount, cls: 'bg-pale text-muted', dot: 'bg-muted' };
  }
  if (label === 'Lead Messages' && counts.newLeadsCount > 0) {
    return { val: counts.newLeadsCount, cls: 'bg-mint text-brand', dot: 'bg-brand' };
  }
  return null;
}

export default Sidebar;
