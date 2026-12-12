import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import * as XLSX from 'xlsx';
import { createClient } from '@supabase/supabase-js';
import {
  AlertTriangle,
  Bell,
  Bot,
  MessageCircle,
  BookOpen,
  BookOpenText,
  CalendarDays,
  CalendarRange,
  CheckSquare,
  ChevronRight,
  ClipboardList,
  CreditCard,
  GraduationCap,
  LayoutDashboard,
  Link,
  ListChecks,
  LoaderCircle,
  LogIn,
  LogOut,
  Menu,
  PhoneCall,
  Plus,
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
import { seed } from './seedData.js';
import {
  CONFIG,
  DATA_VERSION,
  TABLES,
  genId,
  normalize,
  prettyDate,
  todayISO,
} from './lib/constants.js';
import {
  addTaskChecklistItem,
  approveReviewSlot,
  bulkUpdateRecords,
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
  scheduleCoverupClass,
  toggleSessionConducted,
  toggleSessionReviewed,
  toggleTaskChecklistItem,
  toggleTaskStatus,
  updateFollowUpDetails,
  upsertCourse,
  upsertRecord,
} from './lib/syncEngine.js';
import { getMergedCourseCatalog } from './lib/courses.js';
import {
  executeAiAction,
  extractZoomAccountsFromText,
  localFallbackAssistant,
  streamAiResponse,
  stripStreamingActionBlock,
} from './lib/aiEngine.js';
import { ChatPanel } from './components/ChatPanel.jsx';
import { OverviewPage } from './components/OverviewPage.jsx';
import { TasksPage } from './components/TasksPage.jsx';
import { EventsPage } from './components/EventsPage.jsx';
import { SchedulePage } from './components/SchedulePage.jsx';
import { AttendancePage } from './components/AttendancePage.jsx';
import { StudentAttendanceModal } from './components/StudentAttendanceModal.jsx';
import { IssuesPage } from './components/IssuesPage.jsx';
import { FollowUpsPage } from './components/FollowUpsPage.jsx';
import { PageIssueBanner } from './components/PageIssueBanner.jsx';
import { PaymentDetailsPage } from './components/PaymentDetailsPage.jsx';
import { CoursesPage } from './components/CoursesPage.jsx';
import { TeacherPayoutsPage } from './components/TeacherPayoutsPage.jsx';
import { RecordsPage } from './components/RecordsPage.jsx';
import { ImportModal, QuickAddModal, RecordFormModal } from './components/Modals.jsx';
import { SettingsPage } from './components/SettingsPage.jsx';
import { StaffAccessPage, StaffAccountModal } from './components/StaffAccessPage.jsx';
import { WhatsAppBotPage } from './components/WhatsAppBotPage.jsx';
import { WhatsAppInboxPage } from './components/WhatsAppInboxPage.jsx';
import { ZoomPage } from './components/ZoomPage.jsx';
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
} from './lib/zoom.js';
import { Toast, useBodyScrollLock } from './components/ui.jsx';
import {
  PermissionsProvider,
  TABLE_PERMISSION_MAP,
  canEditData,
  canEditTable,
  canManageStaff,
  canRemoveMember,
  canViewAllHistories,
  hasMemberPermission,
  resolveMember,
} from './lib/permissions.js';
import {
  appendMessages,
  conversationToChat,
  createConversation,
  upsertConversation,
  visibleConversations,
} from './lib/chatHistory.js';

function readStore() {
  try {
    const x = JSON.parse(localStorage.getItem('syb_academy_v1'));
    if (x?.data && (x.data.version || 1) >= 3) {
      return { data: hydrateAndRepairData(x.data), mode: x.mode || 'local' };
    }
  } catch {
    // Fall back to seed
  }
  return { data: hydrateAndRepairData(seed), mode: 'local' };
}

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidUpdate(prevProps) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  render() {
    if (this.state.error) {
      return (
        <div className="mx-auto my-8 max-w-lg rounded-2xl border border-danger/25 bg-white p-6 text-center shadow-sm">
          <div className="mx-auto mb-3 grid size-11 place-items-center rounded-xl bg-danger/10 text-danger">
            <AlertTriangle size={20} />
          </div>
          <h2 className="font-display text-base font-bold text-ink">
            Could not open this section
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-muted">
            {this.state.error?.message || 'An unexpected issue interrupted this view.'}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {this.props.onGoHome && (
              <button
                type="button"
                onClick={() => {
                  this.setState({ error: null });
                  this.props.onGoHome();
                }}
                className="inline-flex h-9 items-center justify-center rounded-lg bg-brand px-3.5 text-xs font-semibold text-white transition hover:bg-brand-2"
              >
                Back to Dashboard
              </button>
            )}
            <button
              type="button"
              onClick={() => this.setState({ error: null })}
              className="inline-flex h-9 items-center justify-center rounded-lg border border-line bg-white px-3.5 text-xs font-semibold text-ink transition hover:bg-pale"
            >
              Try again
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// A change request (update/edit/delete/...) plus a "done" claim in the reply
// means the assistant may be pretending a write happened. Guard against that.
const CHANGE_REQUEST_RE =
  /\b(update|change|edit|set|correct|fix|add|remove|delete|mark|enroll|rename|replace|save|book|schedule|assign|confirm|send|attendance|zoom|present|absent|excused|coverup|followup|follow-up|lga|laga|lagao|kr|kar|karo|bna|bana|dalo|daal|bhej|badal|badlo|tabdeel)\b/i;
const CHANGE_CLAIM_RE =
  /\b(i(?:'ve| have)? (?:updated|changed|saved|fixed|set|added|removed|deleted|marked|enrolled|renamed|corrected)|(?:has|have) been (?:updated|changed|saved|fixed|added|removed|deleted|marked|enrolled|renamed)|successfully (?:updated|changed|saved|fixed|added|removed|deleted|marked|enrolled|renamed)|(?:update|change|save|fix|add|remove|delete|mark|enroll|rename)\s*(?:kar|kr)\s*diy[ae]|(?:kar|kr)\s+diy[ae]|(?:ho|kar|kr)\s+(?:gay[ae]|gi?ya))\b/i;
const CONFIRM_PROMPT_RE =
  /(?:click|press|tap|use)\s+\*{0,2}confirm\s*(?:&|and)\s*apply\*{0,2}|\bconfirm\s*(?:&|and)\s*apply\b|prepared\s+(?:the\s+|today'?s\s+)?(?:attendance|update|changes?|records?|zoom|demo|enrollment|task|event|coverup)|below\s+to\s+(?:save|apply|confirm)/i;

function App() {
  const [store, setStore] = useState(readStore);
  const [data, setData] = useState(store.data);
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
  const [toastState, setToastState] = useState({ message: '', onUndo: null });
  const [paletteIndex, setPaletteIndex] = useState(0);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const notifRef = useRef(null);

  const notify = (message, undoSnapshot = null) => {
    const text = String(message || '');
    if (!text) {
      setToastState({ message: '', onUndo: null });
      return;
    }
    setToastState({
      message: text,
      onUndo: undoSnapshot
        ? () => {
            setData(undoSnapshot);
            setToastState({ message: 'Undid last change', onUndo: null });
          }
        : null,
    });
  };
  const setToast = (message) => notify(message, null);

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
  const [chat, setChat] = useState([]);
  const [activeChatId, setActiveChatId] = useState('');
  const [chatText, setChatText] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [pendingAction, setPendingAction] = useState(null);
  const [lastAppliedUndo, setLastAppliedUndo] = useState(null);
  const [aiMode, setAiMode] = useState('quick');
  const [replyStyle, setReplyStyle] = useState('detailed');
  const aiAbortRef = useRef(null);
  const aiRateRef = useRef([]);
  const chatRef = useRef(chat);

  // Cloud / Auth State
  const fileRef = useRef(null);
  const [sync, setSync] = useState('Offline mode');
  const [backend, setBackend] = useState(null);
  const [authState, setAuthState] = useState({ ready: false, user: null, error: '', member: null });
  const [cloudLoaded, setCloudLoaded] = useState(false);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [zoomStatus, setZoomStatus] = useState({ configured: false, loading: true, account: null });
  const [staffDirectoryState, setStaffDirectoryState] = useState({ loading: false, error: '' });
  const lastSavedAtRef = useRef(0);
  const skipNextUploadRef = useRef(false);

  // Persist locally on every data update
  useEffect(() => {
    try {
      localStorage.setItem('syb_academy_v1', JSON.stringify({ data, mode: store.mode }));
    } catch {
      // Ignore storage quota errors
    }
  }, [data, store.mode]);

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

    const loadCloud = async (user) => {
      if (!user) {
        setStore((s) => ({ ...s, mode: 'local' }));
        setSync('Offline mode');
        setCloudLoaded(true);
        return;
      }

      setCloudLoaded(false);
      const { data: record, error } = await client
        .from('academy_state')
        .select('payload')
        .eq('id', 'main')
        .maybeSingle();

      const payload = !error ? record?.payload : null;
      if (payload && (payload.version || 1) >= 3) {
        const needsMigration = (payload.version || 1) < DATA_VERSION;
        const hydrated = hydrateAndRepairData(payload);
        skipNextUploadRef.current = true;
        if (needsMigration) lastSavedAtRef.current = Date.now();
        setData(hydrated);
        localStorage.setItem('syb_academy_v1', JSON.stringify({ data: hydrated, mode: 'cloud' }));
        if (needsMigration) {
          const { error: migrateError } = await client
            .from('academy_state')
            .upsert({ id: 'main', payload: hydrated, updated_at: new Date().toISOString() });
          setSync(migrateError ? 'Could not save' : 'All changes saved');
          setToast(
            migrateError
              ? `Loaded academy data, but saving updates failed: ${migrateError.message}`
              : 'Academy data loaded and updated'
          );
        } else {
          setSync('All changes saved');
          setToast('Academy data loaded');
        }
      } else {
        let initial = hydrateAndRepairData(seed);
        try {
          const saved = JSON.parse(localStorage.getItem('syb_academy_v1'))?.data;
          if (saved && (saved.version || 1) >= DATA_VERSION) {
            initial = hydrateAndRepairData(saved);
          }
        } catch {
          // Keep seed
        }
        skipNextUploadRef.current = true;
        setData(initial);
        const { error: uploadError } = await client
          .from('academy_state')
          .upsert({ id: 'main', payload: initial, updated_at: new Date().toISOString() });
        if (uploadError) {
          setSync('Could not save');
          setToast(`Signed in, but could not save data: ${uploadError.message}`);
        } else {
          setSync('All changes saved');
          setToast('Academy data saved online');
        }
      }
      setStore((s) => ({ ...s, mode: 'cloud' }));
      setCloudLoaded(true);
    };

    client.auth.getSession().then(({ data: sessionData }) => {
      const user = sessionData.session?.user || null;
      setAuthState({ ready: true, user, error: '', member: null });
      loadCloud(user);
      loadMemberRole(user);
    });

    const { data: sub } = client.auth.onAuthStateChange((event, session) => {
      const user = session?.user || null;
      setAuthState((s) => ({ ...s, ready: true, user, member: user ? s.member : null }));
      if (event === 'SIGNED_IN' || !user) loadCloud(user);
      if (event === 'SIGNED_IN' || event === 'USER_UPDATED') loadMemberRole(user);
    });

    return () => sub.subscription.unsubscribe();
  }, []);

  // Debounced Cloud Save
  useEffect(() => {
    if (!backend || !authState.user || !cloudLoaded) return undefined;
    if (skipNextUploadRef.current) {
      skipNextUploadRef.current = false;
      return undefined;
    }

    setSync('Saving…');
    const timer = setTimeout(async () => {
      lastSavedAtRef.current = Date.now();
      const { error } = await backend
        .from('academy_state')
        .upsert({ id: 'main', payload: data, updated_at: new Date().toISOString() });
      if (error) {
        setSync('Could not save');
        setToast(error.message);
      } else {
        setSync('All changes saved');
      }
    }, 650);

    return () => clearTimeout(timer);
  }, [data, backend, authState.user, cloudLoaded]);

  // Supabase Realtime Multi-User Listener
  useEffect(() => {
    if (!backend || !authState.user || !cloudLoaded) return undefined;
    const channel = backend
      .channel('academy_state_live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'academy_state', filter: 'id=eq.main' },
        (payload) => {
          if (Date.now() - lastSavedAtRef.current < 2000) return;
          const remote = payload?.new?.payload;
          if (remote && (remote.version || 1) >= 3) {
            skipNextUploadRef.current = true;
            setData(hydrateAndRepairData(remote));
            setSync('All changes saved');
          }
        }
      )
      .subscribe();

    return () => {
      backend.removeChannel(channel);
    };
  }, [backend, authState.user, cloudLoaded]);

  // Toast auto-dismiss
  useEffect(() => {
    if (!toastState.message) return undefined;
    const ms = toastState.onUndo ? 6000 : 3000;
    const t = setTimeout(() => setToastState({ message: '', onUndo: null }), ms);
    return () => clearTimeout(t);
  }, [toastState.message, toastState.onUndo]);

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

  // Global keyboard shortcuts (Cmd/Ctrl+K command palette, Cmd/Ctrl+J AI, Alt+N Quick Add)
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((x) => !x);
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        setChatOpen((x) => !x);
      }
      if (e.altKey && !e.metaKey && !e.ctrlKey && e.key.toLowerCase() === 'n') {
        const tag = document.activeElement?.tagName;
        if (!['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) && canEdit) {
          e.preventDefault();
          setModal({ type: 'quick-add' });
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
          ['Tasks', CheckSquare],
          ['Events', CalendarRange],
          ['Schedule', CalendarDays],
          ['Attendance', ListChecks],
          ['Issues', AlertTriangle],
        ],
      ],
      [
        'Admissions & Students',
        [
          ['Enrollment Intake', ClipboardList],
          ['Leads', Users],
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
  const unassignedDemosCount = useMemo(
    () => (data.demos || []).filter((x) => x.status === 'Scheduled' && !x.teacher).length,
    [data.demos]
  );
  const incompleteStudentsCount = useMemo(
    () => (data.students || []).filter((x) => x.status === 'Enrolled' && (!x.teacher || !x.time)).length,
    [data.students]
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
    followUpPipeline.counts.overdue;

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
    setPage(p);
    if (options.scheduleTab) setScheduleTab(options.scheduleTab);
    if (options.date) setAttendanceDate(options.date);
    if (options.attendanceView) setAttendanceView(options.attendanceView);
    setSelectedCourseSlug(p === 'Courses' ? options.course || '' : '');
    setSelected(options.selected || null);
    setFilter('All');
    setQuery('');
    setMobileMenu(false);
    setNotifOpen(false);
    const slug = p.toLowerCase().replaceAll(' ', '-');
    if (location.hash !== `#${slug}`) history.replaceState(null, '', `#${slug}`);
  }

  // Hash routing (including legacy schedule hashes)
  useEffect(() => {
    const known = [
      'Dashboard',
      'Tasks',
      'Events',
      'Schedule',
      'Attendance',
      'Issues',
      'Enrollment Intake',
      'Leads',
      'Demos',
      'Follow-ups',
      'Students',
      'Courses',
      'Payment Details',
      'Teachers',
      'Teacher Payouts',
      'Zoom Accounts',
      'Zoom Meetings',
      'Staff Access',
      'WhatsApp Inbox',
      'WhatsApp Bot',
      'Settings',
    ];
    const applyHash = () => {
      const raw = location.hash.slice(1).toLowerCase();
      if (!raw) return;
      if (raw === 'daily-schedule') return go('Schedule', { scheduleTab: 'Daily' });
      if (raw === 'weekly-schedule') return go('Schedule', { scheduleTab: 'Weekly' });
      if (raw === 'class-schedule') return go('Schedule', { scheduleTab: 'Slots' });
      const titleCase = raw
        .split('-')
        .map((x) => (x[0] ? x[0].toUpperCase() + x.slice(1) : ''))
        .join(' ');
      const map = {
        Overview: 'Dashboard',
        'Student Intake': 'Enrollment Intake',
        'Zoom Accounts': 'Zoom Accounts',
        'User Management': 'Staff Access',
      };
      const target = map[titleCase] || titleCase;
      if (known.includes(target)) go(target);
    };
    window.addEventListener('hashchange', applyHash);
    applyHash();
    return () => window.removeEventListener('hashchange', applyHash);
  }, []);

  // --- Data Handlers ---
  function saveRecord(table, record) {
    if (table === 'users') {
      if (!isAdmin) {
        setToast('Only an administrator can manage staff access.');
        return false;
      }
    } else if (!guardPerm(TABLE_PERMISSION_MAP[table], `edit ${TABLES[table]?.title?.toLowerCase() || 'records'}`)) {
      return false;
    }
    const prevSnapshot = data;
    const res = upsertRecord(data, table, record);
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
    const res = upsertRecord(data, table, record);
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

  function handleDeleteRecord(table, row) {
    if (!guardPerm('deleteRecords', 'delete records')) return;
    const prevSnapshot = data;
    setData((prev) => deleteRecordSynced(prev, table, row));
    setSelected(null);
    notify('Deleted successfully', prevSnapshot);
  }

  function handleBulkDelete(table, ids) {
    if (!guardPerm('deleteRecords', 'delete records')) return;
    const prevSnapshot = data;
    let working = data;
    for (const idVal of ids) {
      const row = (working[table] || []).find((r) => r.id === idVal);
      if (row) working = deleteRecordSynced(working, table, row);
    }
    setData(working);
    setSelected(null);
    notify(`Deleted ${ids.length} item${ids.length === 1 ? '' : 's'}`, prevSnapshot);
  }

  function handleMarkAttendance(row, field, value) {
    if (!guardPerm('attendance', 'mark attendance')) return;
    const res = markSessionAttendance(data, row, field, value);
    setData(res.data);
    setToast(`${row.name || 'Student'} · ${field === 'studentMark' ? 'student' : 'teacher'} marked ${value}`);
  }

  function handleToggleReviewed(row) {
    if (!guardPerm('attendance', 'confirm attendance')) return;
    const res = toggleSessionReviewed(data, row);
    setData(res.data);
    setToast(`${row.name || 'Student'} · ${res.session?.reviewed ? 'attendance confirmed ✓' : 'confirmation cleared'}`);
  }

  function handleToggleConducted(row) {
    if (!guardPerm('attendance', 'update conducted status')) return;
    const res = toggleSessionConducted(data, row);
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
    const prevSnapshot = data;
    const res = markAllPresentForDate(data, date, teacherName);
    setData(res.data);
    notify(`${res.updatedCount} session${res.updatedCount === 1 ? '' : 's'} marked present`, prevSnapshot);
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
    const res = markSessionAttendance(data, { ...templateRow, date }, 'notes', '');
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

  async function handleCreateZoomMeeting(payload = {}) {
    if (!guardEdit()) return { ok: false, error: 'Sign-in required.' };
    const date = payload.date || todayISO();
    const time = payload.time || '00:00';
    const teacherRow = (data.teachers || []).find(
      (t) => normalize(t.name) === normalize(payload.teacher)
    );
    const studentRow =
      findStudentFor(data.students || [], payload.studentId || payload.studentName) ||
      (data.demos || []).find((d) => d.id === payload.demoId);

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
        data,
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
    const targets = meetingShareTargets(data, meeting).filter((t) => recipients.includes(t.role));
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
    } catch (err) {
      setData(clearLinks);
      setToast(`Removed locally. Zoom said: ${err?.message || 'could not delete'}`);
    }
  }

  function handlePatchZoomMeeting(meetingId, patch) {
    if (!guardEdit()) return;
    setData((prev) => patchZoomMeeting(prev, meetingId, patch));
  }

  function handleManualZoomAttendance(meeting) {
    if (!meeting) return;
    go('Attendance', { date: meeting.date });
    setToast(
      `Mark ${meeting.studentName || 'the student'}'s attendance manually for ${prettyDate(meeting.date)}.`
    );
  }

  // --- Spreadsheet Import / Export ---
  function handleImportFile(file) {
    if (!file || !guardPerm('manageBackups', 'import spreadsheets')) return;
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
        setModal({ type: 'import', parsed, file: file.name, table: activeTable || 'students' });
      } catch {
        setToast('Could not read that spreadsheet file');
      }
    };
    reader.readAsArrayBuffer(file);
    if (fileRef.current) fileRef.current.value = '';
  }

  function exportRows(table, rowsToExport) {
    const ws = XLSX.utils.json_to_sheet(rowsToExport);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, TABLES[table].title.slice(0, 31));
    XLSX.writeFile(wb, `SYB-${table}-${todayISO()}.xlsx`);
  }

  function exportPayoutReport(rowsToExport, periodLabel) {
    const sheetRows = rowsToExport.map((r) => ({
      Teacher: r.name,
      Status: r.status,
      'Conducted Classes (Payable)': r.payableClasses,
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
    }));
    const ws = XLSX.utils.json_to_sheet(sheetRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Teacher Payouts');
    XLSX.writeFile(wb, `SYB-teacher-payouts-${periodLabel}.xlsx`);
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
          zoomConfigured: Boolean(zoomStatus.configured),
          zoomAccount: zoomStatus.account?.email || '',
        },
        mode: aiMode,
        signal: ctl.signal,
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
      if (canEdit && isZoomPaste) {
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
              zoomConfigured: Boolean(zoomStatus.configured),
              zoomAccount: zoomStatus.account?.email || '',
            },
            mode: aiMode,
            skipModels: res.model ? [res.model] : [],
            signal: ctl.signal,
          });
          const repaired = stripStreamingActionBlock(repairRes.content, { isFinal: true });
          if (repaired.action) {
            rawAction = repaired.action;
            blockError = null;
          }
        } catch (repairErr) {
          if (repairErr?.name === 'AbortError') throw repairErr;
        }
      }

      const finishedAt = Date.now();
      const acceptedAction = canEdit ? rawAction : null;

      if (acceptedAction) {
        setPendingAction(acceptedAction);
      }

      const accessNote = canEdit
        ? ''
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
      if (!canEdit && (rawAction || CHANGE_REQUEST_RE.test(lastUserText))) {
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
        const pastedZoom = canEdit ? extractZoomAccountsFromText(lastUserText) : [];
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
    }
  }

  function sendChat(overrideText) {
    const text = String(overrideText ?? chatText).trim();
    if (!text || aiBusy) return;
    if (!takeAiRateLimitSlot()) return;
    const userMessage = {
      id: `MSG-${genId('M')}`,
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    };
    const nextHistory = [...chatRef.current, userMessage];
    if (overrideText === undefined) setChatText('');

    let conversation = (data.agentChats || []).find((c) => c.id === activeChatId);
    if (conversation) {
      conversation = appendMessages(conversation, [userMessage]);
    } else {
      conversation = createConversation(member, nextHistory);
      setActiveChatId(conversation.id);
    }
    saveConversation(conversation);

    runChatTurn(nextHistory, conversation.id);
  }

  function askPrompt(prompt) {
    setChatOpen(true);
    sendChat(prompt);
  }

  function stopChat() {
    aiAbortRef.current?.abort();
  }

  function resetChat() {
    // Starting a new conversation should also stop a long-running reply.
    if (aiBusy) aiAbortRef.current?.abort();
    // Drop the remembered conversation first, otherwise the restore effect
    // below immediately reopens it and the New chat button appears dead.
    try {
      localStorage.removeItem(`syb_active_chat_${member.id}`);
    } catch {
      // localStorage may be unavailable
    }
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
    runChatTurn(chat.slice(0, realIdx + 1), activeChatId);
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
      if (fx?.type === 'send_whatsapp') {
        const p = fx.payload || {};
        try {
          await sendWhatsAppMessage(p.number, p.message);
          results.push({ ok: true, text: `WhatsApp message sent to ${p.name || p.number}.` });
        } catch (e) {
          results.push({ ok: false, text: `Could not send WhatsApp message to ${p.name || p.number}: ${e?.message || 'unknown error'}` });
        }
      }
      if (fx?.type === 'create_zoom_meeting') {
        const res = await handleCreateZoomMeeting(fx.payload || {});
        if (res.ok && res.meeting) createdMeetings.push(res.meeting);
        results.push(
          res.ok
            ? {
                ok: true,
                text: `Zoom meeting created${res.meeting?.joinUrl ? ` (${res.meeting.joinUrl})` : ''}.`,
              }
            : { ok: false, text: `Zoom meeting was not created: ${res.error || 'unknown error'}` }
        );
      }
      if (fx?.type === 'send_zoom_links') {
        const meeting =
          createdMeetings.find((m) => m.id === fx.payload?.meetingId) ||
          findZoomMeeting(data, fx.payload?.meetingId);
        const res = await handleSendZoomLinks(meeting, fx.payload?.recipients || ['student', 'teacher']);
        results.push({
          ok: Boolean(res.ok),
          text: res.ok
            ? 'Zoom join links sent on WhatsApp.'
            : `Zoom links could not all be sent (${(res.failed || []).join('; ') || 'no WhatsApp number'}).`,
        });
      }
    }
    return results;
  }

  async function confirmPendingAiAction() {
    if (!pendingAction) return;
    if (!guardEdit()) return;
    const snapshotBefore = data;
    const result = executeAiAction(pendingAction, data);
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

    const allPages = nav.flatMap(([, list]) => list.map(([label]) => label));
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

    if (q) {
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
            items.push({
              id: `rec-${t}-${r.id}`,
              group: TABLES[t].title,
              title: r.name || r.title || r.studentName || r.person || r.id,
              sub: `${r.id} · ${r.course || r.category || r.weekday || r.status || ''}`,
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

    return items.slice(0, q ? 18 : 12);
  }, [globalQuery, data, canEdit, today, nav, mergedCourses.courses]);

  useEffect(() => {
    setPaletteIndex(0);
  }, [globalQuery, searchOpen]);

  // Auth loading / login screens
  if (!authState.ready) {
    return (
      <div className="flex min-h-screen items-center justify-center gap-2.5 bg-pale text-xs text-muted">
        <LoaderCircle className="animate-spin text-brand" size={18} /> Connecting to your workspace…
      </div>
    );
  }

  if (backend && !authState.user && !previewMode) {
    return (
      <LoginScreen
        email={loginEmail}
        setEmail={setLoginEmail}
        password={loginPassword}
        setPassword={setLoginPassword}
        busy={loginBusy}
        error={authState.error}
        onPreview={() => setPreviewMode(true)}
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

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-30 flex h-[100dvh] w-60 flex-col overscroll-none border-r border-line bg-white px-3.5 pb-3 pt-4 transition-transform duration-200 lg:translate-x-0 ${
          mobileMenu ? 'translate-x-0 shadow-2xl' : '-translate-x-full'
        }`}
      >
        <div className="mb-5 flex items-center gap-3 px-2">
          <img src="/Hedayat-favicon.png" alt="SYB Hedayat" className="size-9 shrink-0 rounded-xl object-contain" />
          <div className="min-w-0">
            <strong className="block truncate font-display text-sm font-bold text-ink">
              SYB Hedayat
            </strong>
            <span className="block text-[9px] font-bold tracking-[1.6px] text-muted">
              ACADEMY DESK
            </span>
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

        <nav className="min-h-0 flex-1 touch-pan-y space-y-5 overflow-y-auto overscroll-contain [scrollbar-width:none]">
          {nav.map(([section, items]) => (
            <div key={section}>
              <div className="mb-1.5 px-2.5 text-[10px] font-bold uppercase tracking-widest text-muted">
                {section}
              </div>
              <div className="space-y-0.5">
                {items.map(([label, Icon]) => {
                  const active = page === label;
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => go(label)}
                      className={`flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-xs font-medium transition ${
                        active
                          ? 'bg-mint font-bold text-brand'
                          : 'text-ink/75 hover:bg-pale hover:text-ink'
                      }`}
                    >
                      <Icon size={16} className={active ? 'text-brand' : 'text-muted'} />
                      <span className="flex-1 truncate">{label}</span>
                      {label === 'Enrollment Intake' && (data.intake || []).length > 0 && (
                        <span className="rounded-full bg-pale px-2 py-0.5 text-[10px] font-bold text-muted">
                          {(data.intake || []).length}
                        </span>
                      )}
                      {label === 'Attendance' && pendingCount > 0 && (
                        <span className="rounded-full bg-[#f8f1e5] px-2 py-0.5 text-[10px] font-bold text-gold">
                          {pendingCount}
                        </span>
                      )}
                      {label === 'Tasks' && openTasksCount > 0 && (
                        <span className="rounded-full bg-mint px-2 py-0.5 text-[10px] font-bold text-brand">
                          {openTasksCount}
                        </span>
                      )}
                      {label === 'Events' && todayEventsCount > 0 && (
                        <span className="rounded-full bg-[#edf2f2] px-2 py-0.5 text-[10px] font-bold text-brand-2">
                          {todayEventsCount}
                        </span>
                      )}
                      {label === 'Issues' && scheduleConflicts.length > 0 && (
                        <span className="rounded-full bg-danger/10 px-2 py-0.5 text-[10px] font-bold text-danger">
                          {scheduleConflicts.length}
                        </span>
                      )}
                      {label === 'Follow-ups' && followUpPipeline.counts.total > 0 && (
                        <span className="rounded-full bg-[#f8f1e5] px-2 py-0.5 text-[10px] font-bold text-gold">
                          {followUpPipeline.counts.total}
                        </span>
                      )}
                      {label === 'Courses' && (
                        <span className="rounded-full bg-pale px-2 py-0.5 text-[10px] font-bold text-muted">
                          {mergedCourses.totalCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="mt-3 shrink-0 space-y-2.5 pt-2">
          <div className="flex items-center gap-2.5 rounded-xl border border-line bg-pale p-2.5">
            <div
              className={`size-2 shrink-0 rounded-full ${
                sync === 'All changes saved'
                  ? 'bg-[#3b8063] ring-4 ring-mint'
                  : sync === 'Could not save'
                    ? 'bg-danger ring-4 ring-danger/15'
                    : 'bg-gold ring-4 ring-[#f8f1e5]'
              }`}
            />
            <div className="min-w-0">
              <b className="block truncate text-[11px] font-semibold text-ink">{sync}</b>
              <span className="block truncate text-[10px] text-muted">
                {sync === 'All changes saved' ? 'Connected online' : 'Saved on this device'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 border-t border-line px-1 pt-2.5">
            <div className="grid size-8 shrink-0 place-items-center rounded-full bg-mint text-xs font-bold text-brand">
              {userDisplayName[0]?.toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <b className="block truncate text-xs font-semibold text-ink">{userDisplayName}</b>
              <span className="block truncate text-[10px] text-muted">
                {authState.user?.email || 'Administrator'}
              </span>
            </div>
            {authState.user ? (
              <button
                type="button"
                title="Sign out"
                onClick={() => backend?.auth.signOut()}
                className="grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-pale hover:text-danger"
              >
                <LogOut size={15} />
              </button>
            ) : backend ? (
              <button
                type="button"
                title="Sign in"
                onClick={() => setPreviewMode(false)}
                className="grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-pale hover:text-brand"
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

      {/* Main Content */}
      <main className="min-h-screen lg:ml-60">
        {/* Top Bar */}
        <header className="sticky top-0 z-10 flex h-14 items-center justify-between border-b border-line bg-white/95 px-4 backdrop-blur-xs sm:h-16 sm:px-7">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenu(true)}
              className="grid size-8 place-items-center rounded-lg text-ink hover:bg-pale lg:hidden"
              aria-label="Open menu"
            >
              <Menu size={19} />
            </button>
            <div className="flex items-center gap-1.5 text-xs text-muted">
              <span className="hidden sm:inline">SYB Hedayat</span>
              <ChevronRight size={14} className="hidden text-muted sm:inline" />
              <b className="truncate font-semibold text-ink">{page}</b>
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
                onClick={() => setModal({ type: 'quick-add' })}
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
              onClick={() => {
                const url = `${location.origin}${location.pathname}#${page.toLowerCase().replaceAll(' ', '-')}`;
                navigator.clipboard?.writeText(url);
                setToast('Direct page link copied');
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
              <div className="flex shrink-0 items-center gap-2.5 border-b border-line px-4 py-3">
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
                      <b className="flex-1 truncate text-xs font-semibold text-ink">{item.title}</b>
                      <small className="max-w-[170px] truncate text-[11px] text-muted">{item.sub}</small>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* Active Page Body */}
        <div className="mx-auto max-w-[1440px] px-4 pb-32 pt-5 sm:px-7 sm:pt-7 lg:pb-24">
          {previewMode && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gold/30 bg-[#fbf7ec] px-4 py-2.5 text-xs text-[#755d34]">
              <span>
                Preview mode: you can view and copy information. Sign in to add, edit, or delete.
              </span>
              <button
                type="button"
                onClick={() => setPreviewMode(false)}
                className="rounded-lg border border-gold/30 bg-white px-3 py-1 text-[11px] font-semibold text-[#755d34]"
              >
                Sign in to sync
              </button>
            </div>
          )}

          <ErrorBoundary resetKey={page} onGoHome={() => go('Dashboard')}>
          <PageIssueBanner
            page={page}
            issues={pageIssues}
            canEdit={canEdit}
            onRunAction={handleRunIssueAction}
            askPrompt={askPrompt}
          />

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
              onToggleTaskStatus={handleToggleTaskStatus}
            />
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
              askPrompt={askPrompt}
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
              askPrompt={askPrompt}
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
              exportTable={(t) => exportRows(t, data[t])}
              fileRef={fileRef}
              askPrompt={askPrompt}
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
              setModal={setModal}
              askPrompt={askPrompt}
            />
          )}

          {page === 'Teacher Payouts' && (
            <TeacherPayoutsPage
              data={data}
              go={go}
              setModal={setModal}
              onExportReport={exportPayoutReport}
              askPrompt={askPrompt}
            />
          )}

          {page === 'Courses' && (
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

          {page === 'Payment Details' && (
            <PaymentDetailsPage data={data} onNotify={setToast} askPrompt={askPrompt} />
          )}

          {page === 'WhatsApp Inbox' && <WhatsAppInboxPage onNotify={setToast} initialTab="inbox" />}
          {page === 'WhatsApp Web' && <WhatsAppInboxPage onNotify={setToast} initialTab="web" />}
          {page === 'WhatsApp Bot' && <WhatsAppBotPage onNotify={setToast} />}

          {page === 'Zoom Meetings' && (
            <ZoomPage
              data={data}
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
              onNotify={setToast}
              askPrompt={askPrompt}
            />
          )}

          {activeTable && (
            <RecordsPage
              table={activeTable}
              data={data}
              rows={data[activeTable] || []}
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
            />
          )}

          {page === 'Staff Access' && (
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

          {page === 'Settings' && (
            <SettingsPage
              data={data}
              store={store}
              authState={authState}
              syncStatus={sync}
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
              onEnterLogin={() => setPreviewMode(false)}
            />
          )}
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
        ].map(([targetPage, label, Icon, badge]) => {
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
              <span className="truncate">{label}</span>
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
      {!chatOpen && (
        <button
          type="button"
          onClick={() => setChatOpen(true)}
          className="fixed bottom-[4.5rem] right-3 z-30 flex h-11 items-center gap-2 rounded-2xl border border-brand/20 bg-white px-4 text-xs font-bold text-brand shadow-lg transition hover:-translate-y-0.5 hover:border-brand/40 hover:bg-mint sm:bottom-[4.5rem] sm:right-4 lg:bottom-5 lg:right-5"
        >
          <span className="grid size-6 place-items-center rounded-lg bg-brand text-white">
            <Sparkles size={13} />
          </span>
          <span>SYB Agent</span>
          <kbd className="hidden rounded border border-line bg-pale px-1.5 py-0.5 text-[10px] font-medium text-muted sm:inline">
            ⌘J
          </kbd>
        </button>
      )}

      {/* AI Chat Workspace */}
      {chatOpen && (
        <ChatPanel
          chat={chat}
          aiBusy={aiBusy}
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
          onClose={() => setChatOpen(false)}
          data={data}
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
          member={member}
          isAdmin={canSeeAllHistories}
          canApplyActions={canEdit}
        />
      )}

      {/* Modals */}
      {calendarStudent && (
        <StudentAttendanceModal
          student={calendarStudent}
          data={data}
          go={go}
          initialDate={calendarModal?.initialDate || ''}
          initialCoverupForDate={calendarModal?.initialCoverupForDate || ''}
          onMark={handleMarkAttendance}
          onToggleConducted={handleToggleConducted}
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
          onImportDone={(table, nextRows, count) => {
            if (!guardEdit()) return;
            setData((prev) => hydrateAndRepairData({ ...prev, [table]: nextRows }));
            setModal(null);
            setToast(`${count} ${TABLES[table].title.toLowerCase()} imported`);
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

      <Toast
        message={toastState.message}
        onUndo={toastState.onUndo}
        onDismiss={() => setToastState({ message: '', onUndo: null })}
      />
      </div>
    </PermissionsProvider>
  );
}

function LoginScreen({ email, setEmail, password, setPassword, busy, error, onLogin, onPreview }) {
  return (
    <div className="grid min-h-screen place-items-center bg-pale px-5 py-10">
      <div className="w-full max-w-[400px] rounded-2xl border border-line bg-white p-8 shadow-[0_30px_70px_-30px_rgba(23,77,63,0.3)]">
        <div className="flex items-center gap-3">
          <img src="/Hedayat-favicon.png" alt="SYB Hedayat" className="h-11 w-11 object-contain" />
          <div className="leading-tight">
            <div className="text-[10px] font-bold tracking-[1.5px] text-muted">SYB HEDAYAT</div>
            <div className="text-[13px] font-semibold text-ink">Academy Desk</div>
          </div>
        </div>
        <h1 className="mt-7 font-display text-[26px] font-extrabold tracking-tight text-ink">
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
            <input
              className="mt-1.5 h-11 w-full rounded-lg border border-line bg-pale px-3 text-[13px] text-ink outline-none transition focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          <label className="block">
            <span className="text-[11px] font-semibold text-ink">Password</span>
            <input
              className="mt-1.5 h-11 w-full rounded-lg border border-line bg-pale px-3 text-[13px] text-ink outline-none transition focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
          {error && (
            <div className="rounded-lg border border-danger/20 bg-danger/10 px-3 py-2 text-[11px] font-medium text-danger">
              {error}
            </div>
          )}
          <button
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-brand text-[13px] font-semibold text-white shadow-sm transition hover:bg-brand-2 disabled:cursor-not-allowed disabled:opacity-60"
            disabled={busy}
          >
            {busy ? <LoaderCircle className="animate-spin" size={16} /> : null} Sign in
          </button>
        </form>
        {onPreview && (
          <button
            className="mt-4 w-full text-center text-[11px] font-semibold text-brand-2 underline-offset-2 hover:underline"
            onClick={onPreview}
          >
            Continue without signing in (preview only)
          </button>
        )}
        <p className="mt-6 border-t border-line pt-4 text-center text-[10px] leading-relaxed text-muted">
          New accounts are created by your administrator. Public sign-up is disabled.
        </p>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);





