import React, { Suspense, lazy, startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createClient } from '@supabase/supabase-js';
import {
  AlertTriangle,
  Bell,
  Bot,
  CalendarDays as CalendarDaysIcon,
  MessageCircle,
  MessageSquareText,
  BookOpen,
  BookOpenText,
  CalendarDays,
  CalendarRange,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  Eye,
  EyeOff,
  Gamepad2,
  GraduationCap,
  History,
  LayoutDashboard,
  Link,
  Link2,
  ListChecks,
  LoaderCircle,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  PhoneCall,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Shield,
  Sparkles,
  Users,
  Video,
  Wallet,
  X,
} from 'lucide-react';
import './style.css';
import { enrichSalaryRow } from './components/salaryRates.jsx';
import { seed } from './seedData.js';
import {
  CONFIG,
  DATA_VERSION,
  TABLES,
  genId,
  normalize,
  prettyDate,
  shiftDate,
  todayISO,
} from './lib/constants.js';
import {
  DEMO_DATE_FILTERS,
  buildDemoShareLink,
  demoMatchesDateFilter,
  demoMatchesStatusFilter,
  normalizeDemoDateFilter,
  parseDemoHash,
  readDemoLinkFromLocation,
} from './lib/demoFilters.js';
import { pageFromHash, pageSlug } from './lib/pageRoutes.js';
import { toDemoViewRow } from './lib/demoView.js';
import {
  addTaskChecklistItem,
  approveReviewSlot,
  bulkUpdateRecords,
  cancelCoverupClass,
  confirmPaymentAndEnroll,
  convertLeadToDemo,
  createSessionsForDate,
  deleteCourse,
  deleteRecordSynced,
  enrollStudentFromDemo,
  findStudentFor,
  getAttendanceHeadlineCounts,
  getDayActivity,
  getFollowUpPipeline,
  getOverdueSessions,
  getPagePendingIssues,
  getPendingAttendance,
  getScheduleConflicts,
  hydrateAndRepairData,
  markAllPresentForDate,
  markFollowUpNotJoining,
  markSessionAttendance,
  moveToFollowUp,
  restoreDefaultCourses,
  sanitizeSessionRows,
  scheduleCoverupClass,
  toggleSessionConducted,
  toggleSessionReviewed,
  toggleTaskChecklistItem,
  toggleTaskStatus,
  updateCoverupClass,
  updateFollowUpDetails,
  upsertCourse,
  upsertRecord,
} from './lib/syncEngine.js';
import { getMergedCourseCatalog } from './lib/courses.js';
import { deepEqual, mergeAcademyData } from './lib/syncMerge.js';
import { buildKeepaliveSave, decideSaveFailure } from './lib/cloudFlush.js';
import {
  executeAiAction,
  unapprovedTeacherAssignment,
  extractZoomAccountsFromText,
  localFallbackAssistant,
  streamAiResponse,
  stripStreamingActionBlock,
} from './lib/aiEngine.js';
import {
  CHANGE_CLAIM_RE,
  CHANGE_REQUEST_RE,
  CONFIRM_PROMPT_RE,
  runGoalLoop,
} from './lib/goalEngine.js';
import { ChatPanel } from './components/ChatPanel.jsx';
import { ConfirmDialogHost } from './components/ConfirmDialog.jsx';

// A deploy replaces the hashed chunk files, so a tab opened before it can
// request a page chunk that no longer exists ("Failed to fetch dynamically
// imported module"). Reload once to pick up the new index.html instead of
// leaving the section dead. The reason key prevents a reload loop when the
// deployment itself is broken.
const CHUNK_RELOAD_KEY = 'syb_chunk_reload';
let chunkReloadStarted = false;
let spreadsheetModulePromise;

function loadSpreadsheetTools() {
  if (!spreadsheetModulePromise) {
    spreadsheetModulePromise = import('xlsx').catch((error) => {
      spreadsheetModulePromise = null;
      throw error;
    });
  }
  return spreadsheetModulePromise;
}

function reloadForFreshAssets(reason) {
  if (chunkReloadStarted) return true;
  try {
    if (sessionStorage.getItem(CHUNK_RELOAD_KEY) === reason) return false;
    sessionStorage.setItem(CHUNK_RELOAD_KEY, reason);
  } catch {
    // sessionStorage may be blocked; one reload is still safe.
  }
  chunkReloadStarted = true;
  window.location.reload();
  return true;
}

function isChunkLoadError(error) {
  return /failed to fetch dynamically imported module|dynamically imported module|importing a module script failed|chunkloaderror|loading chunk [\d]+ failed|failed to load module script/i.test(
    String(error?.message || error || '')
  );
}

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    reloadForFreshAssets(`preload:${String(event.payload?.message || '')}`);
  });
}

function lazyPage(importFn) {
  return lazy(() =>
    importFn().catch((err) => {
      if (isChunkLoadError(err)) {
        const didReload = reloadForFreshAssets(String(err?.message || 'chunk'));
        if (didReload) return new Promise(() => {});
      }
      return new Promise((resolve, reject) => {
        setTimeout(() => {
          importFn().then(resolve).catch(reject);
        }, 800);
      });
    })
  );
}

// Critical wrappers — tiny, always used
const PageIssueBanner = lazyPage(() => import('./components/PageIssueBanner.jsx').then((m) => ({ default: m.PageIssueBanner })));
const StudentAttendanceModal = lazyPage(() =>
  import('./components/StudentAttendanceModal.jsx').then((m) => ({ default: m.StudentAttendanceModal }))
);
const RecordDetail = lazyPage(() => import('./components/RecordDetail.jsx').then((m) => ({ default: m.RecordDetail })));
const Sidebar = lazyPage(() => import('./components/Sidebar.jsx'));

// Heavy pages — code-split
const OverviewPage = lazyPage(() => import('./components/OverviewPage.jsx').then((m) => ({ default: m.OverviewPage })));
const TasksPage = lazyPage(() => import('./components/TasksPage.jsx').then((m) => ({ default: m.TasksPage })));
const EventsPage = lazyPage(() => import('./components/EventsPage.jsx').then((m) => ({ default: m.EventsPage })));
const SchedulePage = lazyPage(() => import('./components/SchedulePage.jsx').then((m) => ({ default: m.SchedulePage })));
const AttendancePage = lazyPage(() => import('./components/AttendancePage.jsx').then((m) => ({ default: m.AttendancePage })));
const ReschedulePage = lazyPage(() => import('./components/ReschedulePage.jsx').then((m) => ({ default: m.ReschedulePage })));
const IssuesPage = lazyPage(() => import('./components/IssuesPage.jsx').then((m) => ({ default: m.IssuesPage })));
const FollowUpsPage = lazyPage(() => import('./components/FollowUpsPage.jsx').then((m) => ({ default: m.FollowUpsPage })));
const PaymentDetailsPage = lazyPage(() =>
  import('./components/PaymentDetailsPage.jsx').then((m) => ({ default: m.PaymentDetailsPage }))
);
const LeadMessagesPage = lazyPage(() =>
  import('./components/LeadMessagesPage.jsx').then((m) => ({ default: m.LeadMessagesPage }))
);
const StudentLinksPage = lazyPage(() =>
  import('./components/StudentLinksPage.jsx').then((m) => ({ default: m.StudentLinksPage }))
);
const CoursesPage = lazyPage(() => import('./components/CoursesPage.jsx').then((m) => ({ default: m.CoursesPage })));
const TeacherPayoutsPage = lazyPage(() =>
  import('./components/TeacherPayoutsPage.jsx').then((m) => ({ default: m.TeacherPayoutsPage }))
);
const QuickCopyHubPage = lazyPage(() =>
  import('./components/QuickCopyHubPage.jsx').then((m) => ({ default: m.QuickCopyHubPage }))
);
const RecordsPage = lazyPage(() => import('./components/RecordsPage.jsx').then((m) => ({ default: m.RecordsPage })));
const SettingsPage = lazyPage(() => import('./components/SettingsPage.jsx').then((m) => ({ default: m.SettingsPage })));
const StaffAccessPageLazy = lazyPage(() =>
  import('./components/StaffAccessPage.jsx').then((m) => ({ default: m.StaffAccessPage }))
);
const StaffAccountModalLazy = lazyPage(() =>
  import('./components/StaffAccessPage.jsx').then((m) => ({ default: m.StaffAccountModal }))
);
const WhatsAppBotPage = lazyPage(() =>
  import('./components/WhatsAppBotPage.jsx').then((m) => ({ default: m.WhatsAppBotPage }))
);
const WhatsAppInboxPage = lazyPage(() =>
  import('./components/WhatsAppInboxPage.jsx').then((m) => ({ default: m.WhatsAppInboxPage }))
);
const ZoomPage = lazyPage(() => import('./components/ZoomPage.jsx').then((m) => ({ default: m.ZoomPage })));
const ImportModalLazy = lazyPage(() => import('./components/Modals.jsx').then((m) => ({ default: m.ImportModal })));
const QuickAddModalLazy = lazyPage(() => import('./components/Modals.jsx').then((m) => ({ default: m.QuickAddModal })));
const RecordFormModalLazy = lazyPage(() => import('./components/Modals.jsx').then((m) => ({ default: m.RecordFormModal })));

function StaffAccessPage(props) {
  return (
    <Suspense fallback={<div className="p-6"><PageSkeleton cards={2} rows={5} /></div>}>
      <StaffAccessPageLazy {...props} />
    </Suspense>
  );
}
function StaffAccountModal(props) {
  return (
    <Suspense fallback={null}>
      <StaffAccountModalLazy {...props} />
    </Suspense>
  );
}
function ImportModal(props) {
  return (
    <Suspense fallback={null}>
      <ImportModalLazy {...props} />
    </Suspense>
  );
}
function QuickAddModal(props) {
  return (
    <Suspense fallback={null}>
      <QuickAddModalLazy {...props} />
    </Suspense>
  );
}
function RecordFormModal(props) {
  return (
    <Suspense fallback={null}>
      <RecordFormModalLazy {...props} />
    </Suspense>
  );
}
import { deleteStudentLink, upsertStudentLink } from './lib/studentLinks.js';
import {
  addZoomMeeting,
  applyZoomAttendance,
  buildStoredMeeting,
  createZoomMeeting,
  deleteZoomMeeting,
  findZoomMeeting,
  getZoomParticipants,
  getZoomStatus,
  meetingShareTargets,
  participantsFromReport,
  patchZoomMeeting,
  pktDateTimeToIso,
  reconcileZoomEvents,
  removeZoomMeeting,
  sendWhatsAppMessage,
  setZoomAccessTokenProvider,
  updateZoomMeeting,
} from './lib/zoom.js';
import {
  AppShellSkeleton,
  Badge,
  Button,
  ModalShell,
  PageSkeleton,
  SidebarSkeleton,
  TableSkeleton,
  Toast,
  ToastStack,
  useBodyScrollLock,
} from './components/ui.jsx';
import {
  PAGE_PERMISSION_MAP,
  PermissionsProvider,
  TABLE_PERMISSION_MAP,
  blockedAiActions,
  canEditData,
  canEditTable,
  canManageStaff,
  canMemberAccessSession,
  canMemberViewPage,
  canRemoveMember,
  canViewAllHistories,
  hasMemberPermission,
  isReadOnlyMember,
  linkedTeacherNames,
  permissionLabel,
  resolveMember,
} from './lib/permissions.js';
import { printScheduleSheet } from './lib/printDocs.js';
import { buildDailyWhatsAppSummary } from './lib/dailyWhatsApp.js';
import {
  appendMessages,
  conversationToChat,
  createConversation,
  upsertConversation,
  visibleConversations,
} from './lib/chatHistory.js';

// ── Database-only data ────────────────────────────────────────────────────
// The shared Supabase database is the ONLY store for academy data: every
// create/read/update/delete goes to the `academy_state` row and is loaded
// back from there. Nothing academy-related is read from or written to
// localStorage (UI preferences such as chat layout/theme may still use it —
// they are not academy data and never affect records). The optimistic-
// concurrency base below is kept in memory only for this session.
function readCloudBase() {
  return null;
}

function writeCloudBase() {
  // In-memory only: the base snapshot lives in cloudBaseRef for this
  // session. Deliberately no localStorage write — the database is truth.
}

function downloadAcademyBackup(data, tag = 'device-copy') {
  try {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `syb-academy-${tag}-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    return true;
  } catch {
    return false;
  }
}

async function copyToClipboard(text) {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the textarea fallback below.
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

// Horoscope-free view-only shell used for signed-out demo links. It must
// never offer editing: every control here is read-only by construction.
// Plain-language connection banner. The shared database is the single
// source of truth, so this banner never asks the admin to pick between
// copies: it only reports connection problems (device-only mode, or a
// change that could not be saved online yet and will be retried).
function SyncStatusBanner({
  backendAvailable,
  authReady,
  signedIn,
  sync,
  cloudError,
  onRetry,
  onDownloadLocal,
}) {
  if (authReady && !backendAvailable) {
    return (
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gold/30 bg-[#fbf7ec] px-4 py-2.5 text-xs text-[#755d34]">
        <span>
          <b className="font-semibold">This device only:</b> the shared database is not connected, so
          changes stay in this browser. Sign in on a connected deployment to share them with the team.
        </span>
        <button
          type="button"
          onClick={onDownloadLocal}
          className="rounded-lg border border-gold/30 bg-white px-3 py-1 text-[11px] font-semibold text-[#755d34]"
        >
          Save backup
        </button>
      </div>
    );
  }

  if (signedIn && (sync === 'Could not save' || sync === 'Could not load')) {
    return (
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-danger/30 bg-danger/5 px-4 py-2.5 text-xs text-danger">
        <span>
          <b className="font-semibold">Not saved online:</b>{' '}
          {cloudError || 'the shared database could not be reached.'} Changes are kept on this
          device and retried automatically.
        </span>
        <span className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onDownloadLocal}
            className="rounded-lg border border-danger/30 bg-white px-3 py-1 text-[11px] font-semibold text-danger"
          >
            Save backup
          </button>
          <button
            type="button"
            onClick={onRetry}
            className="rounded-lg bg-danger px-3 py-1 text-[11px] font-semibold text-white"
          >
            Retry now
          </button>
        </span>
      </div>
    );
  }

  return null;
}

function DemoViewOnlyPage({ demos, today, dateFilter, onDateFilterChange, statusFilter, onStatusFilterChange, query, onQueryChange, loading, error, onRetry, onSignIn }) {
  const [copied, setCopied] = useState(false);
  const tomorrow = shiftDate(today, 1);
  const statusCounts = useMemo(() => {
    const counts = { All: 0, Pending: 0, Past: 0, Enrolled: 0, Cancelled: 0 };
    for (const d of demos || []) {
      counts.All += 1;
      for (const s of ['Pending', 'Past', 'Enrolled', 'Cancelled']) {
        if (demoMatchesStatusFilter(d, s)) counts[s] += 1;
      }
    }
    return counts;
  }, [demos]);
  const dateCounts = useMemo(() => {
    const counts = { All: 0, Today: 0, Tomorrow: 0, Upcoming: 0 };
    for (const d of demos || []) {
      if (!demoMatchesStatusFilter(d, statusFilter)) continue;
      counts.All += 1;
      if (demoMatchesDateFilter(d, 'Today', today)) counts.Today += 1;
      if (demoMatchesDateFilter(d, 'Tomorrow', today)) counts.Tomorrow += 1;
      if (demoMatchesDateFilter(d, 'Upcoming', today)) counts.Upcoming += 1;
    }
    return counts;
  }, [demos, statusFilter, today]);
  const visible = useMemo(
    () =>
      (demos || [])
        .filter((d) => demoMatchesStatusFilter(d, statusFilter))
        .filter((d) => demoMatchesDateFilter(d, dateFilter, today))
        .filter(
          (d) =>
            !query.trim() ||
            [d.name, d.course, d.teacher, d.backup1, d.teacherPreference, d.id]
              .filter(Boolean)
              .some((v) => String(v).toLowerCase().includes(query.trim().toLowerCase()))
        )
        .sort((a, b) => `${a.date || ''} ${a.time || ''}`.localeCompare(`${b.date || ''} ${b.time || ''}`)),
    [demos, statusFilter, dateFilter, today, query]
  );
  const copyLink = async () => {
    const url = buildDemoShareLink({
      origin: window.location.origin,
      pathname: window.location.pathname,
      statusFilter,
      dateFilter,
      query,
    });
    const ok = await copyToClipboard(url);
    setCopied(ok);
    window.setTimeout(() => setCopied(false), 1800);
  };
  const title = dateFilter === 'Today' ? "Today's Demos" : dateFilter === 'Tomorrow' ? "Tomorrow's Demos" : dateFilter === 'Upcoming' ? 'Upcoming Demos' : 'Demos';
  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-16 pt-6 sm:px-6">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <img src="/Hedayat-favicon.png" alt="SYB Hedayat" className="size-10 rounded-xl object-contain" />
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-[1.6px] text-muted">SYB Hedayat Academy Desk</p>
          <h1 className="font-display text-xl font-extrabold text-ink">{title}</h1>
          <p className="text-xs text-muted">
            View only — no sign-in needed. {prettyDate(today)} PKT
          </p>
        </div>
        <button
          type="button"
          onClick={() => { void copyLink(); }}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-white px-3 text-xs font-semibold text-ink transition hover:border-brand/30 hover:bg-pale"
        >
          {copied ? <Check size={14} /> : <Link2 size={14} />} {copied ? 'Link copied' : 'Copy this view link'}
        </button>
        {onSignIn && (
          <button
            type="button"
            onClick={onSignIn}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand px-3 text-xs font-semibold text-white transition hover:bg-brand-2"
          >
            <LogIn size={14} /> Sign in
          </button>
        )}
      </div>

      {/* One-line toolbar: status + date quick filters together, search on
          the right. Narrow screens wrap each group; no sideways scroll. */}
      <div className="mb-4 flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
          <div className="flex min-w-0 flex-wrap items-center gap-1" aria-label="Filter demos by status">
            {['All', 'Pending', 'Past', 'Enrolled', 'Cancelled'].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => onStatusFilterChange(s)}
                aria-pressed={statusFilter === s}
                title={`Show ${s === 'All' ? 'all' : s.toLowerCase()} demos`}
                className={`inline-flex shrink-0 max-w-full items-center gap-1.5 break-words rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold transition ${statusFilter === s ? 'bg-mint text-brand shadow-xs' : 'text-muted hover:bg-pale hover:text-ink'}`}
              >
                <span className="break-words">{s}</span>
                <span className={`rounded-full px-1.5 py-px text-[10px] font-bold leading-tight ${statusFilter === s ? 'bg-brand text-white' : 'bg-pale text-muted'}`}>
                  {s === 'All' ? statusCounts.All : statusCounts[s]}
                </span>
              </button>
            ))}
          </div>

          <span className="hidden h-5 w-px shrink-0 bg-line sm:block" aria-hidden="true" />

          <div className="flex min-w-0 flex-wrap items-center gap-1" aria-label="Filter demos by date">
            <CalendarDays size={13} className="mr-0.5 shrink-0 text-muted" aria-hidden="true" />
            <button
              type="button"
              onClick={() => onDateFilterChange('')}
              aria-pressed={!dateFilter}
              title="Show demos on all dates"
              className={`inline-flex shrink-0 max-w-full items-center gap-1.5 break-words rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold transition ${!dateFilter ? 'bg-brand text-white shadow-xs' : 'border border-line bg-white text-muted hover:border-brand/30 hover:text-ink'}`}
            >
              <span className="break-words">All dates</span>
              <span className={`rounded-full px-1.5 py-px text-[10px] font-bold leading-tight ${!dateFilter ? 'bg-white/20 text-white' : 'bg-pale text-muted'}`}>{dateCounts.All}</span>
            </button>
            {DEMO_DATE_FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                onClick={() => onDateFilterChange(dateFilter === f.value ? '' : f.value)}
                aria-pressed={dateFilter === f.value}
                title={`Show ${f.label.toLowerCase()} demos only — click again for all dates`}
                className={`inline-flex shrink-0 max-w-full items-center gap-1.5 break-words rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold transition ${dateFilter === f.value ? 'bg-brand text-white shadow-xs' : 'border border-line bg-white text-muted hover:border-brand/30 hover:text-ink'}`}
              >
                <span className="break-words">{f.label}</span>
                <span className={`rounded-full px-1.5 py-px text-[10px] font-bold leading-tight ${dateFilter === f.value ? 'bg-white/20 text-white' : 'bg-pale text-muted'}`}>{dateCounts[f.value]}</span>
              </button>
            ))}
          </div>

          <div className="ml-auto flex h-8 min-w-0 items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 focus-within:border-brand-2 max-sm:ml-0 max-sm:w-full sm:w-40">
            <Search size={14} className="shrink-0 text-muted" />
            <input
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder="Search demos…"
              aria-label="Search demos"
              className="w-full min-w-0 border-0 bg-transparent text-xs text-ink outline-0 placeholder:text-muted"
            />
            {query && (
              <button
                type="button"
                onClick={() => onQueryChange('')}
                aria-label="Clear search"
                title="Clear search"
                className="grid size-5 shrink-0 place-items-center rounded-full text-muted transition hover:bg-pale hover:text-brand"
              >
                <X size={12} />
              </button>
            )}
          </div>
        </div>

        {(statusFilter !== 'All' || dateFilter || query.trim()) && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="break-words text-[11px] font-semibold text-muted">
              Showing {visible.length} of {demos?.length || 0}
            </span>
            {statusFilter !== 'All' && (
              <button type="button" onClick={() => onStatusFilterChange('All')} title="Remove the status filter" className="inline-flex items-center gap-1 rounded-full bg-mint px-2 py-0.5 text-[11px] font-semibold text-brand transition hover:bg-brand hover:text-white">
                Status: {statusFilter} <X size={11} />
              </button>
            )}
            {dateFilter && (
              <button type="button" onClick={() => onDateFilterChange('')} title="Remove the date filter" className="inline-flex items-center gap-1 rounded-full bg-brand px-2 py-0.5 text-[11px] font-semibold text-white">
                Date: {dateFilter} <X size={11} />
              </button>
            )}
            {query.trim() && (
              <button type="button" onClick={() => onQueryChange('')} title="Clear the search" className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-2 py-0.5 text-[11px] font-semibold text-muted transition hover:border-brand/30 hover:text-brand">
                Search: “{query.trim()}” <X size={11} />
              </button>
            )}
            <button type="button" onClick={() => { onStatusFilterChange('All'); onDateFilterChange(''); onQueryChange(''); }} aria-label="Clear all filters" title="Clear all filters" className="text-[11px] font-semibold text-brand underline-offset-2 hover:underline">
              Clear all
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="rounded-xl border border-line bg-white" aria-busy="true">
          <span className="sr-only">Loading demos…</span>
          <TableSkeleton rows={6} cols={4} />
        </div>
      ) : error ? (
        <div className="rounded-xl border border-danger/20 bg-danger/10 px-4 py-8 text-center">
          <p className="text-sm font-semibold text-danger">These demos could not be loaded</p>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted">{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-4 inline-flex h-9 items-center rounded-lg bg-brand px-3.5 text-xs font-semibold text-white transition hover:bg-brand-2"
          >
            Try again
          </button>
        </div>
      ) : visible.length === 0 ? (
        <div className="rounded-xl border border-line bg-white px-6 py-14 text-center">
          <CalendarDaysIcon size={28} className="mx-auto text-muted" />
          <p className="mt-3 font-display text-sm font-bold text-ink">No demos found</p>
          <p className="mt-1 text-xs text-muted">
            {dateFilter === 'Today'
              ? `There are no demos on ${prettyDate(today)} with these filters.`
              : dateFilter === 'Tomorrow'
                ? `There are no demos on ${prettyDate(tomorrow)} with these filters.`
                : dateFilter === 'Upcoming'
                  ? `There are no upcoming demos after ${prettyDate(today)} with these filters.`
                  : 'Try a different date, status, or search.'}
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-line bg-white shadow-[0_2px_12px_rgba(23,77,63,0.04)]">
          <div className="divide-y divide-line 2xl:hidden">
            {visible.map((d) => (
              <div key={d.id || `${d.name}-${d.date}-${d.time}`} className="space-y-1.5 p-4">
                <div className="flex items-start justify-between gap-2">
                  <b className="text-sm font-bold text-ink">{d.name || 'Demo'}</b>
                  <span className="rounded-md bg-mint px-2 py-0.5 text-[11px] font-semibold text-brand">{d.status || 'Scheduled'}</span>
                </div>
                <p className="text-xs text-muted">
                  {prettyDate(d.date)}{d.time ? ` · ${d.time}` : ''}
                </p>
                <p className="text-xs text-ink/80">
                  {d.course || 'Course TBD'} · Teacher: {d.teacher || d.backup1 || 'Unassigned'}
                </p>
                {(d.contact || d.whatsapp) && <p className="text-xs text-muted">{d.whatsapp || d.contact}</p>}
              </div>
            ))}
          </div>
          <div className="hidden overflow-hidden 2xl:block">
            <table className="w-full table-fixed border-collapse text-left text-xs">
              <colgroup>
                <col className="w-[20%]" />
                <col className="w-[16%]" />
                <col className="w-[18%]" />
                <col className="w-[16%]" />
                <col className="w-[13%]" />
                <col className="w-[17%]" />
              </colgroup>
              <thead>
                <tr className="border-b border-brand/15 bg-mint/55 text-[11px] font-bold uppercase tracking-wider text-brand/90">
                  <th className="px-4 py-3 align-middle">Student</th>
                  <th className="px-3 py-3 align-middle">Date & Time</th>
                  <th className="px-3 py-3 align-middle">Course</th>
                  <th className="px-3 py-3 align-middle">Teacher</th>
                  <th className="px-3 py-3 align-middle">Phone / WhatsApp</th>
                  <th className="px-3 py-3 align-middle">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {visible.map((d) => (
                  <tr key={d.id || `${d.name}-${d.date}-${d.time}`} className="hover:bg-pale/60">
                    <td className="max-w-0 px-4 py-3 font-semibold text-ink"><span className="block break-words">{d.name || 'Demo'}</span></td>
                    <td className="px-3 py-3 text-ink/85">
                      <span className="block break-words">{prettyDate(d.date)}</span>{d.time ? <span className="block break-words text-[11px] text-muted">{d.time} PKT</span> : null}
                    </td>
                    <td className="max-w-0 px-3 py-3 text-ink/85"><span className="block break-words">{d.course || '—'}</span></td>
                    <td className="max-w-0 px-3 py-3 text-ink/85"><span className="block break-words">{d.teacher || d.backup1 || 'Unassigned'}</span></td>
                    <td className="max-w-0 px-3 py-3 text-ink/85"><span className="block break-all">{d.whatsapp || d.contact || '—'}</span></td>
                    <td className="px-3 py-3 align-middle">
                      <span className="inline-flex rounded-md bg-mint px-2 py-0.5 text-[11px] font-semibold text-brand">{d.status || 'Scheduled'}</span>
                      {d.enrollment === 'Enrolled' && (
                        <span className="ml-1 inline-flex rounded-md bg-mint px-2 py-0.5 text-[11px] font-semibold text-brand">Enrolled</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="border-t border-line px-4 py-3 text-xs text-muted">
            Showing <b className="text-ink">{visible.length}</b> demo{visible.length === 1 ? '' : 's'} · View only — sign in to book, edit, or enroll.
          </div>
        </div>
      )}
    </div>
  );
}

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null, retries: 0 };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    // Keep the alarm visible in the console even when the fallback card
    // replaces the section, so real bugs are traceable from this log.
    console.error('[SYB Desk] Section crashed:', error, info?.componentStack || '');
    // Browser extensions (Grammarly, autofill, translators...) sometimes
    // rewrite React's DOM nodes while a section unmounts. React then
    // throws inside its own commit ("Failed to execute 'removeChild'...")
    // and the boundary catches it — but the section itself is healthy,
    // so remounting it usually recovers cleanly on the first try.
    const message = error?.message || '';
    if (/removeChild|insertBefore|replaceChild|not a child of this node/i.test(message)) {
      if (this.state.retries < 2) {
        this.setState((s) => ({ error: null, retries: s.retries + 1 }));
      }
    } else if (isChunkLoadError(error)) {
      // Stale module URL (dev restart/HMR or a deploy under an open tab).
      // A remount cannot fix it — the rejected lazy import stays cached —
      // so reload once for fresh module URLs (guarded against loops).
      reloadForFreshAssets(message || 'chunk');
    }
  }

  componentDidUpdate(prevProps, prevState) {
    // A healthy remount clears the retry budget so a later, unrelated
    // crash still gets its own automatic recovery attempts.
    if (prevState.error && !this.state.error && this.state.retries > 0) {
      this.setState({ retries: 0 });
    }
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null, retries: 0 });
    }
  }

  retry = () => {
    this.setState({ error: null, retries: 0 });
  };

  render() {
    if (this.state.error) {
      const message = this.state.error?.message || 'An unexpected issue interrupted this view.';
      // Extension DOM tampering (see componentDidCatch) — after the
      // automatic remounts are exhausted, show plain-English recovery
      // instead of dumping the technical message on the user.
      const isDomTamper =
        /removeChild|insertBefore|replaceChild|not a child of this node/i.test(message);
      const isChunkError = isChunkLoadError(this.state.error);
      // A page/modal chunk that suspended during a click used to surface as
      // React #426. Retrying can hit the same cached rejected import, so offer
      // a real reload as the escape hatch.
      const isSuspenseError = /suspended while responding to synchronous input/i.test(message);
      return (
        <div className="mx-auto my-8 max-w-lg rounded-2xl border border-danger/25 bg-white p-6 text-center shadow-sm">
          <div className="mx-auto mb-3 grid size-11 place-items-center rounded-xl bg-danger/10 text-danger">
            <AlertTriangle size={20} />
          </div>
          <h2 className="font-display text-base font-bold text-ink">
            Could not open this section
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-muted">
            {isDomTamper
              ? 'A browser extension changed this page and interrupted it. Please reload the page — if it keeps happening, turn off extensions like Grammarly for this site.'
              : isChunkError
                ? 'A newer version of the app was deployed while this page was open. Reload the page to open this section.'
                : isSuspenseError
                  ? 'This section was still loading when it was opened. Reload the page to open it again.'
                  : message}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {(isChunkError || isSuspenseError) && (
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex h-9 items-center justify-center rounded-lg bg-brand px-3.5 text-xs font-semibold text-white transition hover:bg-brand-2"
              >
                Reload page
              </button>
            )}
            {this.props.onGoHome && (
              <button
                type="button"
                onClick={() => {
                  this.retry();
                  this.props.onGoHome();
                }}
                className="inline-flex h-9 items-center justify-center rounded-lg bg-brand px-3.5 text-xs font-semibold text-white transition hover:bg-brand-2"
              >
                Back to Dashboard
              </button>
            )}
            {!isChunkError && (
              <button
                type="button"
                onClick={this.retry}
                className="inline-flex h-9 items-center justify-center rounded-lg border border-line bg-white px-3.5 text-xs font-semibold text-ink transition hover:bg-pale"
              >
                Try again
              </button>
            )}
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function App() {
  // Database-only: initial data is just the in-memory seed skeleton shown
  // while the shared database copy loads (never persisted, never read from
  // localStorage). As soon as an authorized user signs in, loadCloud()
  // replaces this with the academy_state payload from Supabase.
  const [store, setStore] = useState(() => ({ data: hydrateAndRepairData(seed), mode: 'local' }));
  const [data, setData] = useState(store.data);
  const dataRef = useRef(data);
  dataRef.current = data;
  const [page, setPage] = useState('Dashboard');
  const [scheduleTab, setScheduleTab] = useState('Daily');
  const [attendanceDate, setAttendanceDate] = useState(() => todayISO());
  const [attendanceView, setAttendanceView] = useState('Day');
  const [selected, setSelected] = useState(null);
  const [query, setQuery] = useState('');
  const [globalQuery, setGlobalQuery] = useState('');
  const [filter, setFilter] = useState('All');
  const [modal, setModal] = useState(null);
  const [calendarModal, setCalendarModal] = useState(null);
  const [selectedCourseSlug, setSelectedCourseSlug] = useState('');
  const [toasts, setToasts] = useState([]);
  const toastSeqRef = useRef(0);
  const toastState = toasts[toasts.length - 1] || { message: '', onUndo: null, kind: 'success' };
  const dismissToast = (id) => setToasts((prev) => prev.filter((t) => t.id !== id));
  const pushToast = ({ message, kind = 'success', onUndo, onRetry, durationMs } = {}) => {
    const text = String(message || '').trim();
    if (!text) return null;
    toastSeqRef.current += 1;
    const id = `toast-${Date.now()}-${toastSeqRef.current}`;
    setToasts((prev) => [...prev, { id, message: text, kind, onUndo, onRetry, durationMs }].slice(-3));
    return id;
  };
  const setToastState = (next) => {
    if (!next || !next.message) {
      setToasts([]);
      return;
    }
    setToasts([
      {
        id: `toast-compat-${Date.now()}`,
        message: next.message,
        kind: next.kind || 'success',
        onUndo: next.onUndo,
        onRetry: next.onRetry,
      },
    ]);
  };
  const [paletteIndex, setPaletteIndex] = useState(0);
  const [mobileMenu, setMobileMenu] = useState(false);
  // Collapsible desktop sidebar (icon rail). A UI preference only, remembered
  // on this device like the other view settings.
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem('syb_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('syb_sidebar_collapsed', sidebarCollapsed ? '1' : '0');
    } catch {
      // UI preference only — never academy data
    }
  }, [sidebarCollapsed]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [dailyTasksOpen, setDailyTasksOpen] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState(0);
  const [pendingSaves, setPendingSaves] = useState(0);
  const [uiPrefs, setUiPrefs] = useState(() => {
    try {
      const raw = localStorage.getItem('syb_ui_prefs');
      const parsed = raw ? JSON.parse(raw) : {};
      return {
        density: parsed?.density === 'compact' ? 'compact' : 'comfortable',
        fontSize: ['sm', 'md', 'lg'].includes(parsed?.fontSize) ? parsed.fontSize : 'md',
      };
    } catch {
      return { density: 'comfortable', fontSize: 'md' };
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('syb_ui_prefs', JSON.stringify(uiPrefs));
    } catch {
      // preferences only — never academy data
    }
    const root = document.documentElement;
    if (uiPrefs.fontSize === 'md') root.removeAttribute('data-font-size');
    else root.setAttribute('data-font-size', uiPrefs.fontSize);
    if (uiPrefs.density === 'compact') root.setAttribute('data-density', 'compact');
    else root.removeAttribute('data-density');
  }, [uiPrefs]);
  const notifRef = useRef(null);

  const [paletteRecents, setPaletteRecents] = useState(() => {
    try {
      const raw = localStorage.getItem('syb_palette_recents');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((x) => x && x.title).slice(0, 8) : [];
    } catch {
      return [];
    }
  });
  const rememberPaletteItem = (item) => {
    if (!item || !item.title) return;
    setPaletteRecents((prev) => {
      const next = [
        { id: item.id, group: item.group, title: item.title, sub: item.sub || '' },
        ...prev.filter((x) => x.id !== item.id),
      ].slice(0, 8);
      try {
        localStorage.setItem('syb_palette_recents', JSON.stringify(next));
      } catch {
        // localStorage may be unavailable
      }
      return next;
    });
  };

  const ERROR_TOAST_RE =
    /(could not|failed|cannot|can't|unable|error|invalid|denied|no .*found|not found|only an? (administrator|authorized)|please sign in|sign in .*to|does not allow|no zoom|removed locally|partly applied|missing)/i;
  const WARNING_TOAST_RE = /(already|no changes|nothing to|before you|confirm.*first)/i;

  const detectToastKind = (text) => {
    if (ERROR_TOAST_RE.test(text)) return 'error';
    if (WARNING_TOAST_RE.test(text)) return 'warning';
    return 'success';
  };

  // Undo history: every undoable change records {label, snapshot} so the
  // Recent Changes panel can restore any of the last 20 actions, not just
  // the most recent toast. In-memory only (never academy data in storage).
  const [undoHistory, setUndoHistory] = useState([]);
  const recordUndo = (label, snapshot) => {
    if (!snapshot) return;
    setUndoHistory((prev) =>
      [{ id: `undo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, label: String(label || 'Change').slice(0, 120), at: Date.now(), snapshot }, ...prev].slice(0, 20)
    );
  };
  const restoreUndoEntry = (entry) => {
    if (!entry?.snapshot) return;
    setData(entry.snapshot);
    setUndoHistory((prev) => prev.filter((x) => x.id !== entry.id));
    pushToast({ message: `Undid: ${entry.label}`, kind: 'info' });
  };

  const notify = (message, undoSnapshot = null, options = {}) => {
    const text = String(message || '');
    if (!text) {
      setToasts([]);
      return;
    }
    const kind = options.kind || detectToastKind(text);
    if (undoSnapshot) recordUndo(text, undoSnapshot);
    pushToast({
      message: text,
      kind,
      durationMs: options.durationMs,
      onRetry: options.onRetry,
      onUndo: undoSnapshot
        ? () => {
            setData(undoSnapshot);
            pushToast({ message: 'Undid last change', kind: 'info' });
          }
        : undefined,
    });
  };
  const setToast = (message, options) => notify(message, null, options);
  const showSuccessToast = (message, undoSnapshot = null) => notify(message, undoSnapshot, { kind: 'success' });
  const showErrorToast = (message, onRetry) => notify(message, null, { kind: 'error', onRetry });

  useBodyScrollLock(searchOpen || mobileMenu);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = () => {
      if (mq.matches) setMobileMenu(false);
    };
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else mq.addListener(onChange);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', onChange);
      else mq.removeListener(onChange);
    };
  }, []);

  useEffect(() => {
    if (!searchOpen && !mobileMenu && !notifOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        if (searchOpen) setSearchOpen(false);
        else if (notifOpen) setNotifOpen(false);
        else if (mobileMenu) setMobileMenu(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [searchOpen, mobileMenu, notifOpen]);

  useEffect(() => {
    if (!notifOpen) return undefined;
    const onDown = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [notifOpen]);

  // AI State
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMinimized, setChatMinimized] = useState(false);
  const [chat, setChat] = useState([]);
  const [activeChatId, setActiveChatId] = useState('');
  const [chatText, setChatText] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [pendingAction, setPendingAction] = useState(null);
  const [lastAppliedUndo, setLastAppliedUndo] = useState(null);
  const [queuedChats, setQueuedChats] = useState([]);
  const [aiMode, setAiMode] = useState(() => {
    try {
      const saved = localStorage.getItem('syb_ai_mode');
      if (saved === 'quick' || saved === 'deep' || saved === 'goal') return saved;
    } catch {
      // localStorage may be unavailable
    }
    return 'quick';
  });
  const [activeGoal, setActiveGoal] = useState(null);
  const [replyStyle, setReplyStyle] = useState('detailed');
  const aiAbortRef = useRef(null);
  const aiRateRef = useRef([]);
  const chatRef = useRef(chat);
  const queuedChatsRef = useRef([]);
  const aiBusyRef = useRef(false);
  const dispatchChatRef = useRef(null);
  const skipQueueDrainRef = useRef(false);
  const goalResumeRanRef = useRef(false);

  // Cloud / Auth State
  const fileRef = useRef(null);
  const importTargetRef = useRef('');
  const PASSWORD_RECOVERY_FLAG = 'syb_password_recovery';
  const [passwordRecovery, setPasswordRecovery] = useState(
    () =>
      typeof window !== 'undefined' &&
      sessionStorage.getItem('syb_password_recovery') === '1'
  );
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [recoveryError, setRecoveryError] = useState('');
  const [sync, setSync] = useState('Offline mode');
  const [backend, setBackend] = useState(null);
  const [authState, setAuthState] = useState({ ready: false, user: null, error: '', member: null });
  const [cloudLoaded, setCloudLoaded] = useState(false);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  // Login-only access: there is NO preview mode and NO signed-out demo-view
  // anymore. Without an authorized sign-in the app shows only the login
  // screen — no academy data is ever rendered from a direct link.
  const [previewMode, setPreviewMode] = useState(false);
  const [demoDateFilter, setDemoDateFilter] = useState(() => readDemoLinkFromLocation(window.location).dateFilter);
  const [demoViewState, setDemoViewState] = useState({ loading: false, error: '', demos: [], today: todayISO(), loaded: false });

  // Single way to go to sign-in: drop any demo-view hash params so a copied
  // demo link can never bounce a signed-out visitor into the app.
  const enterLogin = () => {
    try {
      const link = readDemoLinkFromLocation(window.location);
      if (link.isDemoLink) {
        history.replaceState(null, '', `${window.location.pathname}#demos`);
      }
    } catch {
      // Ignore malformed URLs
    }
  };
  const [zoomStatus, setZoomStatus] = useState({ configured: false, loading: true, account: null });
  const [staffDirectoryState, setStaffDirectoryState] = useState({ loading: false, error: '' });
  const lastSavedAtRef = useRef(0);
  const cloudBaseRef = useRef(null); // last shared copy this device knew: { payload, updatedAt }
  const cloudWritableRef = useRef(false); // uploads only after a verified cloud load
  const [cloudWritable, setCloudWritable] = useState(false);
  const [cloudError, setCloudError] = useState('');
  const cloudLoadingRef = useRef(false);
  const saveChainRef = useRef(Promise.resolve());
  const pendingWritesRef = useRef(0); // saves queued or in flight (guards background refresh races)
  const retryTimerRef = useRef(null);
  const retryCountRef = useRef(0);
  const loadedUserIdRef = useRef('');
  const loadCloudRef = useRef(null);
  const backendRef = useRef(null);
  backendRef.current = backend;
  const accessTokenRef = useRef(''); // used by the keepalive flush on tab close
  const broadcastRef = useRef(null); // cross-tab "saved" signal
  const authUserRef = useRef(null);
  authUserRef.current = authState.user;

  const markCloudWritable = (value) => {
    cloudWritableRef.current = value;
    setCloudWritable(value);
  };

  const rememberCloudBase = (payload, updatedAt) => {
    if (!payload || !updatedAt) return;
    cloudBaseRef.current = { payload, updatedAt };
    writeCloudBase(payload, updatedAt);
  };

  const scheduleCloudRetry = () => {
    if (retryTimerRef.current || retryCountRef.current >= 6) return;
    const delay = Math.min(30000, 2000 * 2 ** retryCountRef.current);
    retryTimerRef.current = setTimeout(() => {
      retryTimerRef.current = null;
      retryCountRef.current += 1;
      void loadCloudRef.current?.();
    }, delay);
  };

  // Low-level write with optimistic concurrency: a device may only replace
  // the exact shared version it last saw. If another device saved meanwhile,
  // both versions are merged instead of one silently overwriting the other.
  const writeCloud = async (payload) => {
    const client = backendRef.current;
    if (!client || !authUserRef.current) return { ok: false, error: 'Sign in required.' };
    const base = cloudBaseRef.current;
    const now = new Date().toISOString();

    if (base?.updatedAt) {
      const { data: rows, error } = await client
        .from('academy_state')
        .update({ payload, updated_at: now })
        .eq('id', 'main')
        .eq('updated_at', base.updatedAt)
        .select('updated_at');
      if (error) return { ok: false, error: error.message };
      if (rows?.length) {
        rememberCloudBase(payload, rows[0].updated_at);
        return { ok: true };
      }
    }

    // 0 rows: the row is missing, the shared copy changed, or this account may
    // not write. Read it back and decide instead of forcing an overwrite.
    const { data: record, error: readError } = await client
      .from('academy_state')
      .select('payload, updated_at')
      .eq('id', 'main')
      .maybeSingle();
    if (readError) return { ok: false, error: readError.message };

    if (!record) {
      const { data: inserted, error: insertError } = await client
        .from('academy_state')
        .insert({ id: 'main', payload, updated_at: now })
        .select('updated_at')
        .maybeSingle();
      if (insertError) {
        if (/duplicate|unique/i.test(insertError.message || '')) {
          return { ok: false, error: 'Another device created the shared data at the same moment. Retrying…', retry: true };
        }
        return { ok: false, error: insertError.message };
      }
      rememberCloudBase(payload, inserted?.updated_at || now);
      return { ok: true };
    }

    const remote = record.payload || {};
    const merged = base?.payload ? mergeAcademyData(base.payload, payload, remote) : payload;
    const { data: rows, error: writeError } = await client
      .from('academy_state')
      .update({ payload: merged, updated_at: new Date().toISOString() })
      .eq('id', 'main')
      .eq('updated_at', record.updated_at)
      .select('updated_at');
    if (writeError) return { ok: false, error: writeError.message };
    if (!rows?.length) {
      return {
        ok: false,
        error:
          'Could not save to the shared database. Another device may have saved at the same moment, or this account may not have write access.',
        retry: true,
      };
    }
    rememberCloudBase(merged, rows[0].updated_at);
    if (!deepEqual(merged, payload)) {
      // Other people's changes were merged into what we saved. Bring them into
      // this tab too, re-applying edits made after the snapshot was taken.
      setData((current) => hydrateAndRepairData(mergeAcademyData(payload, current, merged)));
    }
    return { ok: true };
  };

  const queueCloudSave = (payload) => {
    setPendingSaves((n) => n + 1);
    pendingWritesRef.current += 1;
    saveChainRef.current = saveChainRef.current
      .catch(() => {})
      .then(async () => {
        try {
          if (!cloudWritableRef.current) {
            return { ok: false, error: 'Not connected to the shared database yet.' };
          }
          // Always persist the newest in-memory state: a queued save may hold
          // an older snapshot than the data a realtime update just produced,
          // and writing it would silently undo the newer changes.
          const latest = dataRef.current || payload;
          if (cloudBaseRef.current?.payload && deepEqual(latest, cloudBaseRef.current.payload)) {
            setSync('All changes saved');
            return { ok: true };
          }
          setSync('Saving…');
          const result = await writeCloud(latest);
          if (result.ok) {
            retryCountRef.current = 0;
            setCloudError('');
            setSync('All changes saved');
            setLastSyncAt(Date.now());
            broadcastRef.current?.postMessage({
              type: 'saved',
              userId: authUserRef.current?.id || '',
            });
          } else {
            setCloudError(result.error || 'Could not reach the shared database.');
            setSync('Could not save');
            scheduleCloudRetry();
            // Never discard newer changes: roll back only when nothing was
            // edited locally after this save attempt started.
            const base = cloudBaseRef.current;
            const decision = decideSaveFailure({
              current: dataRef.current,
              attempted: latest,
              base,
              retry: Boolean(result.retry),
            });
            if (decision === 'rollback') {
              setData(hydrateAndRepairData(base.payload));
              setToast(
                'This change could not be saved to the database, so it was undone. Please check your connection and try again.',
                { kind: 'error' }
              );
            } else {
              setToast(
                'Could not save yet. Your latest changes are kept and will retry automatically.',
                { kind: 'warning' }
              );
            }
          }
          return result;
        } finally {
          pendingWritesRef.current = Math.max(0, pendingWritesRef.current - 1);
          setPendingSaves((n) => Math.max(0, n - 1));
        }
      });
    return saveChainRef.current;
  };

  // Load the shared copy. The shared database is the single source of
  // truth: a failed read keeps this device's view and retries, and when
  // this device has no common base with the shared copy, the shared copy
  // wins automatically (the device-only copy is downloaded as a backup
  // file first, never uploaded over the shared data).
  const loadCloud = async () => {
    const client = backendRef.current;
    const user = authUserRef.current;
    if (!client) return;
    if (!user) {
      setStore((s) => ({ ...s, mode: 'local' }));
      setSync('Offline mode');
      setCloudLoaded(true);
      return;
    }
    if (cloudLoadingRef.current) return;
    cloudLoadingRef.current = true;
    setCloudLoaded(false);
    try {
      const { data: record, error } = await client
        .from('academy_state')
        .select('payload, updated_at')
        .eq('id', 'main')
        .maybeSingle();
      if (error) {
        // A failed read must NEVER be treated as "no shared data": uploading
        // the local copy here would overwrite newer work from other devices.
        markCloudWritable(false);
        setSync('Could not load');
        setCloudError(error.message || 'Could not reach the shared database.');
        setStore((s) => ({ ...s, mode: 'local' }));
        setToast(
          `Could not load the shared academy data (${error.message || 'connection problem'}). This device keeps working and will retry.`,
          { kind: 'error' }
        );
        scheduleCloudRetry();
        return;
      }
      retryCountRef.current = 0;

      if (!record?.payload) {
        // Nothing online yet: publish this device's data as the shared copy.
        markCloudWritable(true);
        setStore((s) => ({ ...s, mode: 'cloud' }));
        const result = await writeCloud(dataRef.current);
        if (result.ok) {
          setSync('All changes saved');
          setToast('Academy data saved online');
        } else {
          setSync('Could not save');
          setCloudError(result.error || '');
          scheduleCloudRetry();
        }
        return;
      }

      const remoteRaw = record.payload;
      const remote = hydrateAndRepairData(remoteRaw);
      const local = dataRef.current;
      const base = cloudBaseRef.current || readCloudBase();
      const remoteVersion = remoteRaw.version || 1;

      // Keep the shared copy in step with the current schema first.
      let sharedUpdatedAt = record.updated_at;
      if (remoteVersion < DATA_VERSION) {
        const { data: rows, error: migrateError } = await client
          .from('academy_state')
          .update({ payload: remote, updated_at: new Date().toISOString() })
          .eq('id', 'main')
          .eq('updated_at', record.updated_at)
          .select('updated_at');
        if (!migrateError && rows?.[0]?.updated_at) sharedUpdatedAt = rows[0].updated_at;
      }

      markCloudWritable(true);
      setStore((s) => ({ ...s, mode: 'cloud' }));

      if (deepEqual(local, remote)) {
        rememberCloudBase(remote, sharedUpdatedAt);
        setData(remote);
        setSync('All changes saved');
        return;
      }

      if (base?.payload) {
        // We know the version both sides started from: keep both sets of changes.
        rememberCloudBase(remote, sharedUpdatedAt);
        const merged = hydrateAndRepairData(mergeAcademyData(base.payload, local, remote));
        setData(merged);
        setSync(deepEqual(merged, remote) ? 'All changes saved' : 'Saving…');
        if (!deepEqual(local, base.payload)) {
          setToast('This device’s changes were combined with the online academy data.');
        }
        return;
      }

      if (deepEqual(local, hydrateAndRepairData(seed))) {
        // Fresh device with nothing of its own: just take the shared copy.
        rememberCloudBase(remote, sharedUpdatedAt);
        setData(remote);
        setSync('All changes saved');
        return;
      }

      // No common base and real data on both sides: the shared database
      // is the single source of truth, so it wins automatically. The
      // copy that exists only on this device is downloaded as a backup
      // file first (never sent online over the shared data), then this
      // device shows the shared copy and saves against it from now on.
      console.warn(
        '[SYB sync] No common base with the shared database; using the shared copy. Device-only copy downloaded as a backup file.'
      );
      downloadAcademyBackup(local, 'device-copy');
      rememberCloudBase(remote, sharedUpdatedAt);
      setData(remote);
      setSync('All changes saved');
      setToast(
        'This device now shows the shared academy data. The copy that was only on this device was downloaded as a backup file.',
        { kind: 'info' }
      );
    } catch (err) {
      markCloudWritable(false);
      setSync('Could not load');
      setCloudError(err?.message || 'Connection problem');
      scheduleCloudRetry();
    } finally {
      cloudLoadingRef.current = false;
      setCloudLoaded(true);
    }
  };
  loadCloudRef.current = loadCloud;

  // Pull the shared copy again without disturbing unsaved work. Realtime can
  // silently stop (tab throttled, socket dropped, publication missing), which
  // used to leave one admin's attendance marks invisible on other devices
  // until a manual reload. Polling + focus refresh makes cross-admin sync
  // eventual even when the live socket is unavailable.
  const refreshFromCloud = async () => {
    const client = backendRef.current;
    if (!client || !authUserRef.current || !cloudWritableRef.current) return;
    if (cloudLoadingRef.current || pendingWritesRef.current > 0) return;
    const base = cloudBaseRef.current;
    if (!base?.updatedAt) return;
    try {
      const { data: record, error } = await client
        .from('academy_state')
        .select('payload, updated_at')
        .eq('id', 'main')
        .maybeSingle();
      if (error || !record?.payload) return;
      // A save may have started while we were waiting for the read.
      if (pendingWritesRef.current > 0 || cloudBaseRef.current?.updatedAt !== base.updatedAt) return;
      const remote = hydrateAndRepairData(record.payload);
      // Compare content instead of the timestamp: clock skew (or two saves in
      // the same millisecond) must not hide a real update.
      if (deepEqual(remote, base.payload)) {
        rememberCloudBase(remote, record.updated_at || base.updatedAt);
        return;
      }
      const local = dataRef.current;
      const merged = hydrateAndRepairData(mergeAcademyData(base.payload, local, remote));
      rememberCloudBase(remote, record.updated_at);
      if (!deepEqual(merged, local)) setData(merged);
      setSync('All changes saved');
    } catch {
      // Keep working; the next tick retries.
    }
  };
  const refreshFromCloudRef = useRef(null);
  refreshFromCloudRef.current = refreshFromCloud;

  const retryCloudNow = () => {
    retryCountRef.current = 0;
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    if (!cloudWritableRef.current) void loadCloud();
    else void queueCloudSave(dataRef.current);
  };

  // Database-only: academy data is NEVER persisted to localStorage. The
  // in-memory `data` state is a working view of the shared database row;
  // the debounced cloud save below is the single write path, and the
  // rollback effect right after it restores the database copy whenever a
  // save fails, so the database always stays the source of truth.

  // Initialize Supabase Auth & Load Cloud State
  useEffect(() => {
    const url = CONFIG.supabaseUrl;
    const anon = CONFIG.supabaseAnonKey;
    if (!url || !anon) {
      setAuthState({ ready: true, user: null, error: '' });
      setCloudLoaded(true);
      return undefined;
    }

    const client = createClient(url, anon);
    setBackend(client);
    let cachedToken = '';
    setZoomAccessTokenProvider(() => cachedToken);
    client.auth.getSession().then(({ data }) => {
      cachedToken = data?.session?.access_token || '';
      accessTokenRef.current = cachedToken;
    }).catch(() => {});
    const { data: zoomAuthSub } = client.auth.onAuthStateChange((_event, session) => {
      cachedToken = session?.access_token || '';
      accessTokenRef.current = cachedToken;
    });

    const loadMemberRole = async (user) => {
      if (!user) {
        setAuthState((s) => ({ ...s, member: null }));
        return;
      }
      try {
        let { data: memberRow, error: memberErr } = await client
          .from('academy_members')
          .select('role,status,name,email,permissions')
          .eq('user_id', user.id)
          .maybeSingle();
        if (memberErr) {
          const fb = await client
            .from('academy_members')
            .select('role,status,name,email')
            .eq('user_id', user.id)
            .maybeSingle();
          memberRow = fb.data || null;
        }
        setAuthState((s) => (s.user?.id === user.id ? { ...s, member: memberRow || null } : s));
      } catch {
        setAuthState((s) => (s.user?.id === user.id ? { ...s, member: null } : s));
      }
    };

    client.auth.getSession().then(({ data: sessionData }) => {
      const user = sessionData.session?.user || null;
      setAuthState({ ready: true, user, error: '', member: null });
      if (user) loadMemberRole(user);
    });

    const { data: sub } = client.auth.onAuthStateChange((event, session) => {
      accessTokenRef.current = session?.access_token || '';
      const user = session?.user || null;
      if (event === 'PASSWORD_RECOVERY') {
        // Staff returned from the reset email link — keep them on the
        // "set new password" screen instead of dropping into the app.
        sessionStorage.setItem(PASSWORD_RECOVERY_FLAG, '1');
        setPasswordRecovery(true);
        setAuthState((s) => ({ ...s, ready: true, user, member: null }));
        return;
      }
      setAuthState((s) => ({ ...s, ready: true, user, member: user ? s.member : null }));
      if (event === 'SIGNED_IN' || event === 'USER_UPDATED') loadMemberRole(user);
    });

    return () => {
      sub.subscription.unsubscribe();
      zoomAuthSub.subscription.unsubscribe();
      setZoomAccessTokenProvider(null);
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    };
  }, []);

  // Load the shared copy whenever an account becomes available. Kept separate
  // from the auth setup so a failed load can retry without recreating the client.
  useEffect(() => {
    if (!backend || !authState.ready) return;
    const user = authState.user;
    if (!user) {
      loadedUserIdRef.current = '';
      markCloudWritable(false);
      setStore((s) => ({ ...s, mode: 'local' }));
      setSync('Offline mode');
      return;
    }
    if (loadedUserIdRef.current === user.id) return;
    loadedUserIdRef.current = user.id;
    void loadCloud();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backend, authState.user, authState.ready]);

  // Debounced Cloud Save
  useEffect(() => {
    if (!backend || !authState.user || !cloudLoaded || !cloudWritable) return undefined;
    const base = cloudBaseRef.current;
    if (base && deepEqual(data, base.payload)) {
      setSync('All changes saved');
      return undefined;
    }
    setSync('Saving…');
    const timer = setTimeout(() => {
      lastSavedAtRef.current = Date.now();
      void queueCloudSave(data);
    }, 650);

    return () => clearTimeout(timer);
  }, [data, backend, authState.user, cloudLoaded, cloudWritable]);

  // Supabase Realtime Multi-User Listener
  useEffect(() => {
    if (!backend || !authState.user || !cloudLoaded) return undefined;
    const channel = backend
      .channel('academy_state_live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'academy_state', filter: 'id=eq.main' },
        (payload) => {
          if (!cloudWritableRef.current) return; // shared copy not verified on this device yet
          const remoteRaw = payload?.new?.payload;
          if (!remoteRaw || (remoteRaw.version || 1) < 3) return;
          const updatedAt = payload?.new?.updated_at || '';
          const base = cloudBaseRef.current;
          const remote = hydrateAndRepairData(remoteRaw);
          // Ignore our own echo by comparing content, not clocks: a device
          // with a skewed clock could otherwise make a real update look old.
          if (base?.payload && deepEqual(remote, base.payload)) {
            if (updatedAt) rememberCloudBase(remote, updatedAt);
            return;
          }
          const local = dataRef.current;
          const merged = base?.payload ? mergeAcademyData(base.payload, local, remote) : remote;
          rememberCloudBase(remote, updatedAt || base?.updatedAt);
          setData(hydrateAndRepairData(merged));
          setSync('All changes saved');
        }
      )
      .subscribe((status) => {
        // Fires on the first connect and again after every automatic
        // reconnect. Pulling the shared copy here closes the gap where the
        // socket was down for a while and events were missed.
        if (status === 'SUBSCRIBED') void refreshFromCloudRef.current?.();
      });

    return () => {
      backend.removeChannel(channel);
    };
  }, [backend, authState.user, cloudLoaded]);

  // Safety net for multi-admin sync: re-read the shared copy every 20 seconds
  // (and whenever the tab regains focus) so changes made by another admin
  // appear even if the realtime connection is down or throttled.
  useEffect(() => {
    if (!backend || !authState.user || !cloudLoaded) return undefined;
    const tick = () => {
      if (document.visibilityState !== 'visible') return;
      if (!cloudWritableRef.current) void loadCloudRef.current?.();
      else void refreshFromCloudRef.current?.();
    };
    const timer = setInterval(tick, 20000);
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', tick);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [backend, authState.user, cloudLoaded]);

  // Two tabs of the same admin: when one tab saves, the other pulls the shared
  // copy instead of later overwriting it with a stale in-memory version.
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined' || !authState.user) return undefined;
    const channel = new BroadcastChannel('syb_academy_sync');
    channel.onmessage = (event) => {
      if (event.data?.type === 'saved' && event.data.userId === authState.user.id) {
        void refreshFromCloudRef.current?.();
      }
    };
    broadcastRef.current = channel;
    return () => {
      channel.close();
      broadcastRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authState.user?.id]);

  // Persist AI mode preference
  useEffect(() => {
    try {
      localStorage.setItem('syb_ai_mode', aiMode);
    } catch {
      // localStorage may be unavailable
    }
  }, [aiMode]);

  // Retry automatically when the connection comes back, and flush the
  // pending save when the tab is closed or hidden so quick exits don't lose
  // the last change from the shared copy.
  useEffect(() => {
    const onOnline = () => {
      retryCountRef.current = 0;
      if (!cloudWritableRef.current && authUserRef.current) void loadCloudRef.current?.();
      else if (sync === 'Could not save') void queueCloudSave(dataRef.current);
    };
    const hasUnsavedChanges = () => {
      if (!cloudWritableRef.current || !authUserRef.current) return false;
      const base = cloudBaseRef.current;
      return !(base && deepEqual(dataRef.current, base.payload));
    };
    const flush = () => {
      if (!hasUnsavedChanges() || !backendRef.current) return;
      lastSavedAtRef.current = Date.now();
      void queueCloudSave(dataRef.current);
    };
    // A normal pagehide kills an in-flight request. `keepalive` lets the
    // browser finish one last small request after the tab is gone, using the
    // same optimistic-concurrency filter so it can never overwrite someone
    // else's newer save.
    const flushKeepalive = () => {
      if (!hasUnsavedChanges()) return;
      const request = buildKeepaliveSave({
        supabaseUrl: CONFIG.supabaseUrl,
        anonKey: CONFIG.supabaseAnonKey,
        accessToken: accessTokenRef.current,
        updatedAt: cloudBaseRef.current?.updatedAt || '',
        payload: dataRef.current,
      });
      if (request) {
        const { url, ...init } = request;
        try {
          void fetch(url, init);
          return;
        } catch {
          // Fall through to the normal save.
        }
      }
      flush();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('pagehide', flushKeepalive);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('pagehide', flushKeepalive);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [sync]);

  // Database-only: don't let a tab close silently drop a change that has not
  // reached the shared database yet. The flush above runs first; this warning
  // covers the remaining debounce/in-flight window.
  useEffect(() => {
    const onBeforeUnload = (event) => {
      if (!cloudWritableRef.current || !authUserRef.current) return;
      const base = cloudBaseRef.current;
      if (base && deepEqual(dataRef.current, base.payload)) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  // Toast auto-dismiss is handled inside <Toast/> (per-toast timers).

  // Zoom connection status (for the Zoom page and the AI assistant).
  useEffect(() => {
    refreshZoomStatus();
  }, []);

  // Live Zoom attendance: Zoom webhooks are stored in Supabase by /api/zoom/webhook.
  // Poll them while the app is open and auto-mark attendance once both joined.
  useEffect(() => {
    if (!backend || !authState.user || !cloudLoaded) return undefined;
    if (!(data.zoomMeetings || []).length) return undefined;
    let cancelled = false;
    const poll = async () => {
      const { data: rows, error } = await backend
        .from('zoom_events')
        .select('meeting_id,event,event_ts,payload,created_at')
        .order('created_at', { ascending: false })
        .limit(300);
      if (cancelled || error || !rows?.length) return;
      setData((prev) => reconcileZoomEvents(prev, rows).data);
    };
    poll();
    const timer = setInterval(poll, 30000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [backend, authState.user, cloudLoaded, (data.zoomMeetings || []).length]);

  // Keep the latest chat in a ref so sends never use a stale history.
  useEffect(() => {
    chatRef.current = chat;
  }, [chat]);

  useEffect(() => {
    queuedChatsRef.current = queuedChats;
  }, [queuedChats]);

  useEffect(() => { aiBusyRef.current = aiBusy; }, [aiBusy]);

  useEffect(() => { dispatchChatRef.current = dispatchChat; });

  // --- Access control ---
  const member = useMemo(
    () =>
      resolveMember({
        user: authState.user,
        memberRow: authState.member,
        users: data.users,
      }),
    [authState.user, authState.member, data.users]
  );
  const hasCloudAuth = Boolean(backend);
  const canEdit = canEditData(member, hasCloudAuth);
  const isAdmin = canManageStaff(member);
  const canSeeAllHistories = canViewAllHistories(member);
  // Authorized-only access: a signed-in Supabase user is NOT enough — the
  // account must exist as an Active row in academy_members (managed by an
  // Admin on Staff Access). Anyone else (no member row, Disabled/Invited)
  // is signed out to the login screen and can never see academy data.
  // While the member row is still loading we treat the user as not yet
  // authorized, so no data flashes before the check completes.
  const isAuthorizedMember = Boolean(
    hasCloudAuth &&
      authState.user &&
      authState.member &&
      String(authState.member.status || '') === 'Active' &&
      ['Admin', 'Manager', 'Attendance', 'Teacher', 'Viewer'].includes(
        String(authState.member.role || '')
      )
  );
  const authBlockedRef = useRef('');
  useEffect(() => {
    if (!hasCloudAuth || !authState.user) {
      authBlockedRef.current = '';
      return;
    }
    if (isAuthorizedMember) {
      authBlockedRef.current = '';
      return;
    }
    // Member row loaded but missing/disabled: sign this account out.
    if (authState.member === null && authState.user) return; // still loading
    const blockKey = `${authState.user.id}:${authState.member?.status || 'none'}`;
    if (authBlockedRef.current === blockKey) return;
    authBlockedRef.current = blockKey;
    const isDisabled = String(authState.member?.status || '') !== 'Active';
    setAuthState((s) => ({
      ...s,
      error: isDisabled
        ? 'This account has been disabled. Please contact your administrator.'
        : 'This account is not authorized for the academy desk. Only accounts created by an administrator in Staff Access can sign in.',
    }));
    backend?.auth.signOut().catch(() => {});
  }, [hasCloudAuth, authState.user, authState.member, isAuthorizedMember, backend]);
  const permissions = useMemo(
    () => ({
      member,
      canEdit,
      isAdmin,
      canManageStaff: isAdmin,
      isGuest: member.isGuest,
      can: (permKey) => hasMemberPermission(member, permKey, hasCloudAuth),
      canEditTable: (table) => canEditTable(member, table, hasCloudAuth),
    }),
    [member, canEdit, isAdmin, hasCloudAuth]
  );
  const canViewPage = useCallback(
    (label) => canMemberViewPage(member, label, hasCloudAuth),
    [member, hasCloudAuth]
  );

  const guardEdit = () => {
    if (canEdit) return true;
    setToast('Sign in with an authorized account to make changes.');
    return false;
  };

  const guardPerm = (permKey, actionLabel = 'make this change') => {
    if (!guardEdit()) return false;
    if (!permKey || hasMemberPermission(member, permKey, hasCloudAuth)) return true;
    setToast(`Your ${member.role} access does not allow ${actionLabel}.`);
    return false;
  };

  // Signed-out visitors get a small AI allowance: 10 requests per minute.
  const AI_GUEST_RATE_LIMIT = 10;
  const AI_GUEST_RATE_WINDOW_MS = 60 * 1000;

  function takeAiRateLimitSlot() {
    if (!hasCloudAuth || !member.isGuest) return true;
    const now = Date.now();
    const recent = aiRateRef.current.filter((t) => now - t < AI_GUEST_RATE_WINDOW_MS);
    if (recent.length >= AI_GUEST_RATE_LIMIT) {
      aiRateRef.current = recent;
      const waitSeconds = Math.max(
        1,
        Math.ceil((AI_GUEST_RATE_WINDOW_MS - (now - recent[0])) / 1000)
      );
      setToast(
        `SYB Agent allows 10 messages per minute while signed out. Try again in ${waitSeconds}s, or sign in for unlimited use.`
      );
      return false;
    }
    aiRateRef.current = [...recent, now];
    return true;
  }

  const chatConversations = useMemo(
    () => visibleConversations(data.agentChats || [], member, canSeeAllHistories),
    [data.agentChats, member, canSeeAllHistories]
  );

  // Restore the last conversation for this account after a reload.
  useEffect(() => {
    if (activeChatId || chat.length > 0) return;
    try {
      const savedId = localStorage.getItem(`syb_active_chat_${member.id}`);
      const conversation = (data.agentChats || []).find((c) => c.id === savedId);
      if (!conversation) return;
      if (conversation.ownerId !== member.id && !canSeeAllHistories) return;
      setActiveChatId(conversation.id);
      setChat(conversationToChat(conversation));
    } catch {
      // localStorage may be unavailable
    }
  }, [activeChatId, chat.length, data.agentChats, member.id, canSeeAllHistories]);

  useEffect(() => {
    try {
      if (activeChatId) localStorage.setItem(`syb_active_chat_${member.id}`, activeChatId);
      else localStorage.removeItem(`syb_active_chat_${member.id}`);
    } catch {
      // localStorage may be unavailable
    }
  }, [activeChatId, member.id]);

  // Auto-resume an unfinished Goal Mode task after reload or reconnect
  useEffect(() => {
    if (!cloudLoaded || !authState.ready || aiBusy) return;
    if (goalResumeRanRef.current === member.id) return;
    goalResumeRanRef.current = member.id;
    try {
      const raw = localStorage.getItem(`syb_active_goal_${member.id}`);
      if (!raw) return;
      const savedGoal = JSON.parse(raw);
      const ageMs = Date.now() - Number(savedGoal?.startedAt || 0);
      if (
        !savedGoal ||
        !Array.isArray(savedGoal.historyMessages) ||
        !savedGoal.historyMessages.length ||
        ageMs > 6 * 60 * 60 * 1000
      ) {
        localStorage.removeItem(`syb_active_goal_${member.id}`);
        return;
      }
      if (savedGoal.conversationId) {
        setActiveChatId(savedGoal.conversationId);
      }
      setAiMode('goal');
      setToast('Resuming your unfinished goal automatically…');
      runGoalTurn(savedGoal.historyMessages, savedGoal.conversationId || '', savedGoal);
    } catch {
      // Ignore malformed stored goal
    }
  }, [cloudLoaded, authState.ready, member.id]);

  // Global keyboard shortcuts (Cmd/Ctrl+K command palette, Cmd/Ctrl+J AI, Alt+N Quick Add)
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((x) => !x);
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        if (chatOpen && !chatMinimized) setChatMinimized(true);
        else { setChatOpen(true); setChatMinimized(false); }
      }
      if (e.altKey && !e.metaKey && !e.ctrlKey && e.key.toLowerCase() === 'n') {
        const tag = document.activeElement?.tagName;
        if (!['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) && canEdit) {
          e.preventDefault();
          setModal({ type: 'quick-add' });
        }
      }
      if (e.key === '?' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const tag = document.activeElement?.tagName;
        const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || document.activeElement?.isContentEditable;
        if (!typing) {
          e.preventDefault();
          setShortcutsOpen((x) => !x);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canEdit]);

  const activeTable = useMemo(() => {
    if (
      [
        'Attendance',
        'Schedule',
        'Tasks',
        'Events',
        'Issues',
        'Follow-ups',
        'Teacher Payouts',
        'Payment Details',
        'Lead Messages',
        'Student Links',
        'Courses',
        'WhatsApp Inbox',
        'WhatsApp Bot',
        'Zoom Meetings',
        'Staff Access',
      ].includes(page)
    ) {
      return null;
    }
    return Object.entries(TABLES).find(([, cfg]) => cfg.title === page)?.[0] || null;
  }, [page]);

  const nav = useMemo(
    () => [
      [
        'Daily Work',
        [
          ['Dashboard', LayoutDashboard],
          ['Tasks & Events', ListChecks],
          ['Schedule', CalendarDays],
          ['Attendance', ListChecks],
          ['Reschedule', RotateCcw],
          ['Issues', AlertTriangle],
        ],
      ],
      [
        'Admissions & Students',
        [
          ['Enrollment Intake', ClipboardList],
          ['Leads', Users],
          ['Lead Messages', MessageSquareText],
          ['Student Links', Gamepad2],
          ['Demos', Video],
          ['Follow-ups', PhoneCall],
          ['Students', GraduationCap],
          ['Courses', BookOpenText],
          ['Payment Details', CreditCard],
        ],
      ],
      [
        'Staff & Settings',
        [
          ['Teachers', BookOpen],
          ['Teacher Payouts', Wallet],
          ['Zoom Accounts', Video],
          ['Zoom Meetings', Video],
          ['Staff Access', Shield],
          ['WhatsApp Inbox', MessageCircle],
          ['WhatsApp Bot', Bot],
          ['Settings', Settings],
        ],
      ],
    ],
    []
  );

  const today = todayISO();
  const headlineCounts = useMemo(() => getAttendanceHeadlineCounts(data, today), [data, today]);
  const pendingCount = headlineCounts.pendingCount;
  const presentCount = headlineCounts.presentCount;
  const overdueCount = useMemo(() => getOverdueSessions(data).length, [data]);
  const openTasksCount = useMemo(
    () => (data.tasks || []).filter((t) => t.status !== 'Done').length,
    [data.tasks]
  );
  const overdueTasksCount = useMemo(
    () => (data.tasks || []).filter((t) => t.status !== 'Done' && t.dueDate && t.dueDate < today).length,
    [data.tasks, today]
  );
  const todayEventsCount = useMemo(
    () => getDayActivity(today, data).total,
    [data, today]
  );
  // Today's academy events (meetings, milestones) light the bell; today's
  // classes and demos stay visible in the notification panel as a schedule row.
  const todayAcademyEventsCount = useMemo(
    () => (data.events || []).filter((e) => e.date === today && e.status !== 'Cancelled').length,
    [data.events, today]
  );
  // Daily task popup: tasks due today or already overdue, shown once per day
  // after the workspace loads. Tasks live in Tasks (never in the Events
  // calendar); this popup is the daily reminder. The dismissal date is a UI
  // preference in localStorage, never academy data.
  const dailyPopupTasks = useMemo(
    () =>
      (data.tasks || [])
        .filter((t) => t.status !== 'Done' && t.dueDate && t.dueDate <= today)
        .sort(
          (a, b) =>
            String(a.dueDate).localeCompare(String(b.dueDate)) ||
            String(a.dueTime || '').localeCompare(String(b.dueTime || ''))
        ),
    [data.tasks, today]
  );
  const dismissDailyTasks = () => {
    try {
      localStorage.setItem('syb_daily_tasks_popup', today);
    } catch {
      // Ignore storage failures - the popup simply closes for this visit.
    }
    setDailyTasksOpen(false);
  };
  useEffect(() => {
    if (!cloudLoaded || !isAuthorizedMember) return;
    if (!canMemberViewPage(member, 'Tasks', hasCloudAuth)) return;
    if (!dailyPopupTasks.length) return;
    let seenOn = '';
    try {
      seenOn = localStorage.getItem('syb_daily_tasks_popup') || '';
    } catch {
      seenOn = '';
    }
    if (seenOn !== today) setDailyTasksOpen(true);
  }, [cloudLoaded, isAuthorizedMember, member, hasCloudAuth, dailyPopupTasks, today]);
  const unassignedDemosCount = useMemo(
    () => (data.demos || []).filter((x) => x.status === 'Scheduled' && !x.teacher).length,
    [data.demos]
  );
  const pendingDemosCount = useMemo(
    () =>
      (data.demos || []).filter(
        (x) =>
          x.status !== 'Cancelled' &&
          ((!x.status || x.status === 'Scheduled') && (!x.teacher || (x.date && x.date < today)))
      ).length,
    [data.demos, today]
  );
  const incompleteStudentsCount = useMemo(
    () => (data.students || []).filter((x) => x.status === 'Enrolled' && (!x.teacher || !x.time)).length,
    [data.students]
  );
  const newLeadsCount = useMemo(
    () => (data.leads || []).filter((x) => !x.status || x.status === 'New').length,
    [data.leads]
  );
  const scheduleConflicts = useMemo(() => getScheduleConflicts(data), [data]);
  const followUpPipeline = useMemo(() => getFollowUpPipeline(data, today), [data, today]);
  const mergedCourses = useMemo(() => getMergedCourseCatalog(data), [data]);
  const pageIssues = useMemo(() => getPagePendingIssues(data, page, today), [data, page, today]);
  const notifCount =
    overdueCount +
    unassignedDemosCount +
    incompleteStudentsCount +
    overdueTasksCount +
    scheduleConflicts.length +
    followUpPipeline.counts.overdue +
    todayAcademyEventsCount;

  const dateLabel = useMemo(
    () =>
      new Date(`${todayISO()}T12:00:00`).toLocaleDateString('en', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
      }),
    []
  );

  function go(p, options = {}) {
    // Role gate: pages the signed-in role may not see are never shown, even
    // when reached via a typed URL hash, a notification or a deep link.
    if (!canMemberViewPage(member, p, hasCloudAuth)) {
      setToast(
        `Your ${member.role} access does not include ${p.toLowerCase()}. Ask an Admin to update your permissions.`
      );
      return;
    }
    // Navigation is a transition: a not-yet-loaded page chunk may suspend
    // while it loads. A sync (click) update that suspends with no free
    // Suspense boundary throws React error #426 and blanks the section, so
    // page changes are always low priority and keep the current page visible
    // until the next section is ready.
    startTransition(() => {
      setPage(p);
      if (options.scheduleTab) setScheduleTab(options.scheduleTab);
      if (options.date) setAttendanceDate(options.date);
      if (options.attendanceView) setAttendanceView(options.attendanceView);
      setSelectedCourseSlug(p === 'Courses' ? options.course || '' : '');
      setSelected(options.selected || null);
      setFilter('All');
      setQuery('');
      if (p === 'Demos') {
        const nextDateFilter = options.demoDateFilter !== undefined ? normalizeDemoDateFilter(options.demoDateFilter) : '';
        setDemoDateFilter(nextDateFilter);
        if (options.demoStatus) setFilter(options.demoStatus);
        if (options.demoQuery !== undefined) setQuery(String(options.demoQuery || '').slice(0, 120));
      }
      setMobileMenu(false);
      setNotifOpen(false);
    });
    const slug = pageSlug(p);
    if (p === 'Demos') {
      const nextHash = buildDemoShareLink({
        origin: location.origin,
        pathname: location.pathname,
        statusFilter: options.demoStatus || 'All',
        dateFilter: options.demoDateFilter !== undefined ? options.demoDateFilter : '',
        query: options.demoQuery || '',
      }).split('#')[1];
      if (location.hash.slice(1) !== nextHash) history.replaceState(null, '', `#${nextHash}`);
    } else if (location.hash !== `#${slug}`) {
      history.replaceState(null, '', `#${slug}`);
    }
  }

  // Keep the URL in sync while the admin filters Demos, so the visible page
  // (and any copied link) always matches what is on screen.
  useEffect(() => {
    if (page !== 'Demos') return;
    const nextHash = buildDemoShareLink({
      origin: window.location.origin,
      pathname: window.location.pathname,
      statusFilter: filter,
      dateFilter: demoDateFilter,
      query,
    }).split('#')[1];
    if (window.location.hash.slice(1) !== nextHash) {
      history.replaceState(null, '', `#${nextHash}`);
    }
  }, [page, filter, demoDateFilter, query]);

  const loadDemoView = React.useCallback(async () => {
    setDemoViewState((s) => ({ ...s, loading: true, error: '' }));
    try {
      const res = await fetch('/api/demo-view', { headers: { Accept: 'application/json' } });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDemoViewState({
          loading: false,
          loaded: true,
          demos: [],
          today: todayISO(),
          error: json?.error || 'These demos could not be loaded. Please try again.',
        });
        return;
      }
      const demos = Array.isArray(json.demos) ? json.demos.map(toDemoViewRow) : [];
      setDemoViewState({
        loading: false,
        loaded: true,
        demos,
        today: json.today || todayISO(),
        error: '',
      });
    } catch {
      setDemoViewState((s) => ({
        ...s,
        loading: false,
        loaded: true,
        error: 'These demos could not be loaded. Check your connection and try again.',
      }));
    }
  }, []);

  useEffect(() => {
    const link = readDemoLinkFromLocation(window.location);
    if (!link.isDemoLink) return;
    // Login-only: a demo link opened signed-out lands on the login screen
    // (preserving its filters for after sign-in) — it never shows data.
    setPage('Demos');
    setDemoDateFilter(link.dateFilter);
    setFilter(link.statusFilter);
    setQuery(link.query);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      const link = readDemoLinkFromLocation(window.location);
      if (!link.isDemoLink) return;
      setPage('Demos');
      setDemoDateFilter(link.dateFilter);
      setFilter(link.statusFilter);
      setQuery(link.query);
      // Signed-out visitors stay on the login screen regardless of the hash.
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [authState.user, loadDemoView]);

  // Login-only access: signed-out visitors never enter the app, so there is
  // no signed-out demo view anymore. Kept as a constant false so any legacy
  // references stay read-only/inert instead of leaking data.
  const isSignedOutDemoView = false;
  const effectiveData = isSignedOutDemoView
    ? { ...data, demos: demoViewState.demos, teachers: demoViewState.teachers || data.teachers }
    : data;
  const effectiveToday = isSignedOutDemoView ? demoViewState.today || today : today;
  const signedOutDemoViewData = useMemo(() => {
    if (!isSignedOutDemoView) return null;
    return hydrateAndRepairData({
      demos: demoViewState.demos || [],
      teachers: demoViewState.teachers || [],
    });
  }, [isSignedOutDemoView, demoViewState.demos, demoViewState.teachers]);
  const signedOutDemoRows = signedOutDemoViewData?.demos || demoViewState.demos || [];
  const effectiveDataForAi = isSignedOutDemoView
    ? { ...data, demos: signedOutDemoRows, teachers: signedOutDemoViewData?.teachers || demoViewState.teachers || data.teachers }
    : data;

  function handleDemoDateFilterChange(value) {
    setDemoDateFilter(normalizeDemoDateFilter(value));
  }

  function handleStatusFilterChange(value) {
    setFilter(value);
  }

  function handleDemoQueryChange(value) {
    setQuery(value);
  }

  // Hash routing (including legacy schedule hashes). The applied hash is
  // remembered so a member/permission update never resets the page the admin
  // is on, while a deep link that arrived before the role was known retries
  // once the real member is available instead of being silently dropped.
  const appliedHashRef = useRef({ hash: '', accessKey: '' });
  useEffect(() => {
    const applyHash = () => {
      const hash = location.hash;
      if (!hash) return;
      // Re-apply when the role changes too: a link opened before the member row
      // loaded must be re-checked against the real permissions afterwards.
      const accessKey = `${member?.id || ''}:${member?.role || ''}:${member?.status || ''}:${hasCloudAuth ? 1 : 0}`;
      if (appliedHashRef.current.hash === hash && appliedHashRef.current.accessKey === accessKey) return;
      const parsed = parseDemoHash(hash);
      let target = '';
      let options = {};
      if (parsed.isDemoLink) {
        target = 'Demos';
        options = {
          demoDateFilter: parsed.dateFilter,
          demoStatus: parsed.statusFilter,
          demoQuery: parsed.query,
        };
      } else {
        // Canonical page <-> hash mapping (pageRoutes.js) so every page,
        // including multi-word ones such as "Follow-ups" or "WhatsApp Inbox",
        // reopens exactly where the admin refreshed.
        const route = pageFromHash(hash);
        if (!route) return;
        target = route.page;
        options = route.options;
      }
      // A deep link can arrive before the member row is ready. Leave the hash
      // unapplied so this effect retries when the real role is known.
      if (!canMemberViewPage(member, target, hasCloudAuth)) return;
      appliedHashRef.current = { hash, accessKey };
      go(target, options);
    };
    const onHashChange = () => {
      appliedHashRef.current = { hash: '', accessKey: '' };
      applyHash();
    };
    window.addEventListener('hashchange', onHashChange);
    applyHash();
    return () => window.removeEventListener('hashchange', onHashChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [member?.id, member?.role, member?.status, hasCloudAuth, authState.ready]);

  // --- Data Handlers ---
  function saveRecord(table, record) {
    if (table === 'sessions' && member.role === 'Teacher') {
      const existingTeacher = record?._existing
        ? (data.sessions || []).find((s) => s.id === record._existing)?.teacher
        : '';
      const targetTeacher = record?.teacher || existingTeacher || '';
      if (!canMemberAccessSession(member, { teacher: targetTeacher }, data)) {
        setToast('Your Teacher access only covers your own classes.', { kind: 'warning' });
        return false;
      }
    }
    if (table === 'users') {
      if (!isAdmin) {
        setToast('Only an administrator can manage staff access.');
        return false;
      }
    } else if (!guardPerm(TABLE_PERMISSION_MAP[table], `edit ${TABLES[table]?.title?.toLowerCase() || 'records'}`)) {
      return false;
    }
    const prevSnapshot = data;
    const res = upsertRecord(
      data,
      table,
      table === 'sessions' ? { ...record, _actor: member } : record
    );
    if (!res.ok) {
      setToast(res.error);
      return false;
    }
    setData(res.data);
    setModal(null);
    setSelected(res.record);
    notify(
      res.movedToFollowUp
        ? 'Saved to Follow-ups (awaiting payment confirmation)'
        : record._existing
          ? 'Changes saved'
          : `Added ${TABLES[table].singular}`,
      prevSnapshot
    );
    return true;
  }

  function handleQuickSave(table, record) {
    if (!guardPerm(TABLE_PERMISSION_MAP[table], `update ${TABLES[table]?.title?.toLowerCase() || 'records'}`)) return false;
    const prevSnapshot = data;
    const res = upsertRecord(
      data,
      table,
      table === 'sessions' ? { ...record, _actor: member } : record
    );
    if (!res.ok) {
      setToast(res.error);
      return false;
    }
    setData(res.data);
    if (selected?.id && res.record?.id === selected.id) setSelected(res.record);
    notify('Changes saved', prevSnapshot);
    return true;
  }

  function handleBulkUpdate(table, ids, patch) {
    if (!guardPerm(TABLE_PERMISSION_MAP[table], `update ${TABLES[table]?.title?.toLowerCase() || 'records'}`)) return;
    const prevSnapshot = data;
    const res = bulkUpdateRecords(data, table, ids, patch);
    if (!res.ok) {
      setToast(res.summary);
      return;
    }
    setData(res.data);
    notify(res.summary, prevSnapshot);
  }

  function handleSaveCourse(courseInput) {
    if (!guardPerm('students', 'manage courses')) return { ok: false };
    const prevSnapshot = data;
    const res = upsertCourse(data, courseInput);
    if (!res.ok) {
      setToast(res.error);
      return res;
    }
    setData(res.data);
    notify(
      courseInput._existingSlug
        ? `Updated course "${res.course.title}"`
        : `Added course "${res.course.title}"`,
      prevSnapshot
    );
    return res;
  }

  function handleDeleteCourse(slugOrTitle) {
    if (!guardPerm('deleteRecords', 'delete courses')) return;
    const prevSnapshot = data;
    const res = deleteCourse(data, slugOrTitle);
    if (!res.ok) {
      setToast(res.error);
      return;
    }
    setData(res.data);
    notify(`Removed course "${res.removedTitle}"`, prevSnapshot);
  }

  function handleRestoreCourses() {
    if (!guardPerm('students', 'restore courses')) return;
    const prevSnapshot = data;
    const res = restoreDefaultCourses(data);
    setData(res.data);
    notify('Default academy courses restored', prevSnapshot);
  }

  function handleUpsertStudentLink(input) {
    if (!guardPerm('attendance', 'manage student links')) return { ok: false };
    const prevSnapshot = data;
    const res = upsertStudentLink(data, input);
    if (!res.ok) return res;
    setData(res.data);
    notify(
      input._existingId ? `Updated link "${res.link.title}"` : `Added link "${res.link.title}"`,
      prevSnapshot
    );
    return res;
  }

  function handleDeleteStudentLink(id) {
    if (!guardPerm('attendance', 'manage student links')) return { ok: false };
    const prevSnapshot = data;
    const res = deleteStudentLink(data, id);
    if (!res.ok) {
      setToast(res.error);
      return res;
    }
    setData(res.data);
    notify(`Removed link "${res.removedTitle}"`, prevSnapshot);
    return res;
  }

  const recordDisplayName = (row) =>
    row?.name || row?.person || row?.studentName || row?.title || row?.teacher || 'Record';

  function handleDeleteRecord(table, row) {
    if (!guardPerm('deleteRecords', 'delete records')) return;
    const prevSnapshot = data;
    setData((prev) => deleteRecordSynced(prev, table, row));
    setSelected(null);
    notify(`${recordDisplayName(row)} deleted`, prevSnapshot);
  }

  function handleBulkDelete(table, ids) {
    if (!guardPerm('deleteRecords', 'delete records')) return;
    const prevSnapshot = data;
    let working = data;
    const names = [];
    for (const idVal of ids) {
      const row = (working[table] || []).find((r) => r.id === idVal);
      if (row) {
        names.push(recordDisplayName(row));
        working = deleteRecordSynced(working, table, row);
      }
    }
    setData(working);
    setSelected(null);
    const label =
      names.length === 1
        ? `${names[0]} deleted`
        : names.length > 1
          ? `${names.length} items deleted (${names.slice(0, 3).join(', ')}${names.length > 3 ? ` +${names.length - 3} more` : ''})`
          : `Deleted ${ids.length} item${ids.length === 1 ? '' : 's'}`;
    notify(label, prevSnapshot);
  }

  function handleMarkAttendance(row, field, value) {
    if (!guardPerm('attendance', 'mark attendance')) return;
    if (!canMemberAccessSession(member, row, data)) {
      setToast('Your Teacher access only covers your own classes.', { kind: 'warning' });
      return;
    }
    const res = markSessionAttendance(data, row, field, value, member);
    if (res.ok === false) {
      setToast(res.error, { kind: 'warning' });
      return;
    }
    setData(res.data);
    setToast(`${row.name || 'Student'} · ${field === 'studentMark' ? 'student' : 'teacher'} marked ${value}`);
  }

  function handleToggleReviewed(row) {
    if (!guardPerm('attendance', 'confirm attendance')) return;
    if (!canMemberAccessSession(member, row, data)) {
      setToast('Your Teacher access only covers your own classes.', { kind: 'warning' });
      return;
    }
    const res = toggleSessionReviewed(data, row, member);
    if (res.ok === false) {
      setToast(res.error, { kind: 'warning' });
      return;
    }
    setData(res.data);
    setToast(`${row.name || 'Student'} · ${res.session?.reviewed ? 'attendance confirmed ✓' : 'confirmation reopened for editing'}`);
  }

  function handleToggleConducted(row) {
    if (!guardPerm('attendance', 'update conducted status')) return;
    if (!canMemberAccessSession(member, row, data)) {
      setToast('Your Teacher access only covers your own classes.', { kind: 'warning' });
      return;
    }
    const res = toggleSessionConducted(data, row, member);
    if (!res.ok) {
      setToast(res.error);
      return;
    }
    setData(res.data);
    setToast(
      `${row.name || 'Student'} · ${
        res.conducted ? 'marked conducted (payable)' : 'marked not conducted (unpaid)'
      }`
    );
  }

  function handleApproveSlot(slot) {
    if (!guardPerm('attendance', 'confirm weekly classes')) return;
    const res = approveReviewSlot(data, slot);
    if (!res.ok) {
      setToast(res.error);
      setModal({ type: 'record', table: 'slots', record: slot });
      return;
    }
    setData(res.data);
    setToast(`Confirmed ${slot.weekday} class for ${slot.studentName}`);
  }

  function handleQuickAddTask(taskInput) {
    if (!guardPerm('messaging', 'add tasks')) return;
    const res = upsertRecord(data, 'tasks', taskInput);
    if (!res.ok) {
      setToast(res.error);
      return;
    }
    setData(res.data);
    setSelected(res.record);
    setToast('Task added');
  }

  function handleToggleTaskStatus(taskId, nextStatus) {
    if (!guardPerm('messaging', 'update tasks')) return;
    const prevSnapshot = data;
    setData((prev) => toggleTaskStatus(prev, taskId, nextStatus));
    notify(nextStatus ? `Task moved to ${nextStatus}` : 'Task status updated', prevSnapshot);
  }

  function handleToggleTaskChecklist(taskId, itemId) {
    if (!guardPerm('messaging', 'update tasks')) return;
    setData((prev) => toggleTaskChecklistItem(prev, taskId, itemId));
  }

  function handleAddTaskChecklist(taskId, text) {
    if (!guardPerm('messaging', 'update tasks')) return;
    setData((prev) => addTaskChecklistItem(prev, taskId, text));
  }

  function handleMarkAllPresent(date, teacherName) {
    if (!guardPerm('attendance', 'mark attendance')) return;
    let scope = teacherName || '';
    if (member.role === 'Teacher') {
      scope = linkedTeacherNames(member, data)[0] || '';
      if (!scope) {
        setToast('No teacher profile is linked to your account, so no classes can be marked.', { kind: 'warning' });
        return;
      }
    }
    const prevSnapshot = data;
    const res = markAllPresentForDate(data, date, scope);
    const skippedPaused = res.skippedPaused || [];
    if (!res.updatedCount) {
      setToast(
        skippedPaused.length
          ? `Attendance is paused for ${skippedPaused.join(', ')} until the fee payment is recorded as Paid.`
          : 'Nothing to mark: classes are either in the future or already confirmed.',
        { kind: 'warning' }
      );
      return;
    }
    setData(res.data);
    notify(
      `${res.updatedCount} session${res.updatedCount === 1 ? '' : 's'} marked present${
        skippedPaused.length ? ` · paused for fee payment: ${skippedPaused.join(', ')}` : ''
      }`,
      prevSnapshot
    );
  }

  function handleCreateDaySessions(date) {
    if (!guardPerm('attendance', 'load daily classes')) return;
    const res = createSessionsForDate(data, date);
    if (!res.createdCount) {
      setToast('All scheduled classes for this day are already in attendance');
      return;
    }
    setData(res.data);
    setToast(`Loaded ${res.createdCount} class${res.createdCount === 1 ? '' : 'es'} for ${prettyDate(date)}`);
  }

  function handleCreateSingleSession(templateRow, date) {
    if (!guardPerm('attendance', 'add attendance sessions')) return;
    const res = markSessionAttendance(data, { ...templateRow, date }, 'notes', '', member);
    if (res.ok === false) {
      setToast(res.error, { kind: 'warning' });
      return;
    }
    setData(res.data);
    setToast(`Added ${templateRow.name} to attendance`);
  }

  function handleEnrollFromDemo(demoRow) {
    if (!guardPerm('students', 'enroll students')) return;
    const res = enrollStudentFromDemo(data, demoRow.id);
    if (!res.ok) {
      setToast(res.error);
      return;
    }
    setData(res.data);
    if (res.movedToFollowUp) {
      setToast(`${demoRow.name} moved to Follow-ups until payment is confirmed.`);
      go('Follow-ups');
      return;
    }
    setToast(`${demoRow.name} enrolled! Complete class days and time if needed.`);
    setModal({ type: 'record', table: 'students', record: res.student });
  }

  function handleMoveToFollowUp(target) {
    if (!guardPerm('admissions', 'manage follow-ups')) return { ok: false };
    const prevSnapshot = data;
    const res = moveToFollowUp(data, target);
    if (!res.ok) {
      setToast(res.error);
      return res;
    }
    setData(res.data);
    setSelected(null);
    notify(`${res.student?.name || target.name || 'Student'} moved to Follow-ups`, prevSnapshot);
    return res;
  }

  function handleConfirmPaymentAndEnroll(target, paymentData) {
    if (!guardPerm('finance', 'confirm payments')) return { ok: false };
    const prevSnapshot = data;
    const res = confirmPaymentAndEnroll(data, target, paymentData);
    if (!res.ok) {
      setToast(res.error);
      return res;
    }
    setData(res.data);
    notify(`${res.student?.name || target.name} payment confirmed and enrolled!`, prevSnapshot);
    return res;
  }

  function handleUpdateFollowUp(target, patch) {
    if (!guardPerm('admissions', 'update follow-ups')) return { ok: false };
    const res = updateFollowUpDetails(data, target, patch);
    if (!res.ok) {
      setToast(res.error);
      return res;
    }
    setData(res.data);
    setToast(`Updated follow-up for ${target.name}`);
    return res;
  }

  function handleMarkFollowUpNotJoining(target, reason) {
    if (!guardPerm('admissions', 'update follow-ups')) return { ok: false };
    const prevSnapshot = data;
    const res = markFollowUpNotJoining(data, target, reason);
    if (!res.ok) {
      setToast(res.error);
      return res;
    }
    setData(res.data);
    notify(`Marked ${target.name} as Not joining`, prevSnapshot);
    return res;
  }

  function handleAddFollowUp(form) {
    if (!guardPerm('admissions', 'add follow-ups')) return { ok: false };
    const res = moveToFollowUp(data, {
      ...form,
      payment: 'Pending',
    });
    if (!res.ok) {
      setToast(res.error);
      return res;
    }
    setData(res.data);
    setToast(`Added ${res.student?.name || form.name} to Follow-ups`);
    return res;
  }

  function handleRunIssueAction(action) {
    if (!action) return;
    if (action.type === 'open_calendar') {
      handleOpenStudentCalendar(action.student, {
        initialDate: action.initialDate || '',
        initialCoverupForDate: action.initialCoverupForDate || '',
      });
      return;
    }
    if (action.type === 'attendance_view') {
      go('Attendance', {
        attendanceView: action.view || 'Day',
        date: action.date || today,
      });
      return;
    }
    if (action.type === 'edit_record') {
      if (canEditTable(member, action.table, hasCloudAuth) && action.table && action.record) {
        setModal({ type: 'record', table: action.table, record: action.record });
      } else if (action.table && TABLES[action.table]?.title) {
        go(TABLES[action.table].title, { selected: action.record || null });
      }
      return;
    }
    if (action.type === 'go' && action.page) {
      go(action.page, action.options || {});
    }
  }

  function handleOpenStudentCalendar(studentOrName, opts = {}) {
    if (!studentOrName) return;
    const isObj = typeof studentOrName === 'object';
    const stu = findStudentFor(
      data.students || [],
      isObj ? studentOrName.id || studentOrName.name : studentOrName
    );
    setCalendarModal({
      studentId: stu?.id || (isObj ? studentOrName.id || '' : ''),
      studentName: stu?.name || (isObj ? studentOrName.name || '' : String(studentOrName)),
      teacher: stu?.teacher || (isObj ? studentOrName.teacher || '' : ''),
      initialDate: opts.initialDate || '',
      initialCoverupForDate: opts.initialCoverupForDate || '',
    });
  }

  function handleScheduleCoverup(payload) {
    if (!guardPerm('attendance', 'schedule coverup classes')) return { ok: false };
    const res = scheduleCoverupClass(data, payload);
    if (!res.ok) {
      setToast(res.error);
      return res;
    }
    setData(res.data);
    setToast(`Coverup class scheduled on ${prettyDate(payload.date)} with ${payload.teacher}`);
    return res;
  }

  function handleUpdateCoverup(payload) {
    if (!guardPerm('attendance', 'reschedule coverup classes')) return { ok: false };
    const res = updateCoverupClass(data, payload.coverupId, payload);
    if (!res.ok) {
      setToast(res.error);
      return res;
    }
    setData(res.data);
    setToast(`Coverup class moved to ${prettyDate(payload.date)} with ${payload.teacher}`);
    return res;
  }

  function handleCancelCoverup(coverup, reason) {
    if (!guardPerm('attendance', 'cancel coverup classes')) return { ok: false };
    if (!coverup) return { ok: false, error: 'No coverup class selected.' };
    const res = cancelCoverupClass(data, coverup.id, reason);
    if (!res.ok) {
      setToast(res.error);
      return res;
    }
    setData(res.data);
    setToast(`Coverup class cancelled for ${coverup.name || 'student'} — the missed class is back in Needs Coverup`);
    return res;
  }

  const calendarStudent = useMemo(() => {
    if (!calendarModal) return null;
    const live = findStudentFor(
      data.students || [],
      calendarModal.studentId || calendarModal.studentName
    );
    if (live) return live;
    if (!calendarModal.studentName) return null;
    return {
      id: calendarModal.studentId || '',
      name: calendarModal.studentName,
      teacher: calendarModal.teacher || '',
      status: 'Enrolled',
    };
  }, [calendarModal, data.students]);

  // Global quick-view: hovering a student/demo/teacher name anywhere shows a
  // preview card; clicking opens this modal without leaving the current page.
  const [quickView, setQuickView] = useState(null); // { table, id }
  const quickViewRow = useMemo(() => {
    if (!quickView) return null;
    const list = data?.[quickView.table] || [];
    return list.find((r) => r.id === quickView.id) || null;
  }, [quickView, data]);
  function handleOpenQuickView(kindOrRecord, maybeId) {
    const kindMap = { student: 'students', demo: 'demos', teacher: 'teachers' };
    if (kindOrRecord && typeof kindOrRecord === 'object' && kindOrRecord.id) {
      const table =
        kindOrRecord.__table ||
        (data.students?.some((s) => s.id === kindOrRecord.id)
          ? 'students'
          : data.demos?.some((d) => d.id === kindOrRecord.id)
            ? 'demos'
            : data.teachers?.some((t) => t.id === kindOrRecord.id)
              ? 'teachers'
              : null);
      if (table) setQuickView({ table, id: kindOrRecord.id });
      return;
    }
    const table = kindMap[kindOrRecord];
    if (table && maybeId) setQuickView({ table, id: typeof maybeId === 'object' ? maybeId.id : maybeId });
  }

  function handleConvertLeadToDemo(leadRow) {
    if (!guardPerm('admissions', 'book demos from leads')) return;
    const res = convertLeadToDemo(data, leadRow.id);
    if (!res.ok) {
      setToast(res.error);
      return;
    }
    setData(res.data);
    setToast(`Demo created for ${leadRow.name} and lead marked Demo Booked`);
    setModal({ type: 'record', table: 'demos', record: res.record });
  }

  // --- Zoom Integration ---
  async function zoomAccessToken() {
    if (!backend) return '';
    try {
      const { data: sessionData } = await backend.auth.getSession();
      return sessionData.session?.access_token || '';
    } catch {
      return '';
    }
  }

  async function refreshZoomStatus() {
    try {
      const status = await getZoomStatus();
      setZoomStatus({ ...status, loading: false });
      return status;
    } catch (err) {
      const status = {
        configured: false,
        loading: false,
        account: null,
        error: err?.message || 'Zoom is unavailable.',
      };
      setZoomStatus(status);
      return status;
    }
  }

  async function handleConnectZoom(credentials) {
    if (!guardEdit()) return { ok: false };
    const token = await zoomAccessToken();
    if (!token) {
      setToast('Sign in as an academy Admin to connect Zoom.');
      return { ok: false, error: 'Sign-in required.' };
    }
    try {
      const res = await connectZoom(credentials, token);
      await refreshZoomStatus();
      setToast(res.message || 'Zoom connected');
      return { ok: true };
    } catch (err) {
      setToast(err?.message || 'Could not connect Zoom.');
      return { ok: false, error: err?.message };
    }
  }

  async function handleDisconnectZoom() {
    if (!guardEdit()) return { ok: false };
    const token = await zoomAccessToken();
    try {
      await disconnectZoom(token);
      await refreshZoomStatus();
      setToast('Zoom disconnected');
      return { ok: true };
    } catch (err) {
      setToast(err?.message || 'Could not disconnect Zoom.');
      return { ok: false, error: err?.message };
    }
  }

  async function saveDataToCloudNow(latestData) {
    if (!backend || !authState.user) return { ok: true, localOnly: true };
    if (!cloudWritableRef.current) {
      return { ok: false, error: 'Not connected to the shared database yet.' };
    }
    lastSavedAtRef.current = Date.now();
    const result = await queueCloudSave(latestData ?? dataRef.current);
    if (!result?.ok) return { ok: false, error: result?.error || 'Cloud sync failed' };
    return { ok: true };
  }

  function commitGoalData(nextData) {
    dataRef.current = nextData;
    setData(nextData);
  }

  function persistActiveGoalRecord(record) {
    try {
      const key = `syb_active_goal_${member.id}`;
      if (!record) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(record));
    } catch {
      // localStorage may be unavailable
    }
  }

  async function handleCreateZoomMeeting(payload = {}) {
    if (!guardEdit()) return { ok: false, error: 'Sign-in required.' };
    const liveData = dataRef.current;
    const date = payload.date || todayISO();
    const time = payload.time || '00:00';
    const teacherRow = (liveData.teachers || []).find(
      (t) => normalize(t.name) === normalize(payload.teacher)
    );
    const studentRow =
      findStudentFor(liveData.students || [], payload.studentId || payload.studentName) ||
      (liveData.demos || []).find((d) => d.id === payload.demoId);

    try {
      setToast('Creating Zoom meeting…');
      const res = await createZoomMeeting({
        topic: payload.topic,
        startTime: pktDateTimeToIso(date, time),
        duration: Number(payload.duration) || 30,
        timezone: 'Asia/Karachi',
        agenda: payload.agenda || 'SYB Hedayat Academy',
        registrants: [
          teacherRow?.zoom ? { email: teacherRow.zoom, firstName: teacherRow.name, name: teacherRow.name } : null,
          studentRow?.zoom ? { email: studentRow.zoom, firstName: studentRow.name, name: studentRow.name } : null,
        ].filter(Boolean),
      });
      const meeting = buildStoredMeeting({
        zoom: res.meeting,
        payload: { ...payload, date, time },
        data: liveData,
      });
      setData((prev) => {
        let next = addZoomMeeting(prev, meeting);
        if (meeting.kind === 'Class' && meeting.studentId) {
          next = {
            ...next,
            students: (next.students || []).map((s) =>
              s.id === meeting.studentId ? { ...s, link: meeting.joinUrl || s.link } : s
            ),
          };
        }
        if (meeting.demoId && meeting.joinUrl) {
          next = {
            ...next,
            demos: (next.demos || []).map((d) =>
              d.id === meeting.demoId ? { ...d, zoomLink: meeting.joinUrl, link: meeting.joinUrl } : d
            ),
          };
        }
        dataRef.current = next;
        return next;
      });
      setToast(
        `Zoom meeting created for ${meeting.studentName || 'the class'}${res.warnings?.length ? ' (some Zoom invites need attention)' : ''}`
      );
      if (payload.sendLinks) await handleSendZoomLinks(meeting);
      return { ok: true, meeting, warnings: res.warnings || [] };
    } catch (err) {
      setToast(err?.message || 'Could not create the Zoom meeting.');
      return { ok: false, error: err?.message || 'Could not create the Zoom meeting.' };
    }
  }

  async function handleSendZoomLinks(meeting, recipients = ['student', 'teacher']) {
    if (!guardEdit()) return { ok: false };
    if (!meeting?.joinUrl) {
      setToast('This meeting has no Zoom join link yet.');
      return { ok: false, error: 'No join link.' };
    }
    const targets = meetingShareTargets(dataRef.current, meeting).filter((t) => recipients.includes(t.role));
    if (!targets.length) {
      setToast('No WhatsApp number found for the student or teacher.');
      return { ok: false, error: 'No WhatsApp number.' };
    }
    let sent = 0;
    const failed = [];
    for (const target of targets) {
      try {
        await sendWhatsAppMessage(target.number, target.message);
        sent += 1;
      } catch (err) {
        failed.push(`${target.name}: ${err?.message || 'send failed'}`);
      }
    }
    if (sent && !failed.length) setToast(`Zoom link sent to ${targets.map((t) => t.name).join(' and ')} on WhatsApp`);
    else if (sent) setToast(`Sent ${sent} of ${targets.length} Zoom links. Failed: ${failed.join('; ')}`);
    else setToast(`Could not send the Zoom link. ${failed.join('; ')}`);
    return { ok: !failed.length, sent, failed };
  }

  // WhatsApp helpers for fee reminders / bulk broadcast / daily summary.
  // Sending requires the messaging permission (same gate as Zoom links).
  async function sendWhatsAppToRows(rows, buildMessage, { onDone } = {}) {
    if (!guardPerm('messaging', 'send WhatsApp messages')) return { ok: false, sent: 0, failed: [] };
    const seen = new Set();
    const targets = [];
    for (const r of rows || []) {
      const number = String(r.whatsapp || r.contact || r.phone || '').replace(/\D/g, '');
      if (number.length < 7 || seen.has(number)) continue;
      seen.add(number);
      targets.push({ name: r.name || 'Reader', number: r.whatsapp || r.contact || r.phone });
    }
    if (!targets.length) {
      setToast('No WhatsApp numbers found in the selected records.');
      return { ok: false, sent: 0, failed: [] };
    }
    setToast(`Sending ${targets.length} WhatsApp message(s)…`, { kind: 'info' });
    let sent = 0;
    const failed = [];
    for (const t of targets) {
      try {
        await sendWhatsAppMessage(t.number, buildMessage(t));
        sent += 1;
      } catch (err) {
        failed.push(`${t.name}: ${err?.message || 'send failed'}`);
      }
    }
    if (sent && !failed.length) setToast(`WhatsApp sent to ${sent} recipient(s)`);
    else if (sent) setToast(`Sent ${sent} of ${targets.length}. Failed: ${failed.join('; ')}`);
    else setToast(`Could not send WhatsApp messages. ${failed.join('; ')}`);
    onDone?.();
    return { ok: !failed.length, sent, failed };
  }

  async function copyDailyWhatsAppSummary(adminNumber = '') {
    const text = buildDailyWhatsAppSummary(dataRef.current, todayISO());
    const ok = await copyToClipboard(text);
    if (adminNumber && String(adminNumber).replace(/\D/g, '').length >= 7) {
      try {
        await sendWhatsAppMessage(adminNumber, text);
        setToast('Daily summary sent on WhatsApp');
        return true;
      } catch {
        // fall through to copy result
      }
    }
    setToast(ok ? 'Daily summary copied — paste it in WhatsApp' : 'Could not copy the daily summary');
    return ok;
  }

  async function handleSyncZoomMeeting(meeting) {
    if (!guardEdit()) return { ok: false };
    if (!meeting?.zoomId) {
      setToast('This meeting has no Zoom ID to sync.');
      return { ok: false };
    }
    try {
      setToast('Fetching Zoom participants…');
      const res = await getZoomParticipants(meeting.zoomId);
      const participants = participantsFromReport(res.participants);
      const applied = applyZoomAttendance(data, meeting, participants);
      if (applied.ok) {
        setData(applied.data);
        setToast(applied.summary);
        return { ok: true, summary: applied.summary };
      }
      setData((prev) => patchZoomMeeting(prev, meeting.id, { participants }));
      setToast(applied.summary);
      return { ok: false, summary: applied.summary };
    } catch (err) {
      setToast(err?.message || 'Could not fetch Zoom participants.');
      return { ok: false, error: err?.message };
    }
  }

  async function handleDeleteZoomMeeting(meeting) {
    if (!guardEdit() || !meeting) return;
    const clearLinks = (prev) => {
      let next = removeZoomMeeting(prev, meeting.id);
      if (meeting.joinUrl) {
        next = {
          ...next,
          students: (next.students || []).map((s) =>
            s.link === meeting.joinUrl ? { ...s, link: '' } : s
          ),
          demos: (next.demos || []).map((d) =>
            d.link === meeting.joinUrl ? { ...d, link: '', zoomLink: '' } : d
          ),
        };
      }
      return next;
    };
    try {
      if (meeting.zoomId) await deleteZoomMeeting(meeting.zoomId);
      setData(clearLinks);
      setToast('Zoom meeting deleted');
      return { ok: true, removedLocally: true };
    } catch (err) {
      setData(clearLinks);
      setToast(`Removed locally. Zoom said: ${err?.message || 'could not delete'}`);
      return { ok: false, error: err?.message, removedLocally: true };
    }
  }

  function handlePatchZoomMeeting(meetingId, patch) {
    if (!guardEdit()) return;
    setData((prev) => patchZoomMeeting(prev, meetingId, patch));
  }

  async function handleUpdateZoomMeeting(meeting, patch = {}) {
    if (!guardEdit() || !meeting) return { ok: false };
    try {
      if (meeting.zoomId) {
        await updateZoomMeeting(meeting.zoomId, {
          topic: patch.topic ?? meeting.topic,
          startTime: pktDateTimeToIso(patch.date || meeting.date, patch.time || meeting.time),
          duration: Number(patch.duration ?? meeting.duration) || 30,
          timezone: 'Asia/Karachi',
        });
      }
      setData((prev) => patchZoomMeeting(prev, meeting.id, patch));
      setToast('Zoom meeting updated');
      return { ok: true };
    } catch (err) {
      setToast(err?.message || 'Could not update the Zoom meeting.');
      return { ok: false, error: err?.message };
    }
  }

  function handleManualZoomAttendance(meeting) {
    if (!meeting) return;
    go('Attendance', { date: meeting.date });
    setToast(
      `Mark ${meeting.studentName || 'the student'}'s attendance manually for ${prettyDate(meeting.date)}.`
    );
  }

  // --- Spreadsheet Import / Export ---
  async function handleImportFile(file) {
    if (!file || !guardPerm('manageBackups', 'import spreadsheets')) return;
    setToast('Preparing to read your spreadsheet…', { kind: 'loading', durationMs: 7000 });
    let XLSX;
    try {
      XLSX = await loadSpreadsheetTools();
    } catch {
      setToast('Could not open spreadsheet tools. Please try again.', { kind: 'error' });
      if (fileRef.current) fileRef.current.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const wb = XLSX.read(e.target.result, { type: 'array', cellDates: true });
        const parsed = {};
        const known = new Set([
          'name',
          'student',
          'studentname',
          'demoid',
          'leadid',
          'teacher',
          'classteacher',
          'courseteacher',
          'course',
          'coursedays',
          'joindate',
          'joined',
          'contactnumber',
          'contact',
          'email',
          'status',
          'demodate',
          'date',
          'demotime',
          'time',
          'startpkt',
          'starttime',
          'demooutcome',
          'source',
          'staffid',
          'personid',
          'weekday',
          'studentmark',
          'teachermark',
          'zoomaccount',
          'zoomemail',
          'fee',
          'payment',
          'title',
          'eventtitle',
          'category',
          'allday',
          'location',
          'meetinglink',
          'link',
          'attendees',
          'notes',
          'end',
          'endtime',
          'eventdate',
          'eventtime',
        ]);
        wb.SheetNames.forEach((n) => {
          const raw = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '' });
          let headerAt = 0;
          let scoreMax = -1;
          for (let ri = 0; ri < Math.min(8, raw.length); ri++) {
            const score = raw[ri].reduce((acc, v) => acc + (known.has(normalize(v)) ? 1 : 0), 0);
            if (score > scoreMax) {
              scoreMax = score;
              headerAt = ri;
            }
          }
          const rows = XLSX.utils.sheet_to_json(wb.Sheets[n], { defval: '', range: headerAt });
          if (rows.length && scoreMax > 1) parsed[n] = rows;
        });
        const targetTable = importTargetRef.current || activeTable || 'students';
        importTargetRef.current = '';
        setModal({ type: 'import', parsed, file: file.name, table: targetTable });
        setToast(`Ready to review ${file.name}.`, { kind: 'info' });
      } catch {
        setToast('Could not read that spreadsheet file');
      }
    };
    reader.onerror = () => setToast('Could not read that spreadsheet file', { kind: 'error' });
    reader.readAsArrayBuffer(file);
    if (fileRef.current) fileRef.current.value = '';
  }

  function openSpreadsheetImport(table = '') {
    if (!guardPerm('manageBackups', 'import spreadsheets')) return;
    importTargetRef.current = table;
    if (fileRef.current) {
      fileRef.current.value = '';
      fileRef.current.click();
    }
  }

  async function exportRows(table, rowsToExport, format = 'xlsx') {
    const rows = Array.isArray(rowsToExport) ? rowsToExport : [];
    const base = `SYB-${table}-${todayISO()}`;
    if (format === 'csv') {
      let XLSX;
      try {
        XLSX = await loadSpreadsheetTools();
      } catch {
        setToast('Could not open spreadsheet tools. Please try again.', { kind: 'error' });
        return;
      }
      const ws = XLSX.utils.json_to_sheet(rows);
      const csv = XLSX.utils.sheet_to_csv(ws);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${base}.csv`;
      a.click();
      URL.revokeObjectURL(a.href);
      setToast(`Exported ${rows.length} rows (CSV)`);
      return;
    }
    if (format === 'pdf') {
      const items = rows.slice(0, 200).map((r) => ({
        time: r.date || r.weekday || '',
        name: r.name || r.title || r.studentName || r.person || r.id || '',
        detail: [r.course, r.teacher, r.status, r.payment].filter(Boolean).join(' · '),
        status: r.status || r.payment || '',
      }));
      printScheduleSheet(`${TABLES[table].title} list`, `${rows.length} record(s) · ${todayISO()}`, items);
      setToast('Print view opened — choose “Save as PDF” in the print dialog');
      return;
    }
    let XLSX;
    try {
      XLSX = await loadSpreadsheetTools();
    } catch {
      setToast('Could not open spreadsheet tools. Please try again.', { kind: 'error' });
      return;
    }
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, TABLES[table].title.slice(0, 31));
    XLSX.writeFile(wb, `${base}.xlsx`);
  }

  async function exportPayoutReport(rowsToExport, periodLabel) {
    let XLSX;
    try {
      XLSX = await loadSpreadsheetTools();
    } catch {
      setToast('Could not open spreadsheet tools. Please try again.', { kind: 'error' });
      return;
    }
    const studentNameOf = (x) => x.name || x.studentName || x.student || 'Student';
    const sessionsInClass = (x) => Math.max(1, Math.round((Number(x.duration) > 0 ? Number(x.duration) : 30) / 30));
    const chrono = (list) =>
      [...(list || [])].sort(
        (a, b) => (a.date || '').localeCompare(b.date || '') || (a.time || '').localeCompare(b.time || '')
      );
    const dayOf = (iso) => {
      const d = new Date(`${iso}T00:00:00`);
      return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { weekday: 'short' });
    };
    const sheetRows = rowsToExport.map((r) => {
      const e = enrichSalaryRow(r);
      const byStudent = new Map();
      for (const x of r.conductedList || []) {
        const cur = byStudent.get(studentNameOf(x)) || { classes: 0, sessions: 0 };
        cur.classes += 1;
        cur.sessions += sessionsInClass(x);
        byStudent.set(studentNameOf(x), cur);
      }
      return {
        Teacher: r.name,
        Status: r.status,
        'Conducted Classes (Payable)': r.payableClasses,
        'Payable Sessions (30-min)': e.salarySessions,
        'Rate per 30-min Session (Rs)': e.salaryRate,
        'Salary Amount (Rs)': e.salaryAmount,
        Students: [...byStudent.entries()]
          .map(([n, c]) => `${n} (${c.classes} classes/${c.sessions} sessions = Rs ${c.sessions * e.salaryRate})`)
          .join(', '),
        'Regular Conducted': r.conductedRegular,
        'Coverup Conducted': r.conductedCoverup,
        'Not Conducted (Unpaid)': r.notConductedMarked,
        'Teacher Present Only (Unpaid)': r.teacherPresentButNotConducted,
        'Demos Taken (Unpaid)': r.demosConducted,
        'Upcoming Demos': r.demosScheduled,
        'Teacher Present': r.teacherPresent,
        'Teacher Absent': r.teacherAbsent,
        'Teacher Excused': r.teacherExcused,
        'Punctuality %': r.punctualityRate != null ? `${r.punctualityRate}%` : '—',
      };
    });
    // Complete date-wise detail: every conducted class with date, student,
    // sessions and amount, plus unpaid classes/demos with the reason, so
    // the sheet can be sent to teachers as their salary record.
    const detailRows = [];
    for (const r of rowsToExport) {
      const e = enrichSalaryRow(r);
      for (const x of chrono(r.conductedList)) {
        detailRows.push({
          Teacher: r.name, Date: x.date || '', Day: dayOf(x.date), Student: studentNameOf(x),
          'Time (PKT)': x.time || '', Type: x.type === 'Coverup' ? 'Coverup' : 'Regular',
          'Duration (min)': Number(x.duration) > 0 ? Number(x.duration) : 30,
          Sessions: sessionsInClass(x), 'Rate per Session (Rs)': e.salaryRate,
          'Amount (Rs)': sessionsInClass(x) * e.salaryRate, Status: 'Payable',
        });
      }
      for (const x of chrono(r.notConductedList)) {
        detailRows.push({
          Teacher: r.name, Date: x.date || '', Day: dayOf(x.date), Student: studentNameOf(x),
          'Time (PKT)': x.time || '', Type: x.type === 'Coverup' ? 'Coverup' : 'Regular',
          'Duration (min)': Number(x.duration) > 0 ? Number(x.duration) : 30,
          Sessions: 0, 'Rate per Session (Rs)': e.salaryRate, 'Amount (Rs)': 0,
          Status: `Unpaid — Student: ${x.studentMark || 'Pending'}, Teacher: ${x.teacherMark || 'Pending'}, not conducted`,
        });
      }
      for (const d of chrono(r.demosList)) {
        detailRows.push({
          Teacher: r.name, Date: d.date || '', Day: dayOf(d.date), Student: d.name || '',
          'Time (PKT)': d.time || '', Type: 'Demo', 'Duration (min)': '',
          Sessions: 0, 'Rate per Session (Rs)': e.salaryRate, 'Amount (Rs)': 0,
          Status: `Unpaid — Demo ${d.status || ''}`,
        });
      }
    }
    const ws = XLSX.utils.json_to_sheet(sheetRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Teachers Salaries');
    if (detailRows.length) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detailRows), 'Salary Detail');
    }
    XLSX.writeFile(wb, `SYB-teachers-salaries-${periodLabel}.xlsx`);
  }

  async function exportRescheduleTrackRecord(historyRows) {
    const sheetRows = (historyRows || []).map((h) => ({
      Student: h.student?.name || '',
      'Missed Class Date': h.makeupForDate || '',
      'Missed Reason': h.missedSession?.studentMark || (h.missedSession ? 'Not conducted' : 'Missed class not found'),
      'Coverup Date': h.session?.date || '',
      'Coverup Time (PKT)': h.session?.time || '',
      'Coverup Teacher': h.session?.teacher || '',
      Status: h.status || '',
      Notes: h.session?.notes || '',
    }));
    if (!sheetRows.length) {
      setToast('No coverup activity to export yet.');
      return;
    }
    let XLSX;
    try {
      XLSX = await loadSpreadsheetTools();
    } catch {
      setToast('Could not open spreadsheet tools. Please try again.', { kind: 'error' });
      return;
    }
    const ws = XLSX.utils.json_to_sheet(sheetRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Reschedule Record');
    XLSX.writeFile(wb, `SYB-reschedule-record-${todayISO()}.xlsx`);
  }

  // --- Staff Directory, Account Creation & Role Management ---
  function mergeStaffUsers(existingUsers = [], remoteMembers = []) {
    const byKey = new Map();
    for (const u of existingUsers || []) {
      if (!u || typeof u !== 'object') continue;
      const k = String(u.email || u.user_id || u.id || '').trim().toLowerCase();
      if (k) byKey.set(k, u);
    }
    const merged = [];
    const seen = new Set();
    for (const rm of remoteMembers || []) {
      if (!rm || typeof rm !== 'object') continue;
      const k = String(rm.email || rm.user_id || rm.id || '').trim().toLowerCase();
      if (k) seen.add(k);
      const prev = k ? byKey.get(k) : null;
      merged.push({
        ...(prev || {}),
        ...rm,
        id: rm.id || rm.user_id || prev?.id,
        user_id: rm.user_id || rm.id || prev?.user_id,
      });
    }
    for (const [k, u] of byKey.entries()) {
      if (!seen.has(k)) merged.push(u);
    }
    return merged;
  }

  async function staffApiRequest(method, body, token) {
    const reqInit = {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    };
    const parseResp = async (res) => {
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('application/json')) return { isJson: false, data: null };
      const json = await res.json().catch(() => ({}));
      return { isJson: true, data: json };
    };

    try {
      const res = await fetch('/api/members', reqInit);
      const parsed = await parseResp(res);
      if (parsed.isJson && res.status !== 503 && res.status !== 404) {
        return { ok: res.ok, status: res.status, data: parsed.data };
      }
    } catch {
      // Fall back directly to the Supabase Edge Function
    }

    if (CONFIG.supabaseUrl && CONFIG.supabaseAnonKey) {
      const edgeUrl = `${CONFIG.supabaseUrl.replace(/\/+$/, '')}/functions/v1/staff-members`;
      const edgeRes = await fetch(edgeUrl, {
        ...reqInit,
        headers: {
          ...reqInit.headers,
          apikey: CONFIG.supabaseAnonKey,
        },
      });
      const parsed = await parseResp(edgeRes);
      return {
        ok: edgeRes.ok && parsed.isJson,
        status: edgeRes.status,
        data: parsed.data || {},
      };
    }

    return { ok: false, status: 503, data: { error: 'Staff access service is not configured.' } };
  }

  async function refreshStaffDirectory({ silent = false } = {}) {
    if (!backend || !authState.user) return { ok: false };
    setStaffDirectoryState({ loading: true, error: '' });
    try {
      const { data: sessionData } = await backend.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        setStaffDirectoryState({ loading: false, error: '' });
        return { ok: false };
      }
      const res = await staffApiRequest('GET', undefined, token);
      if (!res.ok) {
        throw new Error(res.data?.error || 'Could not load staff directory.');
      }
      const membersList = Array.isArray(res.data?.members) ? res.data.members : [];
      setData((prev) => ({
        ...prev,
        users: mergeStaffUsers(prev.users, membersList),
      }));
      setStaffDirectoryState({ loading: false, error: '' });
      return { ok: true, members: membersList };
    } catch (err) {
      const msg = err?.message || 'Unable to load staff directory.';
      setStaffDirectoryState({ loading: false, error: silent ? '' : msg });
      if (!silent) setToast(msg);
      return { ok: false, error: msg };
    }
  }

  async function createStaffMember(person) {
    if (!isAdmin) {
      return { ok: false, error: 'Only an administrator can create staff accounts.' };
    }
    if (!backend || !authState.user) {
      return { ok: false, error: 'Please sign in as an administrator before creating staff accounts.' };
    }
    const { data: sessionData } = await backend.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      return { ok: false, error: 'Sign in again to create staff accounts.' };
    }
    try {
      const res = await staffApiRequest('POST', person, token);
      if (!res.ok) {
        return { ok: false, error: res.data?.error || 'Could not create staff account.' };
      }
      const result = res.data;
      setData((prev) => ({
        ...prev,
        users: mergeStaffUsers(prev.users, [{ ...result, id: result.id || result.user_id }]),
      }));
      setToast(
        person.mode === 'invite'
          ? `Invitation sent to ${result.email}`
          : `Created account for ${result.name || result.email}`
      );
      return { ok: true, member: result };
    } catch {
      return {
        ok: false,
        error: 'Unable to reach the staff access server right now. Check your connection and try again.',
      };
    }
  }

  async function updateStaffMember(patch) {
    if (!isAdmin) {
      return { ok: false, error: 'Only an administrator can update staff roles and permissions.' };
    }
    if (!backend || !authState.user) {
      return { ok: false, error: 'Please sign in as an administrator to manage staff access.' };
    }
    const { data: sessionData } = await backend.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      return { ok: false, error: 'Sign in again to manage staff access.' };
    }
    try {
      const res = await staffApiRequest('PATCH', patch, token);
      if (!res.ok) {
        return { ok: false, error: res.data?.error || 'Could not update staff role.' };
      }
      const result = res.data;
      setData((prev) => ({
        ...prev,
        users: (prev.users || []).map((u) => {
          const sameId = (u.user_id || u.id) === (result.user_id || result.id);
          const sameEmail =
            result.email &&
            u.email &&
            String(u.email).toLowerCase() === String(result.email).toLowerCase();
          return sameId || sameEmail ? { ...u, ...result } : u;
        }),
      }));
      setToast(`Updated access for ${result.name || result.email}`);
      return { ok: true, member: result };
    } catch {
      return {
        ok: false,
        error: 'Unable to reach the staff access server right now. Check your connection and try again.',
      };
    }
  }

  async function removeMember(target) {
    if (!canRemoveMember(member, target)) {
      setToast('You cannot remove an administrator or a member with equal or higher access.');
      return;
    }
    if (!backend || !authState.user) {
      setToast('Please sign in to manage team access.');
      return;
    }
    const { data: sessionData } = await backend.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      setToast('Sign in again to manage team access.');
      return;
    }
    try {
      const res = await staffApiRequest('DELETE', { userId: target.user_id || target.id }, token);
      if (!res.ok) {
        setToast(res.data?.error || 'Could not remove this team member.');
        return;
      }
      setData((prev) => ({
        ...prev,
        users: (prev.users || []).filter(
          (u) =>
            u.id !== target.id &&
            u.user_id !== (target.user_id || target.id) &&
            String(u.email || '').toLowerCase() !== String(target.email || '').toLowerCase()
        ),
      }));
      setToast(`Removed access for ${target.name || target.email || 'team member'}`);
      setSelected(null);
    } catch {
      setToast('Unable to reach the team access service right now.');
    }
  }

  // --- AI Chat Engine ---
  function saveConversation(conversation) {
    if (!conversation) return;
    setData((prev) => ({
      ...prev,
      agentChats: upsertConversation(prev.agentChats || [], conversation),
    }));
  }

  function mergeAssistantIntoConversation(conversationId, assistantMessage) {
    if (!conversationId || !assistantMessage) return;
    setData((prev) => {
      const conversationsList = prev.agentChats || [];
      const conversation = conversationsList.find((c) => c.id === conversationId);
      if (!conversation) return prev;
      const updated = appendMessages(conversation, [assistantMessage]);
      return { ...prev, agentChats: upsertConversation(conversationsList, updated) };
    });
  }

  function openConversation(conversation) {
    if (aiBusy || !conversation) return;
    setActiveChatId(conversation.id);
    setChat(conversationToChat(conversation));
    setPendingAction(null);
    setLastAppliedUndo(null);
    setChatOpen(true);
    setChatMinimized(false);
  }

  function deleteConversation(conversationId) {
    if (aiBusy) return;
    const conversation = (data.agentChats || []).find((c) => c.id === conversationId);
    if (!conversation) return;
    const isOwner = conversation.ownerId === member.id;
    if (!isOwner && !canSeeAllHistories) {
      setToast('You can only remove your own conversations.');
      return;
    }
    setData((prev) => ({
      ...prev,
      agentChats: (prev.agentChats || []).filter((c) => c.id !== conversationId),
    }));
    if (activeChatId === conversationId) {
      setChat([]);
      setActiveChatId('');
      setPendingAction(null);
      setLastAppliedUndo(null);
    }
  }

  async function runChatTurn(historyMessages, conversationId = activeChatId) {
    const startedAt = Date.now();
    const lastUser = [...historyMessages].reverse().find((m) => m.role === 'user');
    const finalizeSteps = (steps = []) =>
      steps.map((s) => ({
        ...s,
        status: 'done',
        label: s.label.replace(/[…]+$|…$/, ''),
      }));

    const assistantStub = {
      id: `MSG-${genId('M')}`,
      role: 'assistant',
      content: '',
      reasoning: '',
      thinkingSteps: [{ id: 'request', label: 'Sent your request to the assistant', status: 'active' }],
      phase: 'thinking',
      pending: true,
      startedAt,
      firstTokenAt: null,
      thinkingMs: null,
      elapsedMs: null,
      createdAt: new Date().toISOString(),
    };

    setChat([...historyMessages, assistantStub]);
    aiBusyRef.current = true;
    setAiBusy(true);
    setPendingAction(null);
    setLastAppliedUndo(null);

    const ctl = new AbortController();
    aiAbortRef.current = ctl;

    const updateLastAssistant = (updater) =>
      setChat((prev) => {
        const next = [...prev];
        for (let i = next.length - 1; i >= 0; i--) {
          if (next[i].role === 'assistant' && next[i].pending) {
            const patch = typeof updater === 'function' ? updater(next[i]) : updater;
            next[i] = { ...next[i], ...patch };
            break;
          }
        }
        return next;
      });

    let firstTokenAt = null;
    try {
      const res = await streamAiResponse({
        messages: historyMessages,
        data,
        context: {
          page,
          selected,
          selectedTable: activeTable,
          mode: aiMode,
          replyStyle,
          canEdit,
          memberRole: member.role,
          memberPermissions: member.permissions,
          zoomConfigured: Boolean(zoomStatus.configured),
          zoomAccount: zoomStatus.account?.email || '',
          zoomMeetingSdkConfigured: Boolean(zoomStatus.meetingSdkConfigured),
        },
        mode: aiMode,
        signal: ctl.signal,
        accessToken: await (async () => {
          try {
            const { data: sessionData } = await backend.auth.getSession();
            return sessionData.session?.access_token || '';
          } catch {
            return '';
          }
        })(),
        onStatus: ({ phase: streamPhase, attempt, clientRetry, totalAttempts }) => {
          if (streamPhase === 'retrying') {
            firstTokenAt = null;
            updateLastAssistant((cur) => {
              const prevSteps = (cur.thinkingSteps || []).map((s) => ({
                ...s,
                status: 'done',
                label: s.label.replace(/[…]+$|…$/, ''),
              }));
              const stepLabel = clientRetry
                ? `Connection busy — retrying automatically (attempt ${attempt} of ${totalAttempts || 3})…`
                : 'Primary line busy — switched automatically…';
              return {
                content: '',
                reasoning: '',
                firstTokenAt: null,
                phase: 'thinking',
                thinkingSteps: [
                  ...prevSteps,
                  {
                    id: `retry-${clientRetry ? 'c' : 's'}-${attempt}-${prevSteps.length}`,
                    label: stepLabel,
                    status: 'active',
                  },
                ],
              };
            });
          }
        },
        onReasoning: (reasoningText) => {
          updateLastAssistant((cur) => ({
            reasoning: reasoningText,
            thinkingSteps: (cur.thinkingSteps || []).map((s) =>
              s.status === 'active'
                ? { ...s, status: 'done', label: s.label.replace(/[…]+$|…$/, '') }
                : s
            ),
          }));
        },
        onContent: (contentText) => {
          const parsed = stripStreamingActionBlock(contentText);
          const hasVisible = Boolean(parsed.visibleText);
          if (!firstTokenAt && (hasVisible || parsed.hasPendingBlock)) {
            firstTokenAt = Date.now();
          }
          updateLastAssistant((cur) => {
            let steps = (cur.thinkingSteps || []).map((s) =>
              s.status === 'active'
                ? { ...s, status: 'done', label: s.label.replace(/[…]+$|…$/, '') }
                : s
            );
            if (parsed.hasPendingBlock) {
              steps = steps.map((s) =>
                s.id === 'write'
                  ? { ...s, status: 'done', label: s.label.replace(/[…]+$|…$/, '') }
                  : s
              );
              if (!steps.some((s) => s.id === 'action')) {
                steps = [
                  ...steps,
                  {
                    id: 'action',
                    label: 'Preparing academy update for confirmation…',
                    status: 'active',
                  },
                ];
              }
            } else if (hasVisible) {
              if (!steps.some((s) => s.id === 'write')) {
                steps = [
                  ...steps,
                  { id: 'write', label: 'Writing response…', status: 'active' },
                ];
              }
            }
            return {
              content: contentText,
              firstTokenAt: cur.firstTokenAt || firstTokenAt,
              thinkingMs: firstTokenAt ? firstTokenAt - startedAt : cur.thinkingMs,
              phase: hasVisible || parsed.hasPendingBlock ? 'writing' : cur.phase,
              thinkingSteps: steps,
            };
          });
        },
      });

      const lastUserText = lastUser?.content || '';
      const parsed = stripStreamingActionBlock(res.content, { isFinal: true });
      let visibleText = parsed.visibleText;
      let rawAction = parsed.action;
      let blockError = parsed.blockError;

      const pastedZoom = extractZoomAccountsFromText(lastUserText);
      const isZoomPaste =
        pastedZoom.length >= 2 &&
        /zoom|account|email|tutor|student|add|assign|update|list/i.test(lastUserText);

      // Keep bulk Zoom pastes complete even if the model dropped rows or missed the block
      if (canEdit && isZoomPaste && hasMemberPermission(member, 'teachers', hasCloudAuth)) {
        if (!rawAction) {
          rawAction = { action: 'assign_zoom_accounts', accounts: pastedZoom };
          blockError = null;
        } else if (rawAction.action === 'assign_zoom_accounts') {
          const existingList =
            rawAction.accounts || rawAction.items || rawAction.records || rawAction.zoomAccounts || [];
          const existingEmails = new Set(
            existingList
              .map((a) => normalize(a?.email || a?.id || a?.zoom || ''))
              .filter(Boolean)
          );
          const missing = pastedZoom.filter((p) => !existingEmails.has(normalize(p.email)));
          if (missing.length) {
            rawAction = {
              action: 'assign_zoom_accounts',
              accounts: [...existingList, ...missing],
            };
          }
        }
      }

      // If the model promised "Confirm & Apply" or truncated its action block,
      // automatically run one focused repair pass so the confirmation button appears.
      const needsActionRepair =
        canEdit &&
        !rawAction &&
        (Boolean(blockError) ||
          Boolean(parsed.hasPendingBlock) ||
          CONFIRM_PROMPT_RE.test(visibleText || '') ||
          (CHANGE_REQUEST_RE.test(lastUserText) && CHANGE_CLAIM_RE.test(visibleText || '')));

      if (needsActionRepair) {
        updateLastAssistant((cur) => ({
          phase: 'thinking',
          thinkingSteps: [
            ...(cur.thinkingSteps || []).map((s) => ({
              ...s,
              status: 'done',
              label: s.label.replace(/[…]+$|…$/, ''),
            })),
            {
              id: 'repair-action',
              label: 'Preparing confirmation action…',
              status: 'active',
            },
          ],
        }));

        const triedModels = res.model ? [res.model] : [];
        for (let repairAttempt = 1; repairAttempt <= 2 && !rawAction; repairAttempt++) {
          try {
            const repairRes = await streamAiResponse({
              messages: [
                ...historyMessages,
                { role: 'assistant', content: visibleText || res.content },
                {
                  role: 'user',
                  content:
                    'Emit ONLY the exact valid closed ```academy-action``` JSON block for the change you just prepared. Do not repeat prose.',
                },
              ],
              data,
              context: {
                page,
                selected,
                selectedTable: activeTable,
                mode: aiMode,
                replyStyle,
                canEdit,
                memberRole: member.role,
                memberPermissions: member.permissions,
                zoomConfigured: Boolean(zoomStatus.configured),
                zoomAccount: zoomStatus.account?.email || '',
                zoomMeetingSdkConfigured: Boolean(zoomStatus.meetingSdkConfigured),
              },
              mode: aiMode,
              skipModels: triedModels,
              signal: ctl.signal,
              accessToken: await (async () => {
                try {
                  const { data: sessionData } = await backend.auth.getSession();
                  return sessionData.session?.access_token || '';
                } catch {
                  return '';
                }
              })(),
            });
            if (repairRes.model && !triedModels.includes(repairRes.model)) {
              triedModels.push(repairRes.model);
            }
            const repaired = stripStreamingActionBlock(repairRes.content, { isFinal: true });
            if (repaired.action) {
              rawAction = repaired.action;
              blockError = null;
            }
          } catch (repairErr) {
            if (repairErr?.name === 'AbortError') throw repairErr;
          }
        }
      }

      const finishedAt = Date.now();
      const roleBlocked = rawAction ? blockedAiActions(member, rawAction, hasCloudAuth) : [];
      const recentUserText = [...historyMessages]
        .reverse()
        .filter((m) => m.role === 'user')
        .slice(0, 3)
        .map((m) => String(m.content || ''))
        .join('\n');
      const candidateAction = canEdit && rawAction && !roleBlocked.length ? rawAction : null;
      const unapprovedTeacher = candidateAction
        ? unapprovedTeacherAssignment(candidateAction, data, recentUserText)
        : null;
      const acceptedAction = candidateAction && !unapprovedTeacher ? candidateAction : null;

      if (acceptedAction) {
        setPendingAction(acceptedAction);
      }

      const accessNote = canEdit
        ? roleBlocked.length
          ? `Your ${member.role} access does not allow ${roleBlocked.join(', ')}. Ask an Admin to update your permissions or perform this change.`
          : ''
        : member.isGuest
          ? 'You are not signed in, so I can only read, summarize, and copy academy information. Sign in with an authorized account to make changes.'
          : 'Your account has view-only access, so I can only read, summarize, and copy academy information. Ask an admin for edit access to make changes.';

      let contentText =
        visibleText ||
        (acceptedAction
          ? 'I prepared the requested updates below. Please review and confirm to apply them.'
          : canEdit
            ? res.content
            : accessNote);

      // When a signed-out or view-only user asks for a change, always explain
      // the access limitation instead of silently dropping the prepared update.
      if ((!canEdit || roleBlocked.length) && (rawAction || CHANGE_REQUEST_RE.test(lastUserText))) {
        contentText = contentText.includes(accessNote)
          ? contentText
          : `${contentText}\n\n${accessNote}`;
      }

      // Never let a change request end with a "Confirm & Apply" prompt or a
      // "done" claim when no valid confirmation action is available.
      if (canEdit && !acceptedAction) {
        const unreadable = Boolean(blockError);
        const falseConfirmPrompt = CONFIRM_PROMPT_RE.test(visibleText || '');
        const falseClaim =
          CHANGE_REQUEST_RE.test(lastUserText) && CHANGE_CLAIM_RE.test(visibleText || '');
        if (unreadable || falseConfirmPrompt || falseClaim) {
          const cleanedVisible = (visibleText || '')
            .replace(/^.*(?:click|press|tap|use)\s+\*{0,2}confirm\s*(?:&|and)\s*apply\*{0,2}.*$/gim, '')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
          const note =
            'I could not prepare the confirmation button for this change automatically, so nothing was saved yet. Click Retry below or share the exact details and I will prepare it again.';
          contentText = `${cleanedVisible ? `${cleanedVisible}\n\n` : ''}${note}`;
        }
      }
      if (unapprovedTeacher) {
        contentText = `Which teacher should I assign? You have not named a teacher, so I did not add ${unapprovedTeacher} on my own. Tell me the teacher's name and I will prepare the change for your confirmation.`;
      }

      const finalPatch = {
        content: contentText,
        reasoning: res.reasoning,
        phase: 'done',
        pending: false,
        error: false,
        elapsedMs: finishedAt - startedAt,
        thinkingMs: (firstTokenAt || finishedAt) - startedAt,
      };
      updateLastAssistant((cur) => ({
        ...finalPatch,
        thinkingSteps: finalizeSteps(cur.thinkingSteps),
      }));
      mergeAssistantIntoConversation(conversationId, {
        id: assistantStub.id,
        role: 'assistant',
        ...finalPatch,
        createdAt: new Date().toISOString(),
      });
    } catch (err) {
      if (err?.name === 'AbortError') {
        const stoppedAt = Date.now();
        const stoppedPatch = {
          pending: false,
          phase: 'done',
          elapsedMs: stoppedAt - startedAt,
          content: '(Response stopped by user)',
        };
        updateLastAssistant((cur) => ({
          ...stoppedPatch,
          thinkingSteps: finalizeSteps(cur.thinkingSteps),
        }));
        mergeAssistantIntoConversation(conversationId, {
          id: assistantStub.id,
          role: 'assistant',
          ...stoppedPatch,
          reasoning: '',
          createdAt: new Date().toISOString(),
        });
      } else {
        const lastUserText = lastUser?.content || '';
        const pastedZoom =
          canEdit && hasMemberPermission(member, 'teachers', hasCloudAuth)
            ? extractZoomAccountsFromText(lastUserText)
            : [];
        const isZoomPaste =
          canEdit &&
          pastedZoom.length >= 2 &&
          /zoom|account|email|tutor|student|add|assign|update|list/i.test(lastUserText);

        if (isZoomPaste) {
          const recoveredAction = { action: 'assign_zoom_accounts', accounts: pastedZoom };
          setPendingAction(recoveredAction);
          const recoveredPatch = {
            content: `Prepared **${pastedZoom.length} Zoom accounts** below (passwords were ignored and will not be stored). Review the matched students/teachers and click **Confirm & Apply** below to save them.`,
            reasoning: '',
            phase: 'done',
            pending: false,
            error: false,
            elapsedMs: Date.now() - startedAt,
          };
          updateLastAssistant((cur) => ({
            ...recoveredPatch,
            thinkingSteps: finalizeSteps(cur.thinkingSteps),
          }));
          mergeAssistantIntoConversation(conversationId, {
            id: assistantStub.id,
            role: 'assistant',
            ...recoveredPatch,
            createdAt: new Date().toISOString(),
          });
        } else {
          const msg = String(err?.message || '');
          if (/not configured|ZENMUX_API_KEY/i.test(msg)) {
            const fallbackPatch = {
              content: localFallbackAssistant(lastUserText, data),
              reasoning: '',
              phase: 'done',
              pending: false,
              error: false,
              elapsedMs: Date.now() - startedAt,
            };
            updateLastAssistant((cur) => ({
              ...fallbackPatch,
              thinkingSteps: finalizeSteps(cur.thinkingSteps),
            }));
            mergeAssistantIntoConversation(conversationId, {
              id: assistantStub.id,
              role: 'assistant',
              ...fallbackPatch,
              createdAt: new Date().toISOString(),
            });
          } else {
            const errorPatch = {
              content: msg || 'Could not reach SYB Agent. Please try again.',
              reasoning: '',
              phase: 'done',
              pending: false,
              error: true,
              elapsedMs: Date.now() - startedAt,
            };
            updateLastAssistant((cur) => ({
              ...errorPatch,
              thinkingSteps: finalizeSteps(cur.thinkingSteps),
            }));
            mergeAssistantIntoConversation(conversationId, {
              id: assistantStub.id,
              role: 'assistant',
              ...errorPatch,
              createdAt: new Date().toISOString(),
            });
          }
        }
      }
    } finally {
      aiAbortRef.current = null;
      setAiBusy(false);
      const nextQueued = queuedChatsRef.current[0];
      if (nextQueued && !aiAbortRef.current) {
        setQueuedChats((prev) => prev.filter((q) => q.id !== nextQueued.id));
        setTimeout(() => {
          if (!aiBusyRef.current) {
            const ok = dispatchChatRef.current?.(nextQueued.content, { source: 'queue' });
            if (ok === false) {
              setQueuedChats((prev) => [nextQueued, ...prev.filter((q) => q.id !== nextQueued.id)]);
            }
          }
        }, 0);
      }
    }
  }

  async function runSingleAiSideEffect(fx, { createdMeetings = [] } = {}) {
    // Role gate for side effects: WhatsApp/Zoom side effects only run when the
    // signed-in role holds the matching permission (messaging / teachers).
    if ((fx?.type === 'send_whatsapp' || fx?.type === 'import_whatsapp_bookings') && !hasMemberPermission(member, 'messaging', hasCloudAuth)) {
      return {
        ok: false,
        error: 'permission',
        text: `Could not send the WhatsApp message — your ${member.role} access does not include Tasks, Events & WhatsApp.`,
      };
    }
    if (
      (fx?.type === 'create_zoom_meeting' ||
        fx?.type === 'send_zoom_links' ||
        fx?.type === 'update_zoom_meeting' ||
        fx?.type === 'delete_zoom_meeting') &&
      !hasMemberPermission(member, 'teachers', hasCloudAuth)
    ) {
      return {
        ok: false,
        error: 'permission',
        text: `Could not run the Zoom action — your ${member.role} access does not include Teachers & Zoom.`,
      };
    }
    if (fx?.type === 'export_spreadsheet') {
      const p = fx.payload || {};
      const permission = TABLE_PERMISSION_MAP[p.table];
      if (!permission || !hasMemberPermission(member, permission, hasCloudAuth)) {
        return { ok: false, error: 'permission', text: `Could not export ${p.table || 'this list'} — your account does not have access to that section.` };
      }
      if (!Array.isArray(p.rows) || !p.rows.length) {
        return { ok: false, error: 'empty spreadsheet', text: 'No matching records were available to export.' };
      }
      try {
        const XLSX = await loadSpreadsheetTools();
        const worksheet = XLSX.utils.json_to_sheet(p.rows);
        worksheet['!cols'] = (p.columns || []).map((column) => ({ wch: Math.min(36, Math.max(12, String(column).length + 4)) }));
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, String(p.table || 'Export').slice(0, 31));
        XLSX.writeFile(workbook, `${String(p.filename || `SYB-${p.table}-${todayISO()}`).replace(/\.xlsx$/i, '')}.xlsx`);
        return {
          ok: true,
          text: `Downloaded ${p.count || p.rows.length} ${p.table} row${(p.count || p.rows.length) === 1 ? '' : 's'} as an Excel spreadsheet${p.filterDescription ? ` (${p.filterDescription})` : ''}.`,
        };
      } catch {
        return { ok: false, error: 'spreadsheet export failed', text: 'The spreadsheet could not be created. Please try again.' };
      }
    }
    if (fx?.type === 'copy_demo_link') {
      const p = fx.payload || {};
      const url = buildDemoShareLink({
        origin: window.location.origin,
        pathname: window.location.pathname,
        statusFilter: p.status || 'All',
        dateFilter: p.when || '',
        query: p.query || '',
      });
      const ok = await copyToClipboard(url);
      if (ok) {
        return {
          ok: true,
          text: `Demo link copied (${p.count ?? 0} demos) — it opens with the same filters and works without sign-in (view only): ${url}`,
        };
      }
      return {
        ok: false,
        error: 'clipboard unavailable',
        text: `Could not copy automatically. Copy this demo link manually: ${url}`,
      };
    }
    if (fx?.type === 'copy_lead_message') {
      const p = fx.payload || {};
      const text = String(p.text || '').trim();
      if (!text) {
        return {
          ok: false,
          error: 'empty message',
          text: 'Could not copy the lead message — no message parts were selected. Open Lead Messages, tick at least one part, and try again.',
        };
      }
      const ok = await copyToClipboard(text);
      if (ok) {
        return {
          ok: true,
          text: `WhatsApp message for ${p.name || 'this lead'} copied — ready to paste. Adjust parts any time on the Lead Messages page.`,
        };
      }
      return {
        ok: false,
        error: 'clipboard unavailable',
        text: `Could not copy automatically. Open Lead Messages to copy the message for ${p.name || 'this lead'} manually.`,
      };
    }
    if (fx?.type === 'copy_schedule_info' || fx?.type === 'copy_event_info' || fx?.type === 'copy_attendance_info' || fx?.type === 'copy_teacher_info' || fx?.type === 'copy_student_info' || fx?.type === 'copy_demo_info' || fx?.type === 'copy_demos_list' || fx?.type === 'copy_student_link') {
      const p = fx.payload || {};
      const text = String(p.text || p.url || '').trim();
      if (!text) return { ok: false, error: 'empty', text: `Nothing to copy — no details were found.` };
      const ok = await copyToClipboard(text);
      if (ok) {
        const labelMap = {
          copy_teacher_info: `${p.teacherName||'Teacher'}'s ${(p.preset||'full')} info`,
          copy_student_info: `${p.studentName||'Student'} info`,
          copy_demo_info: `Demo info for ${p.studentName||'demo'}`,
          copy_demos_list: `${p.count||''} demos (${p.when||'filtered'})`,
          copy_student_link: `Student link "${p.title||'link'}"`,
          copy_schedule_info: `Schedule for ${p.date||'selected day'}`,
          copy_event_info: `Event ${p.title||''}`,
          copy_attendance_info: `Attendance details for ${p.studentName||'the class'}`,
        };
        return { ok: true, text: `${labelMap[fx.type]||'Info'} copied — ready to paste on WhatsApp. Nothing was sent.` };
      }
      return { ok: false, error: 'clipboard unavailable', text: `Could not copy — please open Quick Copy or the relevant page and use Copy button. Text: ${text.slice(0,400)}` };
    }
    if (fx?.type === 'import_whatsapp_bookings') {
      try {
        const res = await fetch('/api/whatsapp/api/pending-bookings', { cache: 'no-store' });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || json.ok === false) throw new Error(json.error || 'Could not load WhatsApp bookings');
        const bookings = Array.isArray(json.bookings) ? json.bookings : [];
        if (!bookings.length) {
          return { ok: true, text: 'No new WhatsApp demo bookings are waiting. Bookings appear here after a visitor confirms a demo on WhatsApp.' };
        }
        const names = [];
        for (const b of bookings) {
          const record = {
            name: b.name || '',
            date: b.date || '',
            time: b.time || '',
            course: b.course || '',
            teacherPreference: b.teacherPreference || '',
            contact: b.contact || b.whatsapp || '',
            whatsapp: b.whatsapp || b.contact || '',
            age: b.age || '',
            country: b.country || '',
            plan: b.plan || '',
            status: 'Scheduled',
            enrollment: 'Pending',
            payment: 'Pending',
            source: 'WhatsApp Bot',
            notes: [b.notes || '', b.timezone ? `Timezone: ${b.timezone}` : '', 'Booked on WhatsApp'].filter(Boolean).join(' | '),
          };
          const applied = upsertRecord(dataRef.current, 'demos', record);
          if (!applied.ok) throw new Error(applied.error || 'Could not add a demo');
          dataRef.current = applied.data;
          setData(applied.data);
          names.push(record.name || 'New demo');
          await fetch(`/api/whatsapp/api/pending-bookings/${encodeURIComponent(b.id)}`, { method: 'POST' }).catch(() => {});
        }
        return { ok: true, text: `Added ${names.length} WhatsApp demo booking${names.length === 1 ? '' : 's'} to Demos: ${names.join(', ')}.` };
      } catch (e) {
        return { ok: false, error: e?.message || 'unknown error', text: `WhatsApp bookings were not added: ${e?.message || 'unknown error'}` };
      }
    }
    if (fx?.type === 'send_whatsapp') {
      const p = fx.payload || {};
      try {
        await sendWhatsAppMessage(p.number, p.message);
        return { ok: true, text: `WhatsApp message sent to ${p.name || p.number}.` };
      } catch (e) {
        return {
          ok: false,
          error: e?.message || 'unknown error',
          text: `Could not send WhatsApp message to ${p.name || p.number}: ${e?.message || 'unknown error'}`,
        };
      }
    }
    if (fx?.type === 'create_zoom_meeting') {
      const res = await handleCreateZoomMeeting(fx.payload || {});
      return res.ok
        ? {
            ok: true,
            meeting: res.meeting,
            text: `Zoom meeting created${res.meeting?.joinUrl ? ` (${res.meeting.joinUrl})` : ''}.`,
          }
        : {
            ok: false,
            error: res.error || 'unknown error',
            text: `Zoom meeting was not created: ${res.error || 'unknown error'}`,
          };
    }
    if (fx?.type === 'send_zoom_links') {
      const meeting =
        createdMeetings.find((m) => m.id === fx.payload?.meetingId) ||
        findZoomMeeting(dataRef.current, fx.payload?.meetingId);
      const res = await handleSendZoomLinks(meeting, fx.payload?.recipients || ['student', 'teacher']);
      return {
        ok: Boolean(res.ok),
        error: res.failed?.join('; ') || '',
        text: res.ok
          ? 'Zoom join links sent on WhatsApp.'
          : `Zoom links could not all be sent (${(res.failed || []).join('; ') || 'no WhatsApp number'}).`,
      };
    }
    if (fx?.type === 'update_zoom_meeting') {
      const meeting =
        createdMeetings.find((m) => m.id === fx.payload?.meetingId) ||
        findZoomMeeting(dataRef.current, fx.payload?.meetingId);
      if (!meeting) return { ok: false, error: 'not found', text: 'Zoom meeting was not found.' };
      const res = await handleUpdateZoomMeeting(meeting, fx.payload?.patch || {});
      return res.ok
        ? { ok: true, text: `Zoom meeting updated for ${meeting.studentName || meeting.topic}.` }
        : {
            ok: false,
            error: res.error || 'unknown error',
            text: `Zoom meeting was not updated: ${res.error || 'unknown error'}`,
          };
    }
    if (fx?.type === 'delete_zoom_meeting') {
      const meeting =
        createdMeetings.find((m) => m.id === fx.payload?.meetingId) ||
        findZoomMeeting(dataRef.current, fx.payload?.meetingId);
      if (!meeting) return { ok: false, error: 'not found', text: 'Zoom meeting was not found.' };
      const res = await handleDeleteZoomMeeting(meeting);
      return res?.ok
        ? { ok: true, text: `Zoom meeting deleted for ${meeting.studentName || meeting.topic}.` }
        : {
            ok: false,
            error: res?.error || 'could not delete on Zoom',
            text: `Zoom meeting was removed from the app, but Zoom said: ${res?.error || 'could not delete'}`,
          };
    }
    return { ok: true, text: '' };
  }

  async function runGoalTurn(historyMessages, conversationId = activeChatId, resumeRecord = null) {
    const startedAt = resumeRecord?.startedAt || Date.now();
    const goalId = resumeRecord?.id || `GOAL-${genId('G')}`;
    const lastUser = [...historyMessages].reverse().find((m) => m.role === 'user');
    const goalPrompt = resumeRecord?.goalPrompt || lastUser?.content || '';
    const initialDataSnapshot = dataRef.current;

    const finalizeSteps = (steps = []) =>
      steps.map((s) => ({
        ...s,
        status: 'done',
        label: s.label.replace(/[…]+$|…$/, ''),
      }));

    const initialGoalState = {
      id: goalId,
      status: 'running',
      phase: 'executing',
      round: 1,
      retryCount: 0,
      isOffline: typeof navigator !== 'undefined' && navigator.onLine === false,
      statusLabel: resumeRecord ? 'Resuming your goal…' : 'Starting your goal…',
      checklist: resumeRecord?.checklist || [],
      appliedCount: resumeRecord?.appliedLog?.length || 0,
      verified: false,
      startedAt,
    };

    const assistantStub = {
      id: `MSG-${genId('M')}`,
      role: 'assistant',
      content: '',
      reasoning: '',
      thinkingSteps: [
        {
          id: 'goal-start',
          label: resumeRecord ? 'Resuming unfinished goal…' : 'Working on your goal…',
          status: 'active',
        },
      ],
      goalState: initialGoalState,
      phase: 'thinking',
      pending: true,
      startedAt,
      firstTokenAt: null,
      thinkingMs: null,
      elapsedMs: null,
      createdAt: new Date().toISOString(),
    };

    setChat([...historyMessages, assistantStub]);
    aiBusyRef.current = true;
    setAiBusy(true);
    setActiveGoal(initialGoalState);
    setPendingAction(null);
    setLastAppliedUndo(null);

    const ctl = new AbortController();
    aiAbortRef.current = ctl;

    const updateLastAssistant = (updater) =>
      setChat((prev) => {
        const next = [...prev];
        for (let i = next.length - 1; i >= 0; i--) {
          if (next[i].role === 'assistant' && next[i].pending) {
            const patch = typeof updater === 'function' ? updater(next[i]) : updater;
            next[i] = { ...next[i], ...patch };
            break;
          }
        }
        return next;
      });

    let firstTokenAt = null;
    try {
      const res = await runGoalLoop({
        goalPrompt,
        historyMessages,
        getLatestData: () => dataRef.current,
        commitData: commitGoalData,
        saveCloudNow: saveDataToCloudNow,
        context: {
          page,
          selected,
          selectedTable: activeTable,
          mode: 'goal',
          replyStyle,
          canEdit,
          memberRole: member.role,
          memberPermissions: member.permissions,
          zoomConfigured: Boolean(zoomStatus.configured),
          zoomAccount: zoomStatus.account?.email || '',
          zoomMeetingSdkConfigured: Boolean(zoomStatus.meetingSdkConfigured),
        },
        canEdit,
        permissions,
        runSingleSideEffect: runSingleAiSideEffect,
        signal: ctl.signal,
        initialAppliedLog: resumeRecord?.appliedLog || [],
        initialCompletedSideEffectKeys: resumeRecord?.completedSideEffectKeys || [],
        goalId,
        startedAt,
        onGoalState: (gs) => {
          setActiveGoal(gs);
          updateLastAssistant({ goalState: gs });
        },
        onStep: (steps) => {
          updateLastAssistant({ thinkingSteps: steps });
        },
        onReasoning: (reasoningText) => {
          updateLastAssistant({ reasoning: reasoningText });
        },
        onContent: (visiblePreview) => {
          if (!firstTokenAt && visiblePreview) {
            firstTokenAt = Date.now();
          }
          updateLastAssistant((cur) => ({
            content: visiblePreview,
            firstTokenAt: cur.firstTokenAt || firstTokenAt,
            thinkingMs: firstTokenAt ? firstTokenAt - startedAt : cur.thinkingMs,
            phase: visiblePreview ? 'writing' : cur.phase,
          }));
        },
        onPersistGoal: (payload) => {
          persistActiveGoalRecord(
            payload
              ? {
                  ...payload,
                  conversationId,
                  historyMessages,
                }
              : null
          );
        },
      });

      const finishedAt = Date.now();
      if (res.didMutate) {
        setLastAppliedUndo(initialDataSnapshot);
      }

      const finalPatch = {
        content: res.content,
        reasoning: res.reasoning || '',
        goalSummary: res.goalSummary,
        goalState: null,
        phase: 'done',
        pending: false,
        error: false,
        elapsedMs: finishedAt - startedAt,
        thinkingMs: (firstTokenAt || finishedAt) - startedAt,
      };
      updateLastAssistant((cur) => ({
        ...finalPatch,
        thinkingSteps: finalizeSteps(cur.thinkingSteps),
      }));
      mergeAssistantIntoConversation(conversationId, {
        id: assistantStub.id,
        role: 'assistant',
        ...finalPatch,
        createdAt: new Date().toISOString(),
      });

      if (!chatOpen) {
        setToast(
          res.verified
            ? 'Goal verified & completed — open SYB Agent to review'
            : 'SYB Agent goal needs your input — open chat to review'
        );
      }
    } catch (err) {
      persistActiveGoalRecord(null);
      if (err?.name === 'AbortError') {
        const stoppedAt = Date.now();
        const stoppedPatch = {
          pending: false,
          phase: 'done',
          goalState: null,
          elapsedMs: stoppedAt - startedAt,
          content: '(Goal stopped by user)',
        };
        updateLastAssistant((cur) => ({
          ...stoppedPatch,
          thinkingSteps: finalizeSteps(cur.thinkingSteps),
        }));
        mergeAssistantIntoConversation(conversationId, {
          id: assistantStub.id,
          role: 'assistant',
          ...stoppedPatch,
          reasoning: '',
          createdAt: new Date().toISOString(),
        });
      } else {
        const msg = String(err?.message || '');
        const fallback = /not configured|ZENMUX_API_KEY/i.test(msg);
        const errorPatch = {
          content: fallback
            ? localFallbackAssistant(goalPrompt, dataRef.current)
            : msg || 'Could not complete your goal right now. Please try again.',
          reasoning: '',
          goalState: null,
          phase: 'done',
          pending: false,
          error: !fallback,
          elapsedMs: Date.now() - startedAt,
        };
        updateLastAssistant((cur) => ({
          ...errorPatch,
          thinkingSteps: finalizeSteps(cur.thinkingSteps),
        }));
        mergeAssistantIntoConversation(conversationId, {
          id: assistantStub.id,
          role: 'assistant',
          ...errorPatch,
          createdAt: new Date().toISOString(),
        });
      }
    } finally {
      aiAbortRef.current = null;
      setActiveGoal(null);
      setAiBusy(false);
      const nextQueued = queuedChatsRef.current[0];
      if (nextQueued && !aiAbortRef.current) {
        setQueuedChats((prev) => prev.filter((q) => q.id !== nextQueued.id));
        setTimeout(() => {
          if (!aiBusyRef.current) {
            const ok = dispatchChatRef.current?.(nextQueued.content, { source: 'queue' });
            if (ok === false) {
              setQueuedChats((prev) => [nextQueued, ...prev.filter((q) => q.id !== nextQueued.id)]);
            }
          }
        }, 0);
      }
    }
  }

  function dispatchChat(text, { source = 'input' } = {}) {
    const clean = String(text || '').trim();
    if (!clean) return false;
    if (!takeAiRateLimitSlot()) return false;
    const userMessage = {
      id: `MSG-${genId('M')}`,
      role: 'user',
      content: clean,
      createdAt: new Date().toISOString(),
    };
    const nextHistory = [...chatRef.current, userMessage];
    if (source === 'input') setChatText('');

    let conversation = (data.agentChats || []).find((c) => c.id === activeChatId);
    if (conversation) {
      conversation = appendMessages(conversation, [userMessage]);
    } else {
      conversation = createConversation(member, nextHistory);
      setActiveChatId(conversation.id);
    }
    saveConversation(conversation);

    if (aiMode === 'goal') {
      runGoalTurn(nextHistory, conversation.id);
    } else {
      runChatTurn(nextHistory, conversation.id);
    }
    return true;
  }

  function enqueueChat(text) {
    const clean = String(text || '').trim();
    if (!clean) return;
    setQueuedChats((prev) => [...prev, {
      id: `Q-${genId('Q')}`,
      content: clean,
      createdAt: new Date().toISOString(),
    }]);
    setChatText('');
    setToast('Message queued. It will send automatically when the current reply finishes.', { kind: 'info' });
  }

  function removeQueuedChat(id) {
    setQueuedChats((prev) => prev.filter((q) => q.id !== id));
  }

  function editQueuedChat(id) {
    const item = queuedChatsRef.current.find((q) => q.id === id);
    if (!item) return;
    setQueuedChats((prev) => prev.filter((q) => q.id !== id));
    setChatText(item.content);
  }

  function sendQueuedChatNow(id) {
    // "Send next" means: put this item at the front of the queue.
    // It will auto-send when the current reply finishes (or immediately if idle).
    const item = queuedChatsRef.current.find((q) => q.id === id);
    if (!item) return;
    const rest = queuedChatsRef.current.filter((q) => q.id !== id);
    const next = [item, ...rest];
    queuedChatsRef.current = next;
    setQueuedChats(next);
    if (!aiBusyRef.current) {
      const first = next[0];
      queuedChatsRef.current = next.slice(1);
      setQueuedChats(queuedChatsRef.current);
      dispatchChat(first.content, { source: 'queue' });
    } else {
      setToast('Moved to next in queue. It will send after the current reply.', { kind: 'info' });
    }
  }

  function sendChat(overrideText) {
    const text = String(overrideText ?? chatText).trim();
    if (!text) return;
    if (aiBusy) {
      enqueueChat(text);
      return;
    }
    dispatchChat(text, { source: overrideText === undefined ? 'input' : 'quick' });
  }

  function askPrompt(prompt) {
    setChatOpen(true);
    setChatMinimized(false);
    sendChat(prompt);
  }

  function stopChat() {
    // Stopping should also clear queued messages so they don't auto-send
    // after an intentional stop.
    queuedChatsRef.current = [];
    setQueuedChats([]);
    skipQueueDrainRef.current = true;
    persistActiveGoalRecord(null);
    setActiveGoal(null);
    aiAbortRef.current?.abort();
  }

  function resetChat() {
    // Starting a new conversation should also stop a long-running reply or goal.
    persistActiveGoalRecord(null);
    setActiveGoal(null);
    if (aiBusy) {
      skipQueueDrainRef.current = true;
      aiAbortRef.current?.abort();
    }
    // Drop the remembered conversation first, otherwise the restore effect
    // below immediately reopens it and the New chat button appears dead.
    try {
      localStorage.removeItem(`syb_active_chat_${member.id}`);
    } catch {
      // localStorage may be unavailable
    }
    queuedChatsRef.current = [];
    setQueuedChats([]);
    setChat([]);
    setActiveChatId('');
    setPendingAction(null);
    setLastAppliedUndo(null);
  }

  function regenerateLast() {
    if (aiBusy) return;
    if (!takeAiRateLimitSlot()) return;
    const idx = [...chat].reverse().findIndex((m) => m.role === 'user');
    if (idx < 0) return;
    const realIdx = chat.length - 1 - idx;
    const slice = chat.slice(0, realIdx + 1);
    if (aiMode === 'goal') {
      runGoalTurn(slice, activeChatId);
    } else {
      runChatTurn(slice, activeChatId);
    }
  }

  function editUserMessage(index) {
    if (aiBusy) return;
    const message = chat[index];
    if (!message || message.role !== 'user') return;
    // Pull the prompt back into the composer without undoing saved academy changes.
    setChat((current) => current.slice(0, index));
    setChatText(message.content || '');
    setPendingAction(null);
    const conversation = (data.agentChats || []).find((c) => c.id === activeChatId);
    if (conversation) {
      const keptMessages = (conversation.messages || []).slice(0, index);
      saveConversation({
        ...conversation,
        messages: keptMessages,
        title: keptMessages.find((m) => m.role === 'user')?.content?.slice(0, 64) || conversation.title,
      });
    }
  }

  async function runAiSideEffects(sideEffects = []) {
    const results = [];
    const createdMeetings = [];
    for (const fx of sideEffects || []) {
      const res = await runSingleAiSideEffect(fx, { createdMeetings });
      if (res.meeting) createdMeetings.push(res.meeting);
      if (res.text) results.push(res);
    }
    return results;
  }

  async function confirmPendingAiAction() {
    if (!pendingAction) return;
    if (!guardEdit()) return;
    const blockedNow = blockedAiActions(member, pendingAction, hasCloudAuth);
    if (blockedNow.length) {
      const msg = `Your ${member.role} access does not allow ${blockedNow.join(', ')}. Ask an Admin to update your permissions or perform this change.`;
      setToast(msg);
      setChat((c) => [...c, { role: 'assistant', content: msg, error: true }]);
      setPendingAction(null);
      return;
    }
    const snapshotBefore = data;
    const recentUserText = [...chat]
      .reverse()
      .filter((m) => m.role === 'user')
      .slice(0, 3)
      .map((m) => String(m.content || ''))
      .join('\n');
    const result = executeAiAction(pendingAction, data, member, hasCloudAuth, { userText: recentUserText });
    if (!result.ok) {
      setToast(result.summary);
      setChat((c) => [...c, { role: 'assistant', content: result.summary, error: true }]);
      setPendingAction(null);
      return;
    }
    setData(result.data);
    if (result.data !== data) setLastAppliedUndo(snapshotBefore);
    setPendingAction(null);

    let summary = result.summary;
    let fxFailed = false;
    const sideFx = [...(result.sideEffects || []), ...(result.sideEffect ? [result.sideEffect] : [])];
    if (sideFx.length) {
      setToast('Applying action...');
      const fxResults = await runAiSideEffects(sideFx);
      fxFailed = fxResults.some((r) => !r.ok);
      const fxText = fxResults.map((r) => r.text).join(' ');
      if (fxText) summary = `${summary} ${fxText}`.trim();
      setToast(fxFailed ? 'Action partly applied - review the details below.' : summary);
    } else {
      setToast(summary);
    }

    const dataChanged = result.data !== data;
    const doneMsg = fxFailed
      ? dataChanged
        ? `Applied with issues - ${summary}`
        : `Could not complete - ${summary}`
      : `Done - ${summary}`;
    setChat((c) => [...c, { role: 'assistant', content: doneMsg }]);
    const conversation = (data.agentChats || []).find((c) => c.id === activeChatId);
    if (conversation) {
      saveConversation(
        appendMessages(conversation, [
          { role: 'assistant', content: doneMsg, createdAt: new Date().toISOString() },
        ])
      );
    }
  }

  function undoLastAiAction() {
    if (!lastAppliedUndo) return;
    if (!guardEdit()) return;
    setData(lastAppliedUndo);
    setLastAppliedUndo(null);
    setToast('Undid last change');
  }

  // --- Command Palette & Global Search ---
  const commandItems = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    const items = [];

    const quickActions = canEdit
      ? [
          {
            id: 'qa-demo',
            group: 'Quick Action',
            title: 'Book a new demo class',
            sub: 'Assign teacher & PKT time',
            run: () => setModal({ type: 'record', table: 'demos' }),
          },
          {
            id: 'qa-student',
            group: 'Quick Action',
            title: 'Enroll a new student',
            sub: 'Set weekly schedule & fee plan',
            run: () => setModal({ type: 'record', table: 'students' }),
          },
          {
            id: 'qa-lead',
            group: 'Quick Action',
            title: 'Add a new lead',
            sub: 'Save prospective inquiry',
            run: () => setModal({ type: 'record', table: 'leads' }),
          },
          {
            id: 'qa-task',
            group: 'Quick Action',
            title: 'Add a task',
            sub: 'Create admin reminder',
            run: () =>
              setModal({
                type: 'record',
                table: 'tasks',
                record: { dueDate: today, priority: 'High', status: 'To Do', category: 'Operations', assignee: 'Admin' },
              }),
          },
          {
            id: 'qa-coverup',
            group: 'Quick Action',
            title: 'Schedule a coverup class',
            sub: 'Makeup class in free 1-hour window',
            run: () =>
              setModal({
                type: 'record',
                table: 'sessions',
                record: { date: today, type: 'Coverup', status: 'Pending' },
              }),
          },
        ]
      : [];

    for (const qa of quickActions) {
      if (!q || qa.title.toLowerCase().includes(q) || qa.sub.toLowerCase().includes(q)) {
        items.push(qa);
      }
    }

    const allPages = nav
      .flatMap(([, list]) => list.map(([label]) => label))
      .filter((label) => canMemberViewPage(member, label, hasCloudAuth));
    for (const p of allPages) {
      if (!q || p.toLowerCase().includes(q)) {
        items.push({
          id: `page-${p}`,
          group: 'Page',
          title: p,
          sub: 'Jump to section',
          run: () => go(p),
        });
      }
    }

    // Read-only viewers never see course details in search/palette results.
    if (q && canMemberViewPage(member, 'Courses', hasCloudAuth)) {
      for (const c of mergedCourses.courses) {
        if (
          c.title.toLowerCase().includes(q) ||
          (c.tagline || '').toLowerCase().includes(q) ||
          (c.program || '').toLowerCase().includes(q)
        ) {
          items.push({
            id: `course-${c.slug}`,
            group: 'Course',
            title: c.title,
            sub: `${c.program} · ${c.level || 'All Ages'}`,
            run: () => go('Courses', { course: c.slug }),
          });
        }
      }

      for (const t of ['tasks', 'events', 'intake', 'students', 'demos', 'leads', 'teachers', 'slots', 'zoom']) {
        for (const r of data[t] || []) {
          if (Object.values(r).some((v) => String(v || '').toLowerCase().includes(q))) {
            const subBits = [
              r.course,
              r.teacher,
              r.subjects,
              r.plan,
              r.weekday,
              r.date ? prettyDate(r.date) : '',
              r.status,
              r.category,
              r.phone,
            ]
              .map((v) => String(v || '').trim())
              .filter(Boolean);
            items.push({
              id: `rec-${t}-${r.id}`,
              group: TABLES[t].title,
              title: r.name || r.title || r.studentName || r.person || r.id,
              sub: subBits.slice(0, 3).join(' · ') || TABLES[t].title,
              run: () => {
                if (t === 'slots') go('Schedule', { scheduleTab: 'Slots' });
                else go(TABLES[t].title, { selected: r });
              },
            });
          }
        }
      }

      items.push({
        id: 'ask-ai-palette',
        group: 'SYB Agent',
        title: `Ask SYB Agent: "${globalQuery.trim()}"`,
        sub: 'Run in AI operations assistant',
        run: () => askPrompt(globalQuery.trim()),
      });
    }

    if (!q && paletteRecents.length) {
      const recentItems = paletteRecents
        .map((r) => {
          const live = items.find((x) => x.id === r.id);
          if (live) return live;
          if (r.group === 'Page') return { ...r, run: () => go(r.title) };
          return null;
        })
        .filter(Boolean);
      const seen = new Set(recentItems.map((x) => x.id));
      return [...recentItems, ...items.filter((x) => !seen.has(x.id))].slice(0, 12);
    }

    return items.slice(0, q ? 18 : 12);
  }, [globalQuery, data, canEdit, today, nav, mergedCourses.courses, paletteRecents]);

  useEffect(() => {
    setPaletteIndex(0);
  }, [globalQuery, searchOpen]);

  // Auth loading / login screens
  if (!authState.ready) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-10" aria-busy="true">
        <span className="sr-only">Connecting to your workspace…</span>
        <PageSkeleton cards={2} rows={5} />
      </div>
    );
  }

  const currentDemoLink = readDemoLinkFromLocation(window.location);
  const signedOutDemoLink = false;

  const isSignedOutDemoViewMode = Boolean(
    backend && authState.user && !isAuthorizedMember && page === 'Demos' && currentDemoLink.isDemoLink
  );

  if (isSignedOutDemoViewMode) {
    return (
      <div className="min-h-screen bg-pale text-ink">
        <DemoViewOnlyPage
          demos={signedOutDemoRows}
          today={effectiveToday}
          dateFilter={demoDateFilter}
          onDateFilterChange={handleDemoDateFilterChange}
          statusFilter={filter}
          onStatusFilterChange={handleStatusFilterChange}
          query={query}
          onQueryChange={handleDemoQueryChange}
          loading={demoViewState.loading}
          error={demoViewState.error}
          onRetry={() => { void loadDemoView(); }}
          onSignIn={enterLogin}
        />
        <ToastStack
          toasts={toasts}
          onDismiss={dismissToast}
          onUndo={(t) => {
            t.onUndo?.();
            dismissToast(t.id);
          }}
          onRetry={(t) => {
            t.onRetry?.();
            dismissToast(t.id);
          }}
        />
      </div>
    );
  }

  // Login-only: without an authorized sign-in there is no app at all — no
  // preview, no demo-view, no direct-link data. While the member row loads
  // (user present, member not yet checked) show a neutral connecting state
  // so no academy data can flash before authorization completes.
  if (backend && authState.user && !authState.member && !passwordRecovery) {
    return <AppShellSkeleton />;
  }

  if (backend && (!authState.user || !isAuthorizedMember) && !passwordRecovery) {
    return (
      <LoginScreen
        email={loginEmail}
        setEmail={setLoginEmail}
        password={loginPassword}
        setPassword={setLoginPassword}
        busy={loginBusy}
        error={authState.error}
        onPreview={null}
        onForgotPassword={async (resetEmail) => {
          const { error } = await backend.auth.resetPasswordForEmail(resetEmail, {
            redirectTo: window.location.origin + window.location.pathname,
          });
          return { error: error?.message || null };
        }}
        recovery={passwordRecovery}
        newPassword={newPassword}
        setNewPassword={setNewPassword}
        confirmPassword={confirmPassword}
        setConfirmPassword={setConfirmPassword}
        recoveryBusy={recoveryBusy}
        recoveryError={recoveryError}
        onSaveNewPassword={async () => {
          setRecoveryError('');
          if (newPassword.length < 6) {
            setRecoveryError('New password must be at least 6 characters long.');
            return;
          }
          if (newPassword !== confirmPassword) {
            setRecoveryError('Passwords do not match. Please type them again.');
            return;
          }
          setRecoveryBusy(true);
          const { error } = await backend.auth.updateUser({ password: newPassword });
          setRecoveryBusy(false);
          if (error) {
            setRecoveryError(friendlyAuthError(error.message));
          } else {
            sessionStorage.removeItem(PASSWORD_RECOVERY_FLAG);
            setPasswordRecovery(false);
            setNewPassword('');
            setConfirmPassword('');
            setAuthState((s) => ({ ...s, error: '' }));
            setToast('Password updated — welcome back!');
          }
        }}
        onLogin={async () => {
          setLoginBusy(true);
          const { error } = await backend.auth.signInWithPassword({
            email: loginEmail,
            password: loginPassword,
          });
          setLoginBusy(false);
          if (error) setAuthState((s) => ({ ...s, error: error.message }));
          else {
            setAuthState((s) => ({ ...s, error: '' }));
            setToast('Signed in');
          }
        }}
      />
    );
  }

  // Database-only loading gate: wait for shared copy before showing workspace.
  if (backend && authState.user && (!cloudLoaded || !cloudWritable)) {
    if (!cloudLoaded) {
      return <AppShellSkeleton />;
    }
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-10" aria-busy="false">
        <span className="sr-only">The shared database could not be reached.</span>
        <div className="rounded-xl border border-danger/30 bg-white p-5">
          <b className="block text-sm font-semibold text-danger">Could not load the shared academy data</b>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            {cloudError || 'Check the internet connection and try again.'} Nothing was changed, and it will retry automatically.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={retryCloudNow} className="rounded-lg bg-brand px-3 py-1.5 text-[11px] font-semibold text-white">
              Retry now
            </button>
            <button
              type="button"
              onClick={() => backend?.auth.signOut()}
              className="rounded-lg border border-line bg-white px-3 py-1.5 text-[11px] font-semibold text-ink"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const userDisplayName =
    authState.user?.user_metadata?.display_name ||
    authState.user?.email?.split('@')[0] ||
    'Admin';

  return (
    <PermissionsProvider value={permissions}>
      <div className="min-h-screen bg-pale text-ink">
      <input
        ref={fileRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        hidden
        onChange={(e) => handleImportFile(e.target.files?.[0])}
      />

      {/* Memoized Sidebar — only re-renders when its own props change, not on every data save */}
      <Suspense fallback={<SidebarSkeleton />}>
        <Sidebar
          nav={nav}
          page={page}
          go={go}
          counts={{
            pendingCount,
            openTasksCount,
            todayEventsCount,
            scheduleConflicts: scheduleConflicts.length,
            followUpTotal: followUpPipeline.counts.total,
            pendingDemosCount,
            newLeadsCount,
            intakeCount: (data.intake || []).length,
            coursesCount: mergedCourses.totalCount,
          }}
          coursesCount={mergedCourses.totalCount}
          member={member}
          sync={sync}
          lastSyncAt={lastSyncAt}
          pendingSaves={pendingSaves}
          userDisplayName={userDisplayName}
          email={authState.user?.email || 'Administrator'}
          authUser={authState.user}
          backend={backend}
          mobileMenu={mobileMenu}
          setMobileMenu={setMobileMenu}
          collapsed={sidebarCollapsed}
          setHistoryOpen={setHistoryOpen}
          enterLogin={enterLogin}
          canViewPage={canViewPage}
        />
      </Suspense>

      {/* Main Content */}
      <main
        className={`min-h-screen transition-[margin] duration-200 ${
          sidebarCollapsed ? 'lg:ml-16' : 'lg:ml-60'
        }`}
      >
        {/* Top Bar */}
        <header className="sticky top-0 z-10 flex h-14 items-center justify-between border-b border-line bg-white/95 px-4 backdrop-blur-xs sm:h-16 sm:px-7">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenu(true)}
              className="grid size-8 place-items-center rounded-lg text-ink hover:bg-pale lg:hidden"
              aria-label="Open menu"
              aria-controls="primary-navigation"
              aria-expanded={mobileMenu}
            >
              <Menu size={19} />
            </button>
            <button
              type="button"
              onClick={() => setSidebarCollapsed((v) => !v)}
              className="hidden size-8 place-items-center rounded-lg text-muted transition hover:bg-pale hover:text-ink lg:grid"
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-controls="primary-navigation"
              aria-expanded={!sidebarCollapsed}
            >
              {sidebarCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            </button>
            <div className="flex items-center gap-1.5 text-xs text-muted">
              <span className="hidden sm:inline">SYB Hedayat</span>
              <ChevronRight size={14} className="hidden text-muted sm:inline" />
              <b className="min-w-0 break-words font-semibold text-ink">{page}</b>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => go('Attendance')}
              className="hidden items-center gap-1.5 rounded-full border border-line bg-pale px-3 py-1.5 text-[11px] font-semibold transition hover:border-brand/30 hover:bg-white md:inline-flex"
              title="Open Attendance register"
            >
              <span className="text-brand">{presentCount} Present</span>
              <span className="text-muted">·</span>
              <span className="text-gold">{pendingCount} Pending</span>
            </button>

            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  if (!canMemberViewPage(member, page, hasCloudAuth)) {
                    setToast(
                      `Your ${member.role} access does not include ${page.toLowerCase()}. Ask an Admin to update your permissions.`
                    );
                    return;
                  }
                  setModal({ type: 'quick-add' });
                }}
                title="Quick Add (Task, Event, Lead, Demo, Follow-up, Student, Class, Coverup)"
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-brand px-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-brand-2 sm:px-3"
              >
                <Plus size={14} />
                <span className="hidden sm:inline">Quick Add</span>
                <span className="sm:hidden">Add</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="flex h-9 items-center gap-2 rounded-lg border border-line bg-pale px-2.5 text-xs text-muted transition hover:border-brand/30 hover:text-ink sm:w-52"
            >
              <Search size={15} />
              <span className="hidden flex-1 text-left sm:inline">Search students, teachers, demos…</span>
              <kbd className="hidden rounded border border-line bg-white px-1.5 py-0.5 text-[10px] text-muted sm:inline">
                ⌘K
              </kbd>
            </button>

            <button
              type="button"
              title="Copy direct page link"
              aria-label="Copy direct page link"
              onClick={async () => {
                const url = `${location.origin}${location.pathname}#${pageSlug(page)}`;
                try {
                  await navigator.clipboard.writeText(url);
                  setToast('Direct page link copied');
                } catch {
                  setToast('Could not copy the link — browser permission is required');
                }
              }}
              className="grid size-9 place-items-center rounded-lg text-muted transition hover:bg-pale hover:text-ink"
            >
              <Link size={17} />
            </button>

            <div className="relative" ref={notifRef}>
              <button
                type="button"
                title="Notifications"
                onClick={() => setNotifOpen((o) => !o)}
                className="relative grid size-9 place-items-center rounded-lg text-muted transition hover:bg-pale hover:text-ink"
              >
                <Bell size={17} />
                {notifCount > 0 && (
                  <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-gold ring-2 ring-white" />
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 top-11 z-40 max-h-[calc(100dvh-5.5rem)] w-72 max-w-[calc(100vw-1.5rem)] overflow-y-auto overscroll-contain rounded-xl border border-line bg-white p-2 shadow-xl">
                  <div className="border-b border-line px-2.5 py-2 text-xs font-bold text-ink">
                    Notifications ({notifCount})
                  </div>
                  <div className="divide-y divide-line">
                    <button
                      type="button"
                      onClick={() => go('Events')}
                      className="flex w-full items-center justify-between gap-2 px-2.5 py-2.5 text-left text-xs hover:bg-pale"
                    >
                      <span className="inline-flex min-w-0 items-center gap-1.5">
                        <CalendarDays size={12} className="shrink-0 text-brand-2" />
                        <span className="break-words">Today's schedule (classes, demos & events)</span>
                      </span>
                      <b className="text-brand-2">{todayEventsCount}</b>
                    </button>
                    <button
                      type="button"
                      onClick={() => go('Tasks')}
                      className="flex w-full items-center justify-between px-2.5 py-2.5 text-left text-xs hover:bg-pale"
                    >
                      <span>Overdue tasks</span>
                      <b className="text-danger">{overdueTasksCount}</b>
                    </button>
                    <button
                      type="button"
                      onClick={() => go('Attendance')}
                      className="flex w-full items-center justify-between px-2.5 py-2.5 text-left text-xs hover:bg-pale"
                    >
                      <span>Unmarked past classes</span>
                      <b className="text-gold">{overdueCount}</b>
                    </button>
                    <button
                      type="button"
                      onClick={() => go('Demos')}
                      className="flex w-full items-center justify-between px-2.5 py-2.5 text-left text-xs hover:bg-pale"
                    >
                      <span>Demos without a teacher</span>
                      <b className="text-brand">{unassignedDemosCount}</b>
                    </button>
                    <button
                      type="button"
                      onClick={() => go('Students')}
                      className="flex w-full items-center justify-between px-2.5 py-2.5 text-left text-xs hover:bg-pale"
                    >
                      <span>Students missing class time or teacher</span>
                      <b className="text-danger">{incompleteStudentsCount}</b>
                    </button>
                    <button
                      type="button"
                      onClick={() => go('Issues')}
                      className="flex w-full items-center justify-between px-2.5 py-2.5 text-left text-xs hover:bg-pale"
                    >
                      <span>Teacher schedule conflicts</span>
                      <b className="text-danger">{scheduleConflicts.length}</b>
                    </button>
                    <button
                      type="button"
                      onClick={() => go('Follow-ups')}
                      className="flex w-full items-center justify-between px-2.5 py-2.5 text-left text-xs hover:bg-pale"
                    >
                      <span>Students awaiting payment / follow-up</span>
                      <b className="text-gold">{followUpPipeline.counts.total}</b>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {dailyTasksOpen && (
          <ModalShell
            eyebrow="TODAY'S TASKS"
            title={`Today's tasks (${dailyPopupTasks.length})`}
            sub="These tasks are due today or already overdue. Open one to handle it in Tasks."
            onClose={dismissDailyTasks}
            footer={
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="secondary" onClick={dismissDailyTasks}>
                  Later
                </Button>
                <Button
                  variant="primary"
                  onClick={() => {
                    dismissDailyTasks();
                    go('Tasks');
                  }}
                >
                  Open Tasks
                </Button>
              </div>
            }
          >
            <div className="space-y-1.5">
              {dailyPopupTasks.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    dismissDailyTasks();
                    go('Tasks', { selected: t });
                  }}
                  className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-pale/60 px-3 py-2.5 text-left transition hover:bg-pale"
                >
                  <span className="min-w-0 flex-1">
                    <b className="block break-words text-xs font-semibold text-ink">{t.title}</b>
                    <span className="mt-0.5 block break-words text-[11px] text-muted">
                      {[t.priority, t.category, t.assignee, t.dueDate < today ? `Overdue since ${prettyDate(t.dueDate)}` : t.dueTime ? `Due ${t.dueTime}` : 'Due today']
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                  <Badge status={t.dueDate < today ? 'Overdue' : 'Today'} />
                </button>
              ))}
            </div>
          </ModalShell>
        )}

        {shortcutsOpen && (
          <ModalShell
            eyebrow="KEYBOARD SHORTCUTS"
            title="Keyboard shortcuts"
            sub="Use these keys to work faster. Press ? to close this panel again."
            onClose={() => setShortcutsOpen(false)}
            footer={
              <Button variant="primary" onClick={() => setShortcutsOpen(false)}>
                Done
              </Button>
            }
          >
            <div className="space-y-2 text-xs">
              {[
                ['Ctrl / ⌘ + K', 'Search — student, teacher, demo, any page'],
                ['Ctrl / ⌘ + J', 'Open / minimize the SYB Agent'],
                ['Alt + N', 'Open Quick Add'],
                ['?', 'This shortcuts panel'],
                ['Esc', 'Close search / panel'],
                ['↑ / ↓ + Enter', 'Select a search result and open it'],
              ].map(([keys, desc]) => (
                <div key={keys} className="flex items-center justify-between gap-3 rounded-lg border border-line bg-pale/60 px-3 py-2.5">
                  <kbd className="shrink-0 rounded border border-line bg-white px-2 py-0.5 text-[11px] font-bold text-ink">{keys}</kbd>
                  <span className="min-w-0 flex-1 text-right text-muted">{desc}</span>
                </div>
              ))}
            </div>
          </ModalShell>
        )}

        {/* Command Palette & Global Search Modal */}
        {searchOpen && (
          <div
            className="fixed inset-0 z-50 flex touch-none items-start justify-center overflow-hidden bg-ink/35 px-3 py-4 backdrop-blur-[2px] sm:px-4 sm:pt-16"
            onMouseDown={() => setSearchOpen(false)}
          >
            <div
              className="flex max-h-[calc(100dvh-2rem)] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-2xl sm:max-h-[min(540px,calc(100dvh-5rem))]"
              onMouseDown={(e) => e.stopPropagation()}
            >
              <div className="flex shrink-0 items-center gap-2.5 border-b border-line px-4 py-3 align-middle">
                <Search size={17} className="text-muted" />
                <input
                  autoFocus
                  value={globalQuery}
                  onChange={(e) => setGlobalQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setSearchOpen(false);
                    } else if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setPaletteIndex((i) => (commandItems.length ? (i + 1) % commandItems.length : 0));
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setPaletteIndex((i) =>
                        commandItems.length ? (i - 1 + commandItems.length) % commandItems.length : 0
                      );
                    } else if (e.key === 'Enter' && commandItems[paletteIndex]) {
                      e.preventDefault();
                      rememberPaletteItem(commandItems[paletteIndex]);
                      commandItems[paletteIndex].run();
                      setGlobalQuery('');
                      setSearchOpen(false);
                    }
                  }}
                  placeholder="Jump to any page, course, student, teacher, or ask SYB Agent…"
                  className="flex-1 border-0 bg-transparent text-sm text-ink outline-0 placeholder:text-muted"
                />
                <button
                  type="button"
                  onClick={() => setSearchOpen(false)}
                  className="rounded-md border border-line px-2 py-0.5 text-[10px] font-semibold text-muted"
                >
                  Esc
                </button>
              </div>
              <div className="min-h-0 flex-1 touch-pan-y divide-y divide-line overflow-y-auto overscroll-contain">
                {commandItems.length === 0 ? (
                  <div className="p-6 text-center text-xs text-muted">No matching results found.</div>
                ) : (
                  commandItems.map((item, idx) => (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setPaletteIndex(idx)}
                      onClick={() => {
                        rememberPaletteItem(item);
                        item.run();
                        setGlobalQuery('');
                        setSearchOpen(false);
                      }}
                      className={`flex w-full items-center gap-3 px-4 py-3 text-left transition ${
                        idx === paletteIndex ? 'bg-mint/50' : 'hover:bg-pale'
                      }`}
                    >
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                          item.group === 'SYB Agent'
                            ? 'bg-brand text-white'
                            : item.group === 'Quick Action'
                              ? 'bg-[#f8f1e5] text-gold'
                              : 'bg-mint text-brand'
                        }`}
                      >
                        {item.group}
                      </span>
                      <b className="min-w-0 flex-1 break-words text-xs font-semibold text-ink">{item.title}</b>
                      <small className="min-w-0 max-w-full break-words text-[11px] text-muted sm:max-w-[170px]">{item.sub}</small>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* Active Page Body */}
        <div className={`mx-auto max-w-[1440px] px-4 pt-5 sm:px-7 sm:pt-7 ${page === 'WhatsApp Inbox' ? 'pb-6 lg:pb-8' : 'pb-32 lg:pb-24'}`}>
          <SyncStatusBanner
            backendAvailable={Boolean(backend)}
            authReady={authState.ready}
            signedIn={Boolean(authState.user)}
            sync={sync}
            cloudError={cloudError}
            onRetry={retryCloudNow}
            onDownloadLocal={() => downloadAcademyBackup(data, 'device-copy')}
          />

          <ErrorBoundary resetKey={page} onGoHome={() => go('Dashboard')}>
            {/* The banner loads in its own boundary so a slow banner chunk can
                never leave the page boundary already suspended (which would
                turn the next page navigation into React error #426). */}
            <Suspense fallback={null}>
              <PageIssueBanner
                page={page}
                issues={pageIssues}
                canEdit={canEdit}
                onRunAction={handleRunIssueAction}
                askPrompt={askPrompt}
              />
            </Suspense>
            <Suspense
              fallback={
                <div aria-busy="true">
                  <span className="sr-only">Loading page…</span>
                  <PageSkeleton cards={3} rows={7} cols={5} />
                </div>
              }
            >
          {page === 'Dashboard' && (
            <OverviewPage
              dateLabel={dateLabel}
              userName={userDisplayName}
              data={data}
              go={go}
              setModal={setModal}
              askPrompt={askPrompt}
              onQuickMark={handleMarkAttendance}
              onMarkAllPresent={handleMarkAllPresent}
              onOpenStudentCalendar={handleOpenStudentCalendar}
              onOpenQuickView={handleOpenQuickView}
              onToggleTaskStatus={handleToggleTaskStatus}
              member={member}
              onDailyWhatsAppSummary={() => copyDailyWhatsAppSummary()}
            />
          )}

          {page === 'Quick Copy' && (
            <QuickCopyHubPage data={data} onNotify={setToast} askPrompt={askPrompt} />
          )}

          {page === 'Tasks' && (
            <TasksPage
              data={data}
              selected={selected}
              setSelected={setSelected}
              setModal={setModal}
              go={go}
              onQuickAddTask={handleQuickAddTask}
              onToggleTaskStatus={handleToggleTaskStatus}
              onToggleChecklist={handleToggleTaskChecklist}
              onAddChecklist={handleAddTaskChecklist}
              onDeleteTask={(row) => handleDeleteRecord('tasks', row)}
              onOpenQuickView={handleOpenQuickView}
              askPrompt={askPrompt}
              onNotify={setToast}
            />
          )}

          {page === 'Events' && (
            <EventsPage
              data={data}
              selected={selected}
              setSelected={setSelected}
              setModal={setModal}
              go={go}
              onSaveEvent={(ev) => saveRecord('events', ev)}
              onDeleteEvent={(row) => handleDeleteRecord('events', row)}
              onOpenQuickView={handleOpenQuickView}
              askPrompt={askPrompt}
              onNotify={setToast}
              onImportTable={openSpreadsheetImport}
              onExportRows={(table, rows, format) => exportRows(table, rows, format)}
            />
          )}

          {page === 'Schedule' && (
            <SchedulePage
              data={data}
              initialTab={scheduleTab}
              go={go}
              setModal={setModal}
              onQuickMark={handleMarkAttendance}
              onCreateSessionFromTemplate={handleCreateSingleSession}
              onApproveSlot={handleApproveSlot}
              onDeleteSlot={(slot) => handleDeleteRecord('slots', slot)}
              onDeleteRecord={handleDeleteRecord}
              onOpenQuickView={handleOpenQuickView}
              exportTable={(t) => exportRows(t, data[t])}
              fileRef={{ current: { click: () => openSpreadsheetImport('slots') } }}
              askPrompt={askPrompt}
              onNotify={setToast}
            />
          )}

          {page === 'Attendance' && (
            <AttendancePage
              data={data}
              initialDate={attendanceDate}
              initialView={attendanceView}
              go={go}
              onMark={handleMarkAttendance}
              onToggleReviewed={handleToggleReviewed}
              onToggleConducted={handleToggleConducted}
              onMarkAllPresent={handleMarkAllPresent}
              onCreateDay={handleCreateDaySessions}
              onOpenStudentCalendar={handleOpenStudentCalendar}
              onOpenQuickView={handleOpenQuickView}
              setModal={setModal}
              askPrompt={askPrompt}
              onNotify={setToast}
            />
          )}

          {page === 'Reschedule' && (
            <ReschedulePage
              data={data}
              go={go}
              askPrompt={askPrompt}
              onOpenQuickView={handleOpenQuickView}
              onScheduleCoverup={handleScheduleCoverup}
              onUpdateCoverup={handleUpdateCoverup}
              onCancelCoverup={handleCancelCoverup}
              onExportTrackRecord={exportRescheduleTrackRecord}
            />
          )}

          {page === 'Teacher Payouts' && hasMemberPermission(member, 'finance', hasCloudAuth) && (
            <TeacherPayoutsPage
              data={data}
              go={go}
              setModal={setModal}
              onExportReport={exportPayoutReport}
              onOpenQuickView={handleOpenQuickView}
              askPrompt={askPrompt}
            />
          )}

          {page === 'Courses' && !isReadOnlyMember(member, hasCloudAuth) && hasMemberPermission(member, 'students', hasCloudAuth) && (
            <CoursesPage
              data={data}
              go={go}
              setModal={setModal}
              askPrompt={askPrompt}
              onSaveCourse={handleSaveCourse}
              onDeleteCourse={handleDeleteCourse}
              onRestoreCourses={handleRestoreCourses}
              onNotify={setToast}
              initialCourse={selectedCourseSlug}
            />
          )}

          {page === 'Payment Details' && !isReadOnlyMember(member, hasCloudAuth) && hasMemberPermission(member, 'finance', hasCloudAuth) && (
            <PaymentDetailsPage data={data} onNotify={setToast} askPrompt={askPrompt} />
          )}

          {page === 'Lead Messages' && !isReadOnlyMember(member, hasCloudAuth) && hasMemberPermission(member, 'admissions', hasCloudAuth) && (
            <LeadMessagesPage data={data} onNotify={setToast} askPrompt={askPrompt} go={go} />
          )}

          {page === 'Student Links' && (
            <StudentLinksPage
              data={data}
              onNotify={setToast}
              askPrompt={askPrompt}
              onUpsertLink={handleUpsertStudentLink}
              onDeleteLink={handleDeleteStudentLink}
            />
          )}

          {page === 'WhatsApp Inbox' && hasMemberPermission(member, 'messaging', hasCloudAuth) && <WhatsAppInboxPage onNotify={setToast} initialTab="inbox" />}
          {page === 'WhatsApp Web' && hasMemberPermission(member, 'messaging', hasCloudAuth) && <WhatsAppInboxPage onNotify={setToast} initialTab="web" />}
          {page === 'WhatsApp Bot' && hasMemberPermission(member, 'messaging', hasCloudAuth) && <WhatsAppBotPage onNotify={setToast} go={go} onCreateDemo={(record) => saveRecord('demos', record)} />}

          {page === 'Zoom Meetings' && hasMemberPermission(member, 'teachers', hasCloudAuth) && (
            <ZoomPage
              data={data}
              member={member}
              canEdit={canEdit}
              isAdmin={isAdmin}
              zoomStatus={zoomStatus}
              onRefreshStatus={refreshZoomStatus}
              onConnect={handleConnectZoom}
              onDisconnect={handleDisconnectZoom}
              onCreateMeeting={handleCreateZoomMeeting}
              onSendLinks={handleSendZoomLinks}
              onSyncMeeting={handleSyncZoomMeeting}
              onDeleteMeeting={handleDeleteZoomMeeting}
              onPatchMeeting={handlePatchZoomMeeting}
              onUpdateMeeting={handleUpdateZoomMeeting}
              onManualAttendance={handleManualZoomAttendance}
              go={go}
              askPrompt={askPrompt}
              onNotify={setToast}
            />
          )}

          {page === 'Issues' && (
            <IssuesPage
              data={data}
              conflicts={scheduleConflicts}
              setModal={setModal}
              onMarkAttendance={handleMarkAttendance}
              onOpenQuickView={handleOpenQuickView}
              askPrompt={askPrompt}
              go={go}
            />
          )}

          {page === 'Follow-ups' && (
            <FollowUpsPage
              data={data}
              go={go}
              onMoveToFollowUp={handleMoveToFollowUp}
              onConfirmPaymentAndEnroll={handleConfirmPaymentAndEnroll}
              onUpdateFollowUp={handleUpdateFollowUp}
              onMarkNotJoining={handleMarkFollowUpNotJoining}
              onAddFollowUp={handleAddFollowUp}
              onOpenQuickView={handleOpenQuickView}
              onNotify={setToast}
              askPrompt={askPrompt}
              onSendWhatsApp={sendWhatsAppToRows}
            />
          )}

          {activeTable && (
            <RecordsPage
              table={activeTable}
              data={effectiveData}
              rows={effectiveData[activeTable] || []}
              query={query}
              setQuery={setQuery}
              filter={filter}
              setFilter={setFilter}
              selected={selected}
              setSelected={setSelected}
              setModal={setModal}
              exportTable={(t) => exportRows(t, data[t])}
              exportRows={exportRows}
              fileRef={fileRef}
              onDelete={handleDeleteRecord}
              onRemoveMember={removeMember}
              onBulkDelete={handleBulkDelete}
              onEnrollFromDemo={handleEnrollFromDemo}
              onConvertLeadToDemo={handleConvertLeadToDemo}
              onQuickSessionMark={handleMarkAttendance}
              onMoveToFollowUp={handleMoveToFollowUp}
              onConfirmPaymentAndEnroll={handleConfirmPaymentAndEnroll}
              onOpenStudentCalendar={handleOpenStudentCalendar}
              onQuickSave={handleQuickSave}
              onBulkUpdate={handleBulkUpdate}
              go={go}
              askPrompt={askPrompt}
              demoDateFilter={demoDateFilter}
              onDemoDateFilterChange={handleDemoDateFilterChange}
              readOnly={isSignedOutDemoView}
              onNotify={setToast}
              onSendWhatsApp={sendWhatsAppToRows}
            />
          )}

          {page === 'Staff Access' && isAdmin && (
            <StaffAccessPage
              users={data.users || []}
              hasCloudAuth={hasCloudAuth}
              isSignedIn={Boolean(authState.user)}
              loadingDirectory={staffDirectoryState.loading}
              directoryError={staffDirectoryState.error}
              onRefreshMembers={refreshStaffDirectory}
              onCreateMember={createStaffMember}
              onUpdateMember={updateStaffMember}
              onRemoveMember={removeMember}
              askPrompt={askPrompt}
            />
          )}

          {page === 'Settings' && isAdmin && (
            <SettingsPage
              data={data}
              store={store}
              authState={authState}
              syncStatus={sync}
              lastSyncAt={lastSyncAt}
              pendingSaves={pendingSaves}
              uiPrefs={uiPrefs}
              setUiPrefs={setUiPrefs}
              onDailyWhatsAppSummary={(num) => copyDailyWhatsAppSummary(num)}
              fileRef={fileRef}
              go={go}
              onReloadSeed={() => {
                if (!isAdmin) {
                  setToast('Only an administrator can reset academy data.');
                  return;
                }
                setData(hydrateAndRepairData(seed));
                setToast('Default academy data restored');
              }}
              onRestoreBackup={(parsed) => {
                if (!guardPerm('manageBackups', 'restore backups')) return;
                if (!parsed || !Array.isArray(parsed.students)) {
                  setToast('Invalid backup file');
                  return;
                }
                setData(hydrateAndRepairData(parsed));
                setToast('Backup restored');
              }}
              onSignOut={() => backend?.auth.signOut()}
              onEnterLogin={enterLogin}
            />
          )}
          </Suspense>
          </ErrorBoundary>
        </div>
      </main>

      {/* Mobile Bottom Quick-Access Bar */}
      <nav
        aria-label="Quick navigation"
        className="fixed inset-x-0 bottom-0 z-20 flex h-14 items-center justify-around border-t border-line bg-white/95 px-1 backdrop-blur-xs lg:hidden"
      >
        {[
          ['Dashboard', 'Home', LayoutDashboard, 0],
          ['Attendance', 'Attendance', ListChecks, pendingCount > 0 ? pendingCount : 0],
          ['Students', 'Students', GraduationCap, 0],
          ['Tasks', 'Tasks', CheckSquare, openTasksCount > 0 ? openTasksCount : 0],
        ]
          .filter(
            ([targetPage]) =>
              targetPage !== 'Students' || hasMemberPermission(member, 'students', hasCloudAuth)
          )
          .map(([targetPage, label, Icon, badge]) => {
          const active = page === targetPage;
          return (
            <button
              key={targetPage}
              type="button"
              onClick={() => go(targetPage)}
              className={`relative flex min-w-[58px] flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1 text-[10px] font-semibold transition ${
                active ? 'text-brand' : 'text-muted hover:text-ink'
              }`}
            >
              <span className="relative">
                <Icon size={17} />
                {targetPage === 'Attendance' && badge > 0 && (
                  <span className="absolute -right-1.5 -top-1 size-2 rounded-full bg-gold ring-2 ring-white" />
                )}
                {targetPage === 'Tasks' && badge > 0 && (
                  <span className="absolute -right-3 -top-1.5 rounded-full bg-brand px-1 text-[9px] font-bold leading-tight text-white">
                    {badge > 99 ? '99+' : badge}
                  </span>
                )}
              </span>
              <span className="max-w-full break-words text-center leading-tight">{label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenu((m) => !m)}
          className={`flex min-w-[58px] flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1 text-[10px] font-semibold transition ${
            mobileMenu ? 'text-brand' : 'text-muted hover:text-ink'
          }`}
          aria-label="Open navigation menu"
        >
          <Menu size={17} />
          <span>Menu</span>
        </button>
      </nav>

      {/* Floating SYB Agent Button */}
      {!chatOpen && !isSignedOutDemoView && (
        <button
          type="button"
          onClick={() => { setChatOpen(true); setChatMinimized(false); }}
          className="fixed bottom-[4.5rem] right-3 z-30 flex h-11 items-center gap-2 rounded-2xl border border-brand/20 bg-white px-4 text-xs font-bold text-brand shadow-lg transition hover:-translate-y-0.5 hover:border-brand/40 hover:bg-mint sm:bottom-[4.5rem] sm:right-4 lg:bottom-5 lg:right-5"
        >
          <span className="relative grid size-6 place-items-center rounded-lg bg-brand text-white">
            <Sparkles size={13} />
            {activeGoal && (
              <span
                className={`absolute -right-1 -top-1 size-2.5 rounded-full ring-2 ring-white animate-pulse ${
                  activeGoal.isOffline || activeGoal.phase === 'retrying' || activeGoal.phase === 'waiting_network'
                    ? 'bg-gold'
                    : 'bg-brand-2'
                }`}
              />
            )}
          </span>
          <span>
            {activeGoal
              ? activeGoal.isOffline || activeGoal.phase === 'waiting_network'
                ? 'Waiting for net…'
                : 'Goal running…'
              : 'SYB Agent'}
          </span>
          {!activeGoal && (
            <kbd className="hidden rounded border border-line bg-pale px-1.5 py-0.5 text-[10px] font-medium text-muted sm:inline">
              ⌘J
            </kbd>
          )}
        </button>
      )}

      {/* AI Chat Workspace — when minimized the panel itself shrinks to its
          header bar (ChatPanel `minimized`); no separate bar is rendered here. */}
      {chatOpen && !isSignedOutDemoView && (
        <ChatPanel
          chat={chat}
          aiBusy={aiBusy}
          activeGoal={activeGoal}
          pendingAction={pendingAction}
          setPendingAction={setPendingAction}
          onConfirmAction={confirmPendingAiAction}
          lastAppliedUndo={lastAppliedUndo}
          onUndoLastAction={undoLastAiAction}
          chatText={chatText}
          setChatText={setChatText}
          sendChat={sendChat}
          onStop={stopChat}
          onNewChat={resetChat}
          onRegenerate={regenerateLast}
          onEditUserMessage={editUserMessage}
          onClose={() => { setChatOpen(false); setChatMinimized(false); }}
          minimized={chatMinimized}
          onToggleMinimize={() => setChatMinimized((x) => !x)}
          data={effectiveDataForAi}
          currentPage={page}
          selectedRecord={selected}
          aiMode={aiMode}
          setAiMode={setAiMode}
          replyStyle={replyStyle}
          setReplyStyle={setReplyStyle}
          conversations={chatConversations}
          activeConversationId={activeChatId}
          onOpenConversation={openConversation}
          onDeleteConversation={deleteConversation}
          queuedMessages={queuedChats}
          onRemoveQueued={removeQueuedChat}
          onEditQueued={editQueuedChat}
          onSendQueuedNow={sendQueuedChatNow}
          member={member}
          isAdmin={canSeeAllHistories}
        canApplyActions={canEdit}
        accessLabel={
          member.isGuest
            ? 'Sign in with an authorized account to apply changes.'
            : `Your ${member.role} access cannot apply this change.`
        }
        />
      )}

      {/* Modals */}
      {/* Every modal component is code-split, so opening one must always have
          its own Suspense boundary. Without it, a click that opens a modal
          suspends during a synchronous update and crashes with React #426. */}
      <Suspense fallback={null}>
      {quickViewRow && quickView && (
        <RecordDetail
          table={quickView.table}
          row={quickViewRow}
          data={data}
          go={go}
          setModal={setModal}
          onDelete={handleDeleteRecord}
          onRemoveMember={removeMember}
          onEnrollFromDemo={handleEnrollFromDemo}
          onConvertLeadToDemo={handleConvertLeadToDemo}
          onQuickSessionMark={handleMarkAttendance}
          onMoveToFollowUp={handleMoveToFollowUp}
          onConfirmPaymentAndEnroll={handleConfirmPaymentAndEnroll}
          onOpenStudentCalendar={handleOpenStudentCalendar}
          askPrompt={askPrompt}
          onClose={() => setQuickView(null)}
        />
      )}
      {calendarStudent && (
        <StudentAttendanceModal
          student={calendarStudent}
          data={data}
          go={go}
          initialDate={calendarModal?.initialDate || ''}
          initialCoverupForDate={calendarModal?.initialCoverupForDate || ''}
          onMark={handleMarkAttendance}
          onToggleConducted={handleToggleConducted}
          onToggleReviewed={handleToggleReviewed}
          onScheduleCoverup={handleScheduleCoverup}
          onEditSession={(sess) => setModal({ type: 'record', table: 'sessions', record: sess })}
          onClose={() => setCalendarModal(null)}
        />
      )}
      {modal?.type === 'quick-add' && canEdit && (
        <QuickAddModal setModal={setModal} onClose={() => setModal(null)} />
      )}
      {modal?.type === 'record' && (
        <RecordFormModal
          modal={modal}
          data={data}
          onSave={saveRecord}
          onQuickMarkAttendance={handleMarkAttendance}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.type === 'import' && (
        <ImportModal
          modal={modal}
          data={data}
          onImportDone={(table, nextRows, count, skipped = 0) => {
            if (!guardEdit()) return;
            setData((prev) => {
              const rows =
                table === 'sessions'
                  ? sanitizeSessionRows(prev.sessions || [], nextRows, prev).rows
                  : nextRows;
              return hydrateAndRepairData({ ...prev, [table]: rows });
            });
            setModal(null);
            setToast(`${count} ${TABLES[table].title.toLowerCase()} imported${skipped ? ` · ${skipped} incomplete row${skipped === 1 ? '' : 's'} skipped` : ''}`);
          }}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.type === 'invite' && isAdmin && (
        <StaffAccountModal
          mode="create"
          onCreateMember={createStaffMember}
          onClose={() => setModal(null)}
        />
      )}
      </Suspense>

      <ToastStack
        toasts={toasts}
        onDismiss={dismissToast}
        onUndo={(t) => {
          t.onUndo?.();
          dismissToast(t.id);
        }}
        onRetry={(t) => {
          t.onRetry?.();
          dismissToast(t.id);
        }}
      />

      {historyOpen && (
        <ModalShell
          eyebrow="RECENT CHANGES"
          title="Recent changes"
          sub="Every undoable change is saved here — press Undo on any entry to restore it. This list covers the current session only."
          onClose={() => setHistoryOpen(false)}
          footer={
            <Button variant="primary" onClick={() => setHistoryOpen(false)}>
              Done
            </Button>
          }
        >
          {undoHistory.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted">No changes in the undo history yet.</p>
          ) : (
            <div className="space-y-2">
              {undoHistory.map((entry) => (
                <div
                  key={entry.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-pale/60 px-3 py-2.5 text-xs"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block break-words font-semibold text-ink">{entry.label}</span>
                    <span className="text-[11px] text-muted">
                      {new Date(entry.at).toLocaleString('en-PK', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })}
                    </span>
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      restoreUndoEntry(entry);
                      setHistoryOpen(false);
                    }}
                  >
                    Undo
                  </Button>
                </div>
              ))}
            </div>
          )}
        </ModalShell>
      )}
      {/* Print-only sheet (fee receipt / payout slip / schedule). Hidden on
          screen; style.css @media print shows only this node. */}
      <div id="syb-print-sheet" aria-hidden="true" />
      </div>
    </PermissionsProvider>
  );
}

function friendlyAuthError(error) {
  if (!error) return '';
  if (/invalid login credentials/i.test(error)) {
    return 'That email or password is not correct. Please check both and try again.';
  }
  if (/email not confirmed/i.test(error)) {
    return 'This account email is not confirmed yet. Please ask your administrator to confirm it.';
  }
  if (/too many requests|rate limit/i.test(error)) {
    return 'Too many sign-in attempts. Please wait a minute, then try again.';
  }
  if (/failed to fetch|network/i.test(error)) {
    return 'Could not reach the sign-in server. Check your internet connection and try again.';
  }
  if (/user not found/i.test(error)) {
    return 'No account was found for this email. Please check the spelling, or ask your administrator.';
  }
  return error;
}

function LoginScreen({
  email,
  setEmail,
  password,
  setPassword,
  busy,
  error,
  onLogin,
  onPreview,
  onForgotPassword,
  recovery,
  newPassword,
  setNewPassword,
  confirmPassword,
  setConfirmPassword,
  recoveryBusy,
  recoveryError,
  onSaveNewPassword,
}) {
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [dismissedError, setDismissedError] = useState(false);
  const [view, setView] = useState('signin'); // signin | forgot | sent
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState('');

  useEffect(() => {
    setDismissedError(false);
  }, [error]);

  const visibleError = dismissedError ? '' : friendlyAuthError(error);
  const showForgot = typeof onForgotPassword === 'function';

  const checkCapsLock = (e) => {
    setCapsLockOn(Boolean(e.getModifierState?.('CapsLock')));
  };

  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    setResetError('');
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setResetError('Please enter your email address first.');
      return;
    }
    setResetBusy(true);
    const result = await onForgotPassword(cleanEmail);
    setResetBusy(false);
    if (result?.error) {
      setResetError(friendlyAuthError(result.error));
    } else {
      setView('sent');
    }
  };

  const inputCls =
    'h-11 w-full rounded-xl border border-line bg-pale pl-10 pr-3 text-sm text-ink outline-none transition placeholder:text-muted focus:border-brand-2 focus:bg-white focus:ring-4 focus:ring-mint';

  return (
    <div className="flex min-h-screen items-center justify-center bg-pale px-4 py-6 sm:px-5 sm:py-10">
      <div className="flex w-full min-w-0 max-w-[880px] flex-col overflow-hidden rounded-3xl shadow-[0_30px_70px_-30px_rgba(23,77,63,0.3)] ring-1 ring-line md:flex-row">
        {/* Brand panel — hidden on small screens, form leads there */}
        <div className="relative hidden w-[42%] shrink-0 flex-col justify-between overflow-hidden bg-brand p-8 text-white md:flex">
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-2xl bg-white shadow-sm">
              <img src="/Hedayat-favicon.png" alt="" className="size-7 object-contain" />
            </span>
            <div className="leading-tight">
              <div className="text-[10px] font-bold tracking-[1.5px] text-white/60">SYB HEDAYAT</div>
              <div className="font-display text-[15px] font-bold">Academy Desk</div>
            </div>
          </div>

          <div>
            <h2 className="font-display text-[28px] font-extrabold leading-[1.15] tracking-tight">
              Your academy,
              <br />
              beautifully organized.
            </h2>
            <p className="mt-3 max-w-[300px] text-[13px] leading-relaxed text-white/70">
              Attendance, schedules, fees and student progress — all in one calm desk.
            </p>
            <ul className="mt-6 space-y-2.5 text-[12px] font-medium text-white/85">
              <li className="flex items-center gap-2">
                <CheckCircle2 size={15} className="shrink-0 text-mint" /> Daily attendance & coverups
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 size={15} className="shrink-0 text-mint" /> Students, demos & follow-ups
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 size={15} className="shrink-0 text-mint" /> Fees & teacher payouts
              </li>
            </ul>
          </div>

          <p className="text-[11px] leading-relaxed text-white/50">
            Staff only · Public sign-up is disabled
          </p>
        </div>

        {/* Form panel */}
        <div className="flex min-w-0 flex-1 flex-col justify-center bg-white p-6 selection:bg-mint selection:text-ink sm:p-8 md:p-10">
          {/* Compact brand row for mobile */}
          <div className="mb-6 flex items-center gap-3 md:hidden">
            <img src="/Hedayat-favicon.png" alt="SYB Hedayat" className="h-10 w-10 object-contain" />
            <div className="leading-tight">
              <div className="text-[10px] font-bold tracking-[1.5px] text-muted">SYB HEDAYAT</div>
              <div className="font-display text-sm font-bold text-ink">Academy Desk</div>
            </div>
          </div>

          {recovery ? (
            <>
              <h1 className="font-display text-[26px] font-extrabold tracking-tight text-ink">
                Set a new password
              </h1>
              <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
                Choose a new password for your staff account. You will stay signed in afterwards.
              </p>
              <form
                className="mt-6 space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  onSaveNewPassword();
                }}
              >
                <label className="block">
                  <span className="text-[11px] font-semibold text-ink">New password</span>
                  <span className="relative mt-1.5 block">
                    <Lock
                      size={16}
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
                    />
                    <input
                      className={`${inputCls} pr-11`}
                      type={showNewPassword ? 'text' : 'password'}
                      name="new-password"
                      autoComplete="new-password"
                      placeholder="Minimum 6 characters"
                      autoFocus
                      value={newPassword}
                      onChange={(e) => {
                        setNewPassword(e.target.value);
                        setRecoveryError('');
                      }}
                      onKeyDown={checkCapsLock}
                      onKeyUp={checkCapsLock}
                      onBlur={() => setCapsLockOn(false)}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((v) => !v)}
                      className="absolute right-1.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-muted outline-none transition hover:bg-mint hover:text-ink focus-visible:ring-2 focus-visible:ring-mint"
                      aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                      aria-pressed={showNewPassword}
                      title={showNewPassword ? 'Hide password' : 'Show password'}
                    >
                      {showNewPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </span>
                  {capsLockOn && (
                    <span className="mt-1.5 flex items-center gap-1 text-[11px] font-semibold text-gold">
                      <AlertTriangle size={12} className="shrink-0" /> Caps Lock is on
                    </span>
                  )}
                </label>
                <label className="block">
                  <span className="text-[11px] font-semibold text-ink">Confirm new password</span>
                  <span className="relative mt-1.5 block">
                    <Lock
                      size={16}
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
                    />
                    <input
                      className={`${inputCls} pr-11`}
                      type={showConfirmPassword ? 'text' : 'password'}
                      name="confirm-password"
                      autoComplete="new-password"
                      placeholder="Type the new password again"
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        setRecoveryError('');
                      }}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((v) => !v)}
                      className="absolute right-1.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-muted outline-none transition hover:bg-mint hover:text-ink focus-visible:ring-2 focus-visible:ring-mint"
                      aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                      aria-pressed={showConfirmPassword}
                      title={showConfirmPassword ? 'Hide password' : 'Show password'}
                    >
                      {showConfirmPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </span>
                </label>
                {recoveryError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-danger/20 bg-danger/10 px-3 py-2.5 text-[12px] font-medium text-danger"
                  >
                    <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                    <span>{recoveryError}</span>
                  </div>
                )}
                <button
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand text-sm font-semibold text-white shadow-sm transition hover:bg-brand-2 disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={recoveryBusy}
                >
                  {recoveryBusy ? (
                    <>
                      <LoaderCircle className="animate-spin" size={16} /> Saving…
                    </>
                  ) : (
                    'Save new password'
                  )}
                </button>
              </form>
            </>
          ) : view === 'sent' ? (
            <div className="flex h-full flex-col items-center justify-center py-8 text-center">
              <span className="grid size-14 place-items-center rounded-full bg-mint text-brand">
                <Mail size={24} />
              </span>
              <h1 className="mt-5 font-display text-[22px] font-extrabold tracking-tight text-ink">
                Check your inbox
              </h1>
              <p className="mt-2 max-w-[320px] text-[13px] leading-relaxed text-muted">
                If an account exists for <b className="text-ink">{email.trim()}</b>, we sent a
                password reset link to it. Open the link to choose a new password.
              </p>
              <button
                type="button"
                onClick={() => setView('signin')}
                className="mt-5 inline-flex items-center gap-1.5 text-[12px] font-semibold text-brand-2 underline-offset-2 hover:underline"
              >
                <ArrowLeft size={13} /> Back to sign in
              </button>
            </div>
          ) : view === 'forgot' ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setView('signin');
                  setResetError('');
                }}
                className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-brand-2 underline-offset-2 hover:underline"
              >
                <ArrowLeft size={13} /> Back to sign in
              </button>
              <h1 className="mt-5 font-display text-[26px] font-extrabold tracking-tight text-ink">
                Forgot password?
              </h1>
              <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
                Enter the email on your staff account and we will send you a link to set a new
                password.
              </p>
              <form className="mt-6 space-y-4" onSubmit={handleForgotSubmit}>
                <label className="block">
                  <span className="text-[11px] font-semibold text-ink">Email address</span>
                  <span className="relative mt-1.5 block">
                    <Mail
                      size={16}
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
                    />
                    <input
                      className={inputCls}
                      type="email"
                      name="email"
                      inputMode="email"
                      autoComplete="username"
                      autoFocus
                      placeholder="you@academy.com"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setResetError('');
                      }}
                      required
                    />
                  </span>
                </label>
                {resetError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-danger/20 bg-danger/10 px-3 py-2.5 text-[12px] font-medium text-danger"
                  >
                    <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                    <span>{resetError}</span>
                  </div>
                )}
                <button
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand text-sm font-semibold text-white shadow-sm transition hover:bg-brand-2 disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={resetBusy}
                >
                  {resetBusy ? (
                    <>
                      <LoaderCircle className="animate-spin" size={16} /> Sending…
                    </>
                  ) : (
                    'Send reset link'
                  )}
                </button>
              </form>
            </>
          ) : (
            <>
              <h1 className="font-display text-[26px] font-extrabold tracking-tight text-ink">
                Welcome back
              </h1>
              <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
                Sign in with an account assigned by your administrator.
              </p>
              <form
                className="mt-6 space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  onLogin();
                }}
              >
                <label className="block">
                  <span className="text-[11px] font-semibold text-ink">Email address</span>
                  <span className="relative mt-1.5 block">
                    <Mail
                      size={16}
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
                    />
                    <input
                      className={inputCls}
                      type="email"
                      name="email"
                      inputMode="email"
                      autoComplete="username"
                      autoFocus
                      placeholder="you@academy.com"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setDismissedError(true);
                      }}
                      required
                    />
                  </span>
                </label>
                <label className="block">
                  <span className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-ink">Password</span>
                    {showForgot && (
                      <button
                        type="button"
                        onClick={() => {
                          setView('forgot');
                          setResetError('');
                        }}
                        className="text-[11px] font-semibold text-brand-2 underline-offset-2 hover:underline"
                      >
                        Forgot password?
                      </button>
                    )}
                  </span>
                  <span className="relative mt-1.5 block">
                    <Lock
                      size={16}
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
                    />
                    <input
                      className={`${inputCls} pr-11`}
                      type={showPassword ? 'text' : 'password'}
                      name="password"
                      autoComplete="current-password"
                      placeholder="Your password"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setDismissedError(true);
                      }}
                      onKeyDown={checkCapsLock}
                      onKeyUp={checkCapsLock}
                      onBlur={() => setCapsLockOn(false)}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-1.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-muted outline-none transition hover:bg-mint hover:text-ink focus-visible:ring-2 focus-visible:ring-mint"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      aria-pressed={showPassword}
                      title={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </span>
                  {capsLockOn && (
                    <span className="mt-1.5 flex items-center gap-1 text-[11px] font-semibold text-gold">
                      <AlertTriangle size={12} className="shrink-0" /> Caps Lock is on
                    </span>
                  )}
                </label>
                {visibleError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-danger/20 bg-danger/10 px-3 py-2.5 text-[12px] font-medium text-danger"
                  >
                    <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                    <span>{visibleError}</span>
                  </div>
                )}
                <button
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand text-sm font-semibold text-white shadow-sm transition hover:bg-brand-2 disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={busy}
                >
                  {busy ? (
                    <>
                      <LoaderCircle className="animate-spin" size={16} /> Signing in…
                    </>
                  ) : (
                    <>
                      <LogIn size={16} /> Sign in
                    </>
                  )}
                </button>
              </form>
              {/* Login-only: no preview/continue-without-signing-in option. */}
              <p className="mt-6 border-t border-line pt-4 text-[11px] leading-relaxed text-muted">
                New accounts are created by your administrator in Staff Access. Public sign-up is
                disabled.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')).render(
  <ErrorBoundary>
    <App />
    <ConfirmDialogHost />
  </ErrorBoundary>
);
