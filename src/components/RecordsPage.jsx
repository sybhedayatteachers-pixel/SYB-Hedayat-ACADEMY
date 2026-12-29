import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { buildAllTeachersWhatsAppText, buildQuickCopyText } from '../lib/quickCopyHub.js';
import { copyTextToClipboard as copyTextToClipboardShared } from '../lib/shareMessages.js';
import { buildAttendanceDetailsMessage, buildRecordDetailsMessage } from '../lib/shareMessages.js';
import {
  ArrowDownToLine,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  FileUp,
  FlaskConical,
  GraduationCap,
  GraduationCap as StudentIcon,
  Link2,
  MessageCircle,
  MoreHorizontal,
  PhoneCall,
  Plus,
  Search,
  ShieldHalf,
  Sparkles,
  Trash2,
  UserRound,
  Video,
  Wallet,
  X,
} from 'lucide-react';
import { TABLES, WEEKDAYS, fmtTime, getFeePlanCheck, getPaymentLink, moneySummaryParts, normalize, prettyDate, todayISO, whatsappHref } from '../lib/constants.js';
import {
  DEMO_DATE_FILTERS,
  buildDemoShareLink,
  countDemosByDateFilter,
  demoMatchesDateFilter,
  demoMatchesStatusFilter,
} from '../lib/demoFilters.js';
import { sortItems, toggleSortState } from '../lib/sorting.js';
import {
  checkTeacherAvailability,
  getFollowUpPipeline,
  getMissingZoomAssignments,
  getTeacherStudentsAndClasses,
} from '../lib/syncEngine.js';
import { usePermissions } from '../lib/permissions.js';
import { RecordDetail } from './RecordDetail.jsx';
import { EntityHover } from './EntityHover.jsx';
import {
  Badge,
  Button,
  Card,
  CopyChip,
  EmptyState,
  FEE_CHECK_TONES,
  FeeInfoModal,
  FeePlanBadge,
  ModalShell,
  PageHeader,
  PaymentProofModal,
  SortControl,
  SortableTh,
  TimeTag,
} from './ui.jsx';

const PAGE_SIZE = 25;

/**
 * Eye button that shows a record's saved payment screenshot / receipt link
 * (the "Payment link" field) in an in-app modal instead of a new browser tab.
 * Renders nothing when the record has no real http(s) link, so rows without
 * one stay clean.
 */
function PaymentLinkButton({ record, onOpen }) {
  const url = getPaymentLink(record);
  if (!url) return null;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onOpen?.(url, record);
      }}
      title="View payment screenshot"
      aria-label="View payment screenshot"
      className="inline-grid size-6 shrink-0 place-items-center rounded-md border border-brand/25 bg-mint/60 text-brand transition hover:bg-brand hover:text-white"
    >
      <Eye size={12} />
    </button>
  );
}

/**
 * Teacher-count/subjects hover card. Rendered through a portal (fixed
 * positioning) so the fixed-layout table cells (`overflow-hidden`) never
 * clip it: opens on hover/focus after a short delay, above the row when
 * there is no room below, and closes on scroll so it never detaches.
 */
function TeacherCellTip({ title, tip, children, label }) {
  const anchorRef = useRef(null);
  const timerRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0, flip: false });

  const place = () => {
    const el = anchorRef.current;
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    const cardW = Math.min(260, window.innerWidth - 24);
    let left = rect.left;
    if (left + cardW > window.innerWidth - 12) left = Math.max(12, window.innerWidth - cardW - 12);
    const flip = rect.bottom + 260 > window.innerHeight;
    setPos({ top: flip ? rect.top : rect.bottom, left, flip });
  };
  const show = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => { place(); setOpen(true); }, 350);
  };
  const hide = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setOpen(false);
  };
  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);
  useEffect(() => {
    if (!open) return undefined;
    const close = () => setOpen(false);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', place);
    };
  }, [open]);

  return (
    <>
      <span
        ref={anchorRef}
        className="inline-flex max-w-full cursor-default items-center"
        tabIndex={0}
        aria-label={label}
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
      >
        {children}
      </span>
      {open && typeof document !== 'undefined' && createPortal(
        <span
          className="fixed z-[90] block w-[260px] max-w-[calc(100vw-24px)] rounded-xl border border-line bg-white p-3 shadow-2xl"
          style={pos.flip ? { left: pos.left, bottom: `calc(100dvh - ${pos.top}px + 8px)` } : { left: pos.left, top: `${pos.top + 8}px` }}
          role="tooltip"
        >
          <b className="block text-xs font-bold text-ink">{title}</b>
          {tip}
        </span>,
        document.body
      )}
    </>
  );
}

function loadRecordsViewState(table) {
  try {
    const raw = localStorage.getItem(`syb_records_view_${table}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function saveRecordsViewState(table, state) {
  try {
    localStorage.setItem(`syb_records_view_${table}`, JSON.stringify(state));
  } catch {
    // localStorage may be unavailable
  }
}

async function copyTextToClipboardLocal(text) {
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

/**
 * Column widths for the desktop table (% of table width). Without an
 * explicit width a `table-fixed` column sizes to its longest cell (long
 * subjects, nowrap times, status selects), stretching the table past its
 * card so the right side gets cut — every column must have a width and
 * they must total 100 INCLUDING checkbox and actions (a missing width
 * squeezed actions to 0px; summing data columns to 100 plus a separate
 * fixed checkbox starved them). Text wraps in-cell.
 */
const TABLE_COL_WIDTHS = {
  intake: [3, 12, 10, 11, 11, 11, 9, 11, 22],
  students: [3, 14, 12, 12, 13, 9, 11, 9, 17],
  demos: [3, 12, 10, 11, 12, 8, 10, 9, 25],
  leads: [3, 27, 14, 13, 10, 10, 23],
  teachers: [3, 17, 9, 11, 15, 13, 9, 23],
  sessions: [3, 16, 10, 9, 13, 12, 12, 25],
  zoom: [3, 18, 10, 18, 16, 10, 25],
  users: [3, 31, 20, 18, 10, 18],
};

function getTableSortConfig(table) {
  switch (table) {
    case 'intake':
      return {
        defaultSort: { key: 'joined', dir: 'desc' },
        primarySortKey: 'name',
        columns: [
          { key: 'route', label: 'ROUTE', sortKey: 'route' },
          { key: 'course', label: 'COURSE', sortKey: 'course' },
          { key: 'phone', label: 'PHONE', sortKey: 'phone' },
          { key: 'teacher', label: 'TEACHER', sortKey: 'teacher' },
          { key: 'payment', label: 'PAYMENT', sortKey: 'payment' },
          { key: 'stage', label: 'STAGE', sortKey: 'stage' },
        ],
        options: [
          { key: 'name', label: 'Name', type: 'text', getValue: (r) => r.name || r.id },
          { key: 'joined', label: 'Joining Date', type: 'date', defaultDir: 'desc', getValue: (r) => r.joined || r.leadDate },
          { key: 'route', label: 'Route', type: 'text', getValue: (r) => r.route || 'Demo' },
          { key: 'course', label: 'Course', type: 'text', getValue: (r) => r.course },
          { key: 'phone', label: 'Phone', type: 'text', getValue: (r) => r.whatsapp || r.contact },
          { key: 'teacher', label: 'Teacher', type: 'text', getValue: (r) => r.teacher },
          { key: 'payment', label: 'Payment', type: 'payment', getValue: (r) => r.payment || 'Pending' },
          { key: 'stage', label: 'Stage', type: 'text', getValue: (r) => r.rosterStatus || 'Lead' },
          { key: 'id', label: 'ID', type: 'text', getValue: (r) => r.id },
        ],
      };
    case 'students':
      return {
        defaultSort: { key: 'name', dir: 'asc' },
        primarySortKey: 'name',
        columns: [
          { key: 'course', label: 'COURSE', sortKey: 'course' },
          { key: 'teacher', label: 'TEACHER', sortKey: 'teacher' },
          { key: 'phone', label: 'PHONE', sortKey: 'phone' },
          { key: 'joined', label: 'JOINED', sortKey: 'joined', defaultDir: 'desc' },
          { key: 'payment', label: 'PAYMENT', sortKey: 'payment' },
          { key: 'status', label: 'STATUS', sortKey: 'status' },
        ],
        options: [
          { key: 'name', label: 'Student Name', type: 'text', getValue: (r) => r.name || r.id },
          { key: 'course', label: 'Course', type: 'text', getValue: (r) => r.course },
          { key: 'teacher', label: 'Teacher', type: 'text', getValue: (r) => r.teacher },
          { key: 'phone', label: 'Phone', type: 'text', getValue: (r) => r.whatsapp || r.contact },
          { key: 'joined', label: 'Joined Date', type: 'date', defaultDir: 'desc', getValue: (r) => r.joined },
          { key: 'payment', label: 'Payment Status', type: 'payment', getValue: (r) => r.payment },
          { key: 'fee', label: 'Monthly Fee', type: 'number', defaultDir: 'desc', getValue: (r) => r.fee },
          { key: 'status', label: 'Status', type: 'text', getValue: (r) => r.status },
          { key: 'id', label: 'ID', type: 'text', getValue: (r) => r.id },
        ],
      };
    case 'demos':
      return {
        defaultSort: { key: 'dateTime', dir: 'desc' },
        primarySortKey: 'name',
        columns: [
          { key: 'dateTime', label: 'DATE', sortKey: 'dateTime', defaultDir: 'desc' },
          { key: 'course', label: 'COURSE', sortKey: 'course' },
          { key: 'phone', label: 'PHONE', sortKey: 'phone' },
          { key: 'preference', label: 'PREFERENCE', sortKey: 'preference' },
          { key: 'teacher1', label: 'TEACHER 1', sortKey: 'teacher1' },
          { key: 'status', label: 'STATUS', sortKey: 'status' },
        ],
        options: [
          {
            key: 'dateTime',
            label: 'Date & Time',
            type: 'date',
            defaultDir: 'desc',
            getValue: (r) => r.date,
            tieBreakers: [{ type: 'time', getValue: (r) => r.time }],
          },
          { key: 'name', label: 'Student Name', type: 'text', getValue: (r) => r.name || r.id },
          { key: 'course', label: 'Course', type: 'text', getValue: (r) => r.course },
          { key: 'phone', label: 'Phone', type: 'text', getValue: (r) => r.whatsapp || r.contact },
          { key: 'preference', label: 'Preference', type: 'text', getValue: (r) => r.teacherPreference },
          { key: 'teacher1', label: 'Teacher 1', type: 'text', getValue: (r) => r.backup1 || r.teacher },
          { key: 'status', label: 'Status', type: 'text', getValue: (r) => r.status || 'Scheduled' },
          { key: 'id', label: 'ID', type: 'text', getValue: (r) => r.id },
        ],
      };
    case 'leads':
      return {
        defaultSort: { key: 'created', dir: 'desc' },
        primarySortKey: 'name',
        columns: [
          { key: 'course', label: 'COURSE', sortKey: 'course' },
          { key: 'phone', label: 'PHONE', sortKey: 'phone' },
          { key: 'source', label: 'SOURCE', sortKey: 'source' },
          { key: 'status', label: 'STATUS', sortKey: 'status' },
        ],
        options: [
          { key: 'name', label: 'Name', type: 'text', getValue: (r) => r.name || r.id },
          { key: 'created', label: 'Created Date', type: 'date', defaultDir: 'desc', getValue: (r) => r.created },
          { key: 'course', label: 'Course', type: 'text', getValue: (r) => r.course },
          { key: 'phone', label: 'Phone', type: 'text', getValue: (r) => r.whatsapp || r.contact },
          { key: 'source', label: 'Source', type: 'text', getValue: (r) => r.source },
          { key: 'status', label: 'Status', type: 'text', getValue: (r) => r.status || 'New' },
          { key: 'id', label: 'ID', type: 'text', getValue: (r) => r.id },
        ],
      };
    case 'teachers':
      return {
        defaultSort: { key: 'name', dir: 'asc' },
        primarySortKey: 'name',
        columns: [
          { key: 'studentsCount', label: 'STUDENTS', sortKey: 'studentsCount', defaultDir: 'desc', getValue: (r) => r._studentsCount || 0 },
          { key: 'classesCount', label: 'CLASSES', sortKey: 'classesCount', defaultDir: 'desc', getValue: (r) => r._classesCount || 0 },
          { key: 'subjects', label: 'SUBJECTS', sortKey: 'subjects' },
          { key: 'zoom', label: 'ZOOM', sortKey: 'zoom' },
          { key: 'status', label: 'STATUS', sortKey: 'status' },
        ],
        options: [
          { key: 'name', label: 'Teacher Name', type: 'text', getValue: (r) => r.name || r.id },
          { key: 'studentsCount', label: 'Assigned Students', type: 'number', defaultDir: 'desc', getValue: (r) => r._studentsCount || 0 },
          { key: 'classesCount', label: 'Weekly Classes', type: 'number', defaultDir: 'desc', getValue: (r) => r._classesCount || 0 },
          { key: 'subjects', label: 'Subjects', type: 'text', getValue: (r) => r.subjects },
          { key: 'zoom', label: 'Zoom Account', type: 'text', getValue: (r) => r.zoom },
          { key: 'status', label: 'Status', type: 'text', getValue: (r) => r.status || 'Active' },
        ],
      };
    case 'sessions':
      return {
        defaultSort: { key: 'date', dir: 'desc' },
        primarySortKey: 'name',
        columns: [
          { key: 'date', label: 'DATE', sortKey: 'date', defaultDir: 'desc' },
          { key: 'time', label: 'TIME', sortKey: 'time' },
          { key: 'teacher', label: 'TEACHER', sortKey: 'teacher' },
          { key: 'studentMark', label: 'STUDENT', sortKey: 'studentMark' },
          { key: 'teacherMark', label: 'TEACHER', sortKey: 'teacherMark' },
        ],
        options: [
          {
            key: 'date',
            label: 'Date',
            type: 'date',
            defaultDir: 'desc',
            getValue: (r) => r.date,
            tieBreakers: [{ type: 'time', getValue: (r) => r.time, dir: 'asc' }],
          },
          { key: 'time', label: 'Time', type: 'time', getValue: (r) => r.time },
          { key: 'name', label: 'Student', type: 'text', getValue: (r) => r.name || r.id },
          { key: 'teacher', label: 'Teacher', type: 'text', getValue: (r) => r.teacher },
          { key: 'studentMark', label: 'Student Attendance', type: 'text', getValue: (r) => r.studentMark || 'Pending' },
          { key: 'teacherMark', label: 'Teacher Attendance', type: 'text', getValue: (r) => r.teacherMark || 'Pending' },
        ],
      };
    case 'zoom':
      return {
        defaultSort: { key: 'person', dir: 'asc' },
        primarySortKey: 'person',
        columns: [
          { key: 'type', label: 'TYPE', sortKey: 'type' },
          { key: 'id', label: 'EMAIL', sortKey: 'id' },
          { key: 'meeting', label: 'MEETING LINK', sortKey: 'meeting' },
          { key: 'status', label: 'STATUS', sortKey: 'status' },
        ],
        options: [
          { key: 'person', label: 'Assigned To', type: 'text', getValue: (r) => r.person || r.name || r.id },
          { key: 'type', label: 'Type', type: 'text', getValue: (r) => r.type },
          { key: 'id', label: 'Account Email', type: 'text', getValue: (r) => r.id },
          { key: 'meeting', label: 'Meeting Link', type: 'text', getValue: (r) => r.meeting },
          { key: 'status', label: 'Status', type: 'text', getValue: (r) => r.status },
        ],
      };
    case 'users':
    default:
      return {
        defaultSort: { key: 'name', dir: 'asc' },
        primarySortKey: 'name',
        columns: [
          { key: 'email', label: 'EMAIL', sortKey: 'email' },
          { key: 'role', label: 'ROLE', sortKey: 'role' },
          { key: 'status', label: 'STATUS', sortKey: 'status' },
        ],
        options: [
          { key: 'name', label: 'Name', type: 'text', getValue: (r) => r.name || r.id },
          { key: 'email', label: 'Email', type: 'text', getValue: (r) => r.email },
          { key: 'role', label: 'Role', type: 'text', getValue: (r) => r.role },
          { key: 'status', label: 'Status', type: 'text', getValue: (r) => r.status || 'Active' },
        ],
      };
  }
}

export function RecordsPage({
  table,
  data,
  rows,
  query,
  setQuery,
  filter,
  setFilter,
  selected,
  setSelected,
  setModal,
  exportTable,
  exportRows,
  fileRef,
  onDelete,
  onBulkDelete,
  onRemoveMember,
  onEnrollFromDemo,
  onConvertLeadToDemo,
  onQuickSessionMark,
  onMoveToFollowUp,
  onConfirmPaymentAndEnroll,
  onOpenStudentCalendar,
  onQuickSave,
  onBulkUpdate,
  go,
  askPrompt,
  demoDateFilter = '',
  onDemoDateFilterChange,
  readOnly = false,
  onNotify,
  onSendWhatsApp,
}) {
  const cfg = TABLES[table];
  const { canEdit, canManageStaff, can, canEditTable } = usePermissions();
  const canModifyTable = !readOnly && (table === 'users' ? canManageStaff : (canEditTable ? canEditTable(table) : canEdit));
  const canDeleteInTable = !readOnly && (table === 'users' ? canManageStaff : (can ? can('deleteRecords') : canEdit));
  const canViewFinance = can ? can('finance') : canEdit;
  const canManageBackups = can ? can('manageBackups') : canEdit;
  const Icon = cfg.icon;
  const sortCfg = useMemo(() => getTableSortConfig(table), [table]);
  const savedView = useMemo(() => loadRecordsViewState(table), [table]);
  const [secondaryFilter, setSecondaryFilter] = useState(savedView?.secondaryFilter || 'All');
  const [courseFilter, setCourseFilter] = useState(savedView?.courseFilter || 'All');
  const [sort, setSort] = useState(
    () =>
      savedView?.sort?.key && sortCfg.options.some((o) => o.key === savedView.sort.key)
        ? { key: savedView.sort.key, dir: savedView.sort.dir === 'desc' ? 'desc' : 'asc' }
        : getTableSortConfig(table).defaultSort
  );
  const [pageIndex, setPageIndex] = useState(
    () => (Number.isInteger(savedView?.pageIndex) && savedView.pageIndex > 0 ? savedView.pageIndex : 1)
  );
  const [pageSize, setPageSize] = useState(() =>
    [10, 25, 50, 100].includes(savedView?.pageSize) ? savedView.pageSize : PAGE_SIZE
  );
  const [selectedIds, setSelectedIds] = useState([]);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  // Payment cell → Fee info modal (fee, paid amount, plan check, screenshot).
  const [feeInfoRow, setFeeInfoRow] = useState(null);
  const openFeeInfo = canViewFinance ? setFeeInfoRow : undefined;
  // The eye button opens the saved payment screenshot in an in-app modal.
  const [proofView, setProofView] = useState(null);
  const openProof = (url, record) => {
    if (!url) return;
    const name = record?.name || record?.studentName || record?.person || '';
    setProofView({ url, title: name ? `Payment screenshot — ${name}` : 'Payment screenshot' });
  };
  const [internalDemoDateFilter, setInternalDemoDateFilter] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const activeDemoDateFilter = onDemoDateFilterChange ? demoDateFilter : internalDemoDateFilter;
  const setActiveDemoDateFilter = (value) => {
    if (onDemoDateFilterChange) onDemoDateFilterChange(value);
    else setInternalDemoDateFilter(value);
  };

  useEffect(() => {
    setSelectedIds([]);
  }, [table]);

  useEffect(() => {
    saveRecordsViewState(table, { secondaryFilter, courseFilter, sort, pageIndex, pageSize });
  }, [table, secondaryFilter, courseFilter, sort, pageIndex, pageSize]);

  useEffect(() => {
    setPageIndex(1);
  }, [query, filter, activeDemoDateFilter]);

  const filters = useMemo(
    () => [
      'All',
      ...(table === 'intake'
        ? ['Enrolled', 'Follow-up', 'Lead', 'Needs Attention']
        : table === 'students'
          ? ['Enrolled', 'Paused', 'Withdrawn', 'Discounted']
          : table === 'demos'
            ? ['Pending', 'Past', 'Enrolled', 'Cancelled']
            : table === 'leads'
              ? ['New', 'Contacted', 'Demo Booked', 'Converted']
              : table === 'teachers'
                ? ['Active', 'Inactive']
                : table === 'sessions'
                  ? ['Pending', 'Recorded', 'Present', 'Absent']
                  : table === 'zoom'
                    ? ['Assigned', 'Available', 'Active', 'Inactive']
                    : table === 'users'
                      ? ['Active', 'Disabled', 'Invited']
                      : []),
    ],
    [table]
  );

  // Counts per status filter for better filter UX
  const filterCounts = useMemo(() => {
    const counts = {};
    const allRows = Array.isArray(rows) ? rows : [];
    for (const f of filters) {
      if (f === 'All') { counts[f] = allRows.length; continue; }
      if (table === 'students' && f === 'Discounted') {
        counts[f] = allRows.filter((r) => {
          const check = getFeePlanCheck(r);
          return Boolean(check && (check.gap > 0 || check.daysMismatch > 0));
        }).length;
        continue;
      }
      counts[f] = allRows.filter((r) => {
        if (table === 'intake') {
          if (f === 'Needs Attention') return Boolean(r.needsAttention);
          return String(r.rosterStatus || '').toLowerCase() === f.toLowerCase();
        }
        if (table === 'demos') {
          const cat = r?.viewCategory || (r?.status === 'Cancelled' ? 'Cancelled' : r?.enrollment === 'Enrolled' ? 'Enrolled' : r?.status === 'Scheduled' ? 'Pending' : 'Past');
          return String(cat).toLowerCase() === f.toLowerCase();
        }
        const st = String(r.status || r.outcome || r.studentMark || '').toLowerCase();
        return st === f.toLowerCase() || st.includes(f.toLowerCase());
      }).length;
    }
    return counts;
  }, [rows, filters, table]);

  const secondaryOptions = useMemo(() => {
    if (table === 'students' || table === 'intake') {
      return ['All', 'Paid', 'Pending', 'Due', 'Free'];
    }
    if (table === 'demos' || table === 'leads' || table === 'sessions') {
      const teachers = [...new Set(rows.map((r) => r.teacher).filter(Boolean))].sort();
      return ['All', ...teachers];
    }
    if (table === 'zoom') {
      return ['All', 'Student', 'Teacher', 'Admin', 'Test'];
    }
    return [];
  }, [table, rows]);

  const zoomTypeCounts = useMemo(() => {
    const counts = { Student: 0, Teacher: 0, Admin: 0, Test: 0 };
    (Array.isArray(rows) ? rows : []).forEach((r) => {
      const t = String(r.type || '').trim();
      if (counts.hasOwnProperty(t)) counts[t] += 1;
    });
    return counts;
  }, [rows]);

  const courseOptions = useMemo(() => {
    if (!['students', 'demos', 'leads', 'intake'].includes(table)) return [];
    const list = [...new Set(rows.map((r) => String(r.course || '').trim()).filter(Boolean))].sort();
    return list.length ? ['All', ...list] : [];
  }, [table, rows]);

  const demoDateCounts = useMemo(
    () => (table === 'demos' ? countDemosByDateFilter(rows, filter) : null),
    [table, rows, filter]
  );

  const visible = useMemo(() => {
    let safeRows = Array.isArray(rows) ? rows.filter((r) => r && typeof r === 'object') : [];
    if (table === 'teachers' && data) {
      safeRows = safeRows.map((r) => {
        const detail = getTeacherStudentsAndClasses(r, data);
        return {
          ...r,
          _studentsCount: detail.students.length,
          _classesCount: detail.slots.length,
          _teacherStudents: detail.students,
          _teacherSlots: detail.slots,
        };
      });
    }
    const filtered = safeRows
      .filter(
        (r) =>
          !query.trim() ||
          Object.values(r).some((v) =>
            String(v || '').toLowerCase().includes(query.toLowerCase())
          )
      )
      .filter((r) => {
        if (table === 'students' && filter === 'All' && r.status === 'Follow-up') {
          return false;
        }
        if (filter === 'All') return true;
        if (table === 'students' && filter === 'Discounted') {
          const check = getFeePlanCheck(r);
          return Boolean(check && (check.gap > 0 || check.daysMismatch > 0));
        }
        if (table === 'intake') {
          if (filter === 'Needs Attention') return Boolean(r.needsAttention);
          return String(r.rosterStatus || '').toLowerCase() === filter.toLowerCase();
        }
        if (table === 'demos') {
          return demoMatchesStatusFilter(r, filter);
        }
        const st = String(r.status || r.outcome || r.studentMark || '').toLowerCase();
        return st === filter.toLowerCase() || st.includes(filter.toLowerCase());
      })
      .filter((r) => table !== 'demos' || demoMatchesDateFilter(r, activeDemoDateFilter))
      .filter((r) => {
        if (secondaryFilter === 'All') return true;
        if (table === 'students' || table === 'intake') {
          return normalize(r.payment) === normalize(secondaryFilter);
        }
        if (table === 'zoom') return normalize(r.type) === normalize(secondaryFilter);
        return normalize(r.teacher) === normalize(secondaryFilter);
      })
      .filter((r) => {
        if (courseFilter === 'All') return true;
        return normalize(r.course) === normalize(courseFilter);
      });

    return sortItems(filtered, sort, sortCfg.options);
  }, [rows, data, query, filter, activeDemoDateFilter, secondaryFilter, courseFilter, table, sort, sortCfg.options]);

  const totalPages = Math.max(1, Math.ceil(visible.length / pageSize));
  const safePage = Math.min(pageIndex, totalPages);
  const pagedRows = useMemo(
    () => visible.slice((safePage - 1) * pageSize, safePage * pageSize),
    [visible, safePage, pageSize]
  );
  const hasActiveFilters = Boolean(
    query?.trim() ||
      (filter && filter !== 'All') ||
      secondaryFilter !== 'All' ||
      courseFilter !== 'All' ||
      activeDemoDateFilter
  );
  const clearAllFilters = () => {
    setQuery('');
    setFilter('All');
    setSecondaryFilter('All');
    setCourseFilter('All');
    setActiveDemoDateFilter('');
    setSort(getTableSortConfig(table).defaultSort);
    setPageIndex(1);
  };

  const selectedRow = selected ? rows.find((r) => r.id === selected.id) : null;
  const selectedVisibleIndex = selectedRow ? visible.findIndex((r) => r.id === selectedRow.id) : -1;

  const allOnPageSelected =
    pagedRows.length > 0 && pagedRows.every((r) => selectedIds.includes(r.id));

  const quickTypeFilter =
    table === 'zoom'
      ? [
          { value: 'Student', label: 'Students', icon: StudentIcon, count: zoomTypeCounts.Student },
          { value: 'Teacher', label: 'Teachers', icon: UserRound, count: zoomTypeCounts.Teacher },
          { value: 'Admin', label: 'Admin', icon: ShieldHalf, count: zoomTypeCounts.Admin },
          { value: 'Test', label: 'Test', icon: FlaskConical, count: zoomTypeCounts.Test },
        ]
      : [];

  const toggleAllOnPage = () => {
    if (allOnPageSelected) {
      const onPage = new Set(pagedRows.map((r) => r.id));
      setSelectedIds((prev) => prev.filter((x) => !onPage.has(x)));
    } else {
      const merged = new Set([...selectedIds, ...pagedRows.map((r) => r.id)]);
      setSelectedIds(Array.from(merged));
    }
  };

  const toggleOne = (rowId) => {
    setSelectedIds((prev) =>
      prev.includes(rowId) ? prev.filter((x) => x !== rowId) : [...prev, rowId]
    );
  };

  const handleHeaderSort = (key, defaultDir = 'asc') => {
    setSort((prev) => toggleSortState(prev, key, defaultDir));
  };

  const [copiedRowId, setCopiedRowId] = useState('');
  const getRowCopyText = (row) => {
    if (table === 'teachers') return buildQuickCopyText(data, row.name, 'full', todayISO(), can ? can('students') : canEdit);
    if (table === 'sessions') {
      const studentName = row.name || (data?.students || []).find((student) => student.id === row.student)?.name || row.student;
      return buildAttendanceDetailsMessage(row, studentName);
    }
    const protectedFields = ['course', 'plan', 'days', 'payment', 'paymentAmount', 'paymentDate', 'fee'];
    const includeFields = Object.keys(row || {}).filter((key) => {
      if (table === 'teachers') return true;
      if (['course'].includes(key)) return can ? can('students') : canEdit;
      if (['plan', 'days', 'payment', 'paymentAmount', 'paymentDate', 'fee'].includes(key)) return can ? can('finance') : canEdit;
      return !protectedFields.includes(key);
    });
    const studentName = (data?.students || []).find((student) => student.id === row.student)?.name;
    return buildRecordDetailsMessage(row, { title: `${cfg.singular} — ${row.name || row.title || row.person || row.studentName || studentName || row.id || ''}`, includeFields });
  };
  const copyRowInfo = async (row) => {
    const text = getRowCopyText(row);
    const ok = await copyTextToClipboardShared(text);
    if (ok) {
      setCopiedRowId(row.id);
      onNotify?.('Copied — ready to paste.');
      setTimeout(()=>setCopiedRowId(''), 1600);
    } else onNotify?.('Could not copy automatically.');
  };
  const copySelectedAsList = async () => {
    const sel = rows.filter((r) => selectedIds.includes(r.id));
    if (!sel.length) { onNotify?.('Select at least one row first.'); return; }
    let txt = '';
    txt = sel.map((row) => getRowCopyText(row)).join('\n\n');
    const ok = await copyTextToClipboardShared(txt);
    onNotify?.(ok ? `Copied ${sel.length} ${cfg.title.toLowerCase()} — ready to paste.` : 'Could not copy automatically.');
  };
  // WhatsApp twin of the Teachers Export button: every teacher currently
  // shown (all pages, respecting search/filters) in one paste-ready block.
  const copyAllTeachersForWhatsApp = async () => {
    if (!visible.length) { onNotify?.('No teachers are shown right now — clear the search or filters first.'); return; }
    const text = buildAllTeachersWhatsAppText(data, visible, {
      preset: 'full',
      date: todayISO(),
      canSeeCourses: can ? can('students') : canEdit,
    });
    const ok = await copyTextToClipboardShared(text);
    onNotify?.(ok ? `Copied ${visible.length} teacher${visible.length === 1 ? '' : 's'} — ready to paste on WhatsApp.` : 'Could not copy automatically.');
  };

  const copyCurrentDemoLink = async () => {
    const url = buildDemoShareLink({
      origin: window.location.origin,
      pathname: window.location.pathname,
      statusFilter: filter,
      dateFilter: activeDemoDateFilter,
      query,
    });
    const ok = await copyTextToClipboardShared(url);
    setCopiedLink(ok);
    if (ok) {
      onNotify?.('Demo link copied — it opens with the same filters and works without sign-in (view only).');
    } else {
      onNotify?.(`Copy this demo link: ${url}`);
    }
    window.setTimeout(() => setCopiedLink(false), 1800);
  };

  const renderCells = (row) => {
    if (table === 'intake') {
      return [
        <Badge key="rt" status={row.route === 'Demo' ? 'Scheduled' : 'Pending'}>
          {row.route || 'Demo'}
        </Badge>,
        <span key="crs" className="block break-words">{row.course || '—'}</span>,
        <CopyChip key="ph" value={row.whatsapp || row.contact} />,
        <span key="t" className="block break-words">{row.teacher || 'Unassigned'}</span>,
        <div key="pay" className="flex flex-wrap items-center gap-1.5">
          <Badge status={row.payment || 'Pending'}>
            {row.payment || 'Pending'}
          </Badge>
          <FeePlanBadge record={row} onClick={openFeeInfo} />
          <PaymentLinkButton record={row} onOpen={openProof} />
        </div>,
        <div key="ros" className="flex flex-wrap items-center gap-1.5">
          <Badge
            status={
              row.rosterStatus === 'Enrolled'
                ? 'Enrolled'
                : row.rosterStatus === 'Follow-up'
                  ? 'Follow-up'
                  : 'Contacted'
            }
          >
            {row.rosterStatus || 'Lead'}
          </Badge>
          {row.needsAttention && (
            <Badge status="Pending" title={row.needsAttention}>
              {row.needsAttention}
            </Badge>
          )}
        </div>,
      ];
    }
    if (table === 'students') {
      return [
        <span key="crs" className="block break-words">{row.course || '—'}</span>,
        <span key="tch" className="block break-words">{row.teacher || 'Unassigned'}</span>,
        <div key="ph" className="min-w-0 space-y-1">
          <CopyChip value={row.whatsapp || row.contact} />
          {row.email ? <CopyChip value={row.email} /> : null}
        </div>,
        prettyDate(row.joined),
        <div key="pay" className="flex flex-wrap items-center gap-2">
          <Badge status={row.payment || 'Pending'}>
            {row.payment || '—'}
          </Badge>
          {moneySummaryParts(row).map((part) => (
            <span key={part} className="text-xs font-medium text-muted">{part}</span>
          ))}
          <FeePlanBadge record={row} onClick={openFeeInfo} />
          <PaymentLinkButton record={row} onOpen={openProof} />
        </div>,
        <Badge key="st" status={row.status}>
          {row.status || '—'}
        </Badge>,
      ];
    }
    if (table === 'demos') {
      const avail =
        row.teacher && row.date && row.time && row.status === 'Scheduled'
          ? checkTeacherAvailability(data, row.teacher, row.date, row.time, row.end, row.id)
          : null;
      const t1 = row.backup1 || row.teacher;
      return [
        <div key="dt" className="space-y-0.5">
          <div className="font-medium text-ink">{prettyDate(row.date)}</div>
          <TimeTag t={row.time} compact />
        </div>,
        <span key="crs" className="block break-words font-medium text-ink">{row.course || '—'}</span>,
        <CopyChip key="ph" value={row.whatsapp || row.contact} />,
        <span key="pref" className="block break-words text-muted">{row.teacherPreference || '—'}</span>,
        <div key="t1" className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="min-w-0 flex-1 break-words">{t1 || '—'}</span>
            {avail && !avail.available && (
              <Badge status="Conflict" className="shrink-0 px-1.5 py-0 text-[10px]">
                Conflict
              </Badge>
            )}
          </div>
          {row.response1 && (
            <span className="block break-words text-[10px] text-muted">{row.response1}</span>
          )}
        </div>,
        <div key="st" className="flex flex-wrap items-center gap-1">
          <Badge status={row.status}>{row.status || 'Scheduled'}</Badge>
          {row.enrollment === 'Enrolled' && <Badge status="Enrolled">Enrolled</Badge>}
        </div>,
      ];
    }
    if (table === 'leads') {
      return [
        <span key="crs" className="block break-words">{row.course || '—'}</span>,
        <CopyChip key="ph" value={row.whatsapp || row.contact} />,
        <span key="src" className="block break-words">{row.source || '—'}</span>,
        <Badge key="st" status={row.status}>
          {row.status || 'New'}
        </Badge>,
      ];
    }
    if (table === 'teachers') {
      const tStudents = Array.isArray(row._teacherStudents) ? row._teacherStudents : [];
      const tSlots = Array.isArray(row._teacherSlots) ? row._teacherSlots : [];
      const slotsByDay = WEEKDAYS.map((day) => ({ day, slots: tSlots.filter((sl) => sl.weekday === day) })).filter((g) => g.slots.length);
      return [
        <TeacherCellTip
          key="sc"
          title={`Assigned students (${tStudents.length})`}
          label={tStudents.length ? `Assigned students: ${tStudents.map((s) => s.name).join(', ')}` : 'No assigned students yet'}
          tip={
            <>
              {tStudents.length === 0 ? (
                <span className="mt-1 block text-[11px] leading-relaxed text-muted">No students assigned yet. They appear here when enrolled with this teacher or in their weekly classes.</span>
              ) : (
                <span className="mt-1.5 block max-h-48 space-y-1 overflow-y-auto overscroll-contain">
                  {tStudents.map((st) => (
                    <span key={st.id || st.name} className="flex flex-wrap items-baseline gap-x-1.5 text-[11px] text-ink/85">
                      <span className="min-w-0 flex-1 break-words font-medium">{st.name}</span>
                      {st.course ? <span className="min-w-0 break-words text-muted">{st.course}</span> : null}
                    </span>
                  ))}
                </span>
              )}
              <span className="mt-2 block border-t border-line pt-1.5 text-[10px] font-semibold text-brand">Open teacher for full details</span>
            </>
          }
        >
          <b className="font-semibold text-ink">{typeof row._studentsCount === 'number' ? row._studentsCount : 0}</b>
        </TeacherCellTip>,
        <TeacherCellTip
          key="cc"
          title={`Weekly classes (${tSlots.length})`}
          label={tSlots.length ? `Weekly classes: ${tSlots.map((sl) => `${sl.studentDisplayName || sl.studentName} ${sl.weekday || ''} ${sl.time || ''}`.trim()).join(', ')}` : 'No weekly classes yet'}
          tip={
            tSlots.length === 0 ? (
              <span className="mt-1 block text-[11px] leading-relaxed text-muted">No weekly classes yet. Classes appear here from the weekly schedule.</span>
            ) : (
              <span className="mt-1.5 block max-h-56 space-y-2 overflow-y-auto overscroll-contain">
                {slotsByDay.map(({ day, slots: daySlots }) => (
                  <span key={day} className="block">
                    <span className="block text-[10px] font-bold uppercase tracking-wide text-muted">{day}</span>
                    <span className="mt-0.5 block space-y-0.5">
                      {daySlots.map((sl) => (
                        <span key={sl.id} className="flex flex-wrap items-baseline justify-between gap-x-2 text-[11px] text-ink/85">
                          <span className="min-w-0 flex-1 break-words font-medium">{sl.studentDisplayName || sl.studentName || 'Student'}</span>
                          <span className="shrink-0 text-brand-2">{fmtTime(sl.time)}</span>
                        </span>
                      ))}
                    </span>
                  </span>
                ))}
              </span>
            )
          }
        >
          <b className="font-semibold text-ink">{typeof row._classesCount === 'number' ? row._classesCount : 0}</b>
        </TeacherCellTip>,
        row.subjects ? (
          <TeacherCellTip
            key="subj"
            title="Can teach"
            label={`Teaches: ${row.subjects}`}
            tip={
              <>
                <span className="mt-1.5 flex flex-wrap gap-1">
                  {String(row.subjects).split(',').map((s) => s.trim()).filter(Boolean).map((subj) => (
                    <span key={subj} className="rounded-md bg-mint px-1.5 py-0.5 text-[11px] font-semibold text-brand">{subj}</span>
                  ))}
                </span>
                {row.languages ? <span className="mt-2 block text-[11px] text-muted">Languages: {row.languages}</span> : null}
              </>
            }
          >
            <span className="block break-words" title={row.subjects}>{
              // List shows a short preview only (max 2 subjects + count) so a
              // long subject list cannot stretch the row; the full list is
              // one hover away (TeacherCellTip) and in the detail modal.
              (() => {
                const list = String(row.subjects).split(',').map((s) => s.trim()).filter(Boolean);
                return list.length > 2 ? `${list.slice(0, 2).join(', ')} +${list.length - 2} more` : row.subjects;
              })()
            }</span>
          </TeacherCellTip>
        ) : (
          <span key="subj" className="block break-words text-muted">—</span>
        ),
        row.zoom ? <CopyChip key="zoom" value={row.zoom} /> : '—',
        <Badge key="st" status={row.status}>
          {row.status || 'Active'}
        </Badge>,
      ];
    }
    if (table === 'sessions') {
      return [
        prettyDate(row.date),
        <TimeTag key="tm" t={row.time} />,
        <span key="tch" className="block break-words">{row.teacher || '—'}</span>,
        <Badge key="sm" status={row.studentMark || 'Pending'}>
          {row.studentMark || 'Pending'}
        </Badge>,
        <Badge key="tm2" status={row.teacherMark || 'Pending'}>
          {row.teacherMark || 'Pending'}
        </Badge>,
      ];
    }
    if (table === 'zoom') {
      return [
        row.type || '—',
        <CopyChip key="email" value={row.id} />,
        row.meeting ? <CopyChip key="meet" value={row.meeting} /> : '—',
        <Badge key="st" status={row.status}>
          {row.status || '—'}
        </Badge>,
      ];
    }
    return [
      row.email ? <CopyChip key="email" value={row.email} /> : '—',
      <span key="role" className="block break-words">{row.role || '—'}</span>,
      <Badge key="st" status={row.status}>
        {row.status || 'Active'}
      </Badge>,
    ];
  };

  const studentFollowUpPipeline = useMemo(
    () => (table === 'students' ? getFollowUpPipeline(data) : null),
    [table, data]
  );

  // Students whose fee does not match the standard monthly plan for their
  // class days (paying less = discount, more = above plan). Kept on the page
  // so a discounted student never hides inside the table.
  const feePlanWatch = useMemo(() => {
    if (table !== 'students') return [];
    const currencyRank = (check) => (check.currency === 'PKR' ? 0 : 1);
    return (data.students || [])
      .filter((stu) => stu.status !== 'Withdrawn')
      .map((stu) => ({ stu, check: getFeePlanCheck(stu) }))
      .filter(({ check }) => check && (['discount', 'heavy-discount', 'above'].includes(check.status) || check.daysMismatch > 0))
      .sort(
        (a, b) =>
          currencyRank(a.check) - currencyRank(b.check) ||
          String(a.check.currency).localeCompare(String(b.check.currency)) ||
          (b.check.gap || 0) - (a.check.gap || 0) ||
          (b.check.daysMismatch || 0) - (a.check.daysMismatch || 0)
      );
  }, [table, data.students]);

  // Zoom Accounts: everyone who still needs a Zoom account email. These
  // people have no row in the Zoom table below, so without this list they
  // are invisible on this page (the matching AUTO-ZOOM-* tasks live in
  // Tasks). Derived live via getMissingZoomAssignments, so assigning an
  // account anywhere removes the person here immediately.
  const missingZoom = useMemo(
    () => (table === 'zoom' ? getMissingZoomAssignments(data) : null),
    [table, data]
  );
  const canAssignStudentZoom = canEditTable ? canEditTable('students') : canEdit;
  const canAssignTeacherZoom = canEditTable ? canEditTable('teachers') : canEdit;

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="ACADEMY RECORDS"
        title={cfg.title}
        sub={
          table === 'intake'
            ? 'Track prospective students from inquiry and demo through payment and enrollment.'
            : table === 'demos'
              ? 'Manage demo bookings, teacher confirmations, outcomes, and one-click enrollment.'
              : table === 'students'
                ? 'Manage enrolled students, class days, timings, teachers, and monthly fees.'
                : `Manage ${cfg.title.toLowerCase()} across the academy.`
        }
        primaryAction={
          <>
            {!readOnly && <Button variant="soft" onClick={() => askPrompt(`Review ${cfg.title.toLowerCase()} and highlight pending admin tasks such as fees due, follow-ups, or missing timings.`)}><Sparkles size={14} /> Ask Assistant</Button>}
            {canModifyTable && <Button variant="primary" onClick={() => setModal(table === 'users' ? { type: 'invite' } : { type: 'record', table })}><Plus size={15} /> {table === 'users' ? 'Invite user' : table === 'demos' ? 'Book Demo' : `Add ${cfg.singular}`}</Button>}
          </>
        }
        action={
          <>
            {table === 'demos' && (
              <Button
                variant="secondary"
                title="Copy a link that opens these demos with the same filters — no sign-in needed to view"
                onClick={() => { void copyCurrentDemoLink(); }}
              >
                {copiedLink ? <Check size={14} /> : <Link2 size={14} />}
                {copiedLink ? 'Link copied' : 'Copy Demo Link'}
              </Button>
            )}
          </>
        }
      />

      {table === 'zoom' && missingZoom && missingZoom.students.length + missingZoom.teachers.length > 0 && (
        <section
          aria-label="Students and teachers who still need a Zoom account"
          className="rounded-xl border border-gold/25 bg-[#fbf7ec] px-4 py-3.5 text-xs text-[#755d34]"
        >
          <div className="flex flex-wrap items-center gap-2">
            <Video size={15} className="shrink-0 text-gold" />
            <b className="font-display text-[13px] font-bold text-[#614a25]">
              Needs a Zoom account ({missingZoom.students.length + missingZoom.teachers.length})
            </b>
          </div>
          <p className="mt-1 break-words leading-relaxed">
            These students and teachers have no Zoom account email assigned yet, so meeting links
            and automatic attendance cannot match them. Assign an account to each one — the same
            pending work also appears as tasks in <span className="font-semibold">Tasks</span>.
          </p>

          {missingZoom.teachers.length > 0 && (
            <div className="mt-3">
              <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-[#614a25]">
                <UserRound size={13} /> Teachers ({missingZoom.teachers.length})
              </div>
              <div className="space-y-1.5">
                {missingZoom.teachers.map((tea) => (
                  <div
                    key={tea.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gold/20 bg-white/90 px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <b className="break-words text-xs font-semibold text-ink">{tea.name}</b>
                      <span className="break-words text-[11px] text-muted">
                        {' '}
                        · {tea.subjects || 'Subjects not set'}
                        {tea.languages ? ` · ${tea.languages}` : ''}
                      </span>
                    </div>
                    {canAssignTeacherZoom && !readOnly && (
                      <Button
                        size="sm"
                        variant="soft"
                        onClick={() => setModal({ type: 'record', table: 'teachers', record: tea })}
                      >
                        <Video size={13} /> Assign Zoom
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {missingZoom.students.length > 0 && (
            <div className="mt-3">
              <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-[#614a25]">
                <GraduationCap size={14} /> Students ({missingZoom.students.length})
              </div>
              <div className="space-y-1.5">
                {missingZoom.students.map((stu) => (
                  <div
                    key={stu.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gold/20 bg-white/90 px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <b className="break-words text-xs font-semibold text-ink">{stu.name}</b>
                      <span className="break-words text-[11px] text-muted">
                        {' '}
                        · {stu.course || 'Course not set'}
                        {stu.teacher ? ` · Teacher: ${stu.teacher}` : ' · No teacher yet'}
                        {stu.plan ? ` · ${stu.plan}` : ''}
                      </span>
                    </div>
                    {canAssignStudentZoom && !readOnly && (
                      <Button
                        size="sm"
                        variant="soft"
                        onClick={() => setModal({ type: 'record', table: 'students', record: stu })}
                      >
                        <Video size={13} /> Assign Zoom
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {table === 'students' && studentFollowUpPipeline && studentFollowUpPipeline.counts.total > 0 && go && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gold/25 bg-[#fbf7ec] px-4 py-2.5 text-xs text-[#755d34]">
          <div className="flex items-center gap-2">
            <PhoneCall size={15} className="shrink-0 text-gold" />
            <span>
              <b>{studentFollowUpPipeline.counts.total}</b> student{studentFollowUpPipeline.counts.total === 1 ? '' : 's'} awaiting payment or post-demo follow-up{' '}
              {studentFollowUpPipeline.counts.unpaidRoster > 0
                ? `(${studentFollowUpPipeline.counts.unpaidRoster} unpaid with no active classes in this list)`
                : ''}
              .
            </span>
          </div>
          <Button size="sm" variant="secondary" onClick={() => go('Follow-ups')}>
            Open Follow-ups ({studentFollowUpPipeline.counts.total})
          </Button>
        </div>
      )}

      {table === 'students' && canViewFinance && feePlanWatch.length > 0 && (
        <section
          aria-label="Fee plan watch"
          className="rounded-xl border border-amber-300/70 bg-amber-50/60 px-4 py-3 text-xs text-amber-900"
        >
          <div className="flex flex-wrap items-center gap-2">
            <Wallet size={15} className="shrink-0 text-amber-600" />
            <b className="font-display text-[13px] font-bold">Fee plan watch ({feePlanWatch.length})</b>
            <span className="text-[11px] font-medium text-amber-800/80">
              Red = big discount · Amber = small discount · Blue = above plan · Foreign fees are compared in their own currency (£, $)
            </span>
            <Button
              size="sm"
              variant="secondary"
              className="ml-auto"
              onClick={() => setFilter(filter === 'Discounted' ? 'All' : 'Discounted')}
            >
              {filter === 'Discounted' ? 'Show all students' : 'Show discounted only'}
            </Button>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed">
            These students&apos; saved fee is different from the standard monthly fee for their class days. Open one to
            review the agreed discount before renewing.
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {feePlanWatch.map(({ stu, check }) => (
              <button
                key={stu.id}
                type="button"
                onClick={() => setSelected(stu)}
                title={`${stu.name} · ${check.planLabel} · saved fee ${moneySummaryParts(stu).join(' · ') || 'not set'} · standard ${check.standardFeeFormatted}`}
                className={`inline-flex max-w-full flex-wrap items-center gap-1 rounded-md border px-2 py-1 text-left text-[11px] font-semibold transition hover:brightness-95 ${
                  FEE_CHECK_TONES[check.status] || FEE_CHECK_TONES.exact
                }`}
              >
                <span className="break-words font-bold">{stu.name}</span>
                <span className="opacity-80">
                  {check.compareDays}d · {check.label}
                </span>
                {check.currency !== 'PKR' && (
                  <span className="rounded bg-white/70 px-1 text-[10px]">{check.currency}</span>
                )}
                {check.daysMismatch > 0 && (
                  <span className="rounded bg-white/70 px-1 text-[10px]">+{check.daysMismatch}d</span>
                )}
              </button>
            ))}
          </div>
        </section>
      )}

      {table === 'zoom' && (
        <div className="flex flex-wrap items-center gap-1.5" aria-label="Quick filter Zoom accounts by type">
          <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-muted">Show</span>
          <button
            type="button"
            onClick={() => setSecondaryFilter('All')}
            className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
              secondaryFilter === 'All'
                ? 'bg-mint text-brand'
                : 'border border-line bg-white text-muted hover:border-brand/30 hover:text-ink'
            }`}
          >
            All ({rows.length})
          </button>
          {quickTypeFilter.map(({ value, label, icon: IconCmp, count }) => {
            const active = secondaryFilter === value;
            return (
              <button
                key={value}
                type="button"
                onClick={() => setSecondaryFilter(active ? 'All' : value)}
                aria-pressed={active}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'bg-brand text-white shadow-xs'
                    : 'border border-line bg-white text-muted hover:border-brand/30 hover:text-ink'
                }`}
              >
                <IconCmp size={13} />
                {label} ({count})
              </button>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-4">
        <Card className="min-w-0 overflow-hidden">
          {/* Filter + Search Bar */}
          <div className="flex flex-col gap-2 border-b border-line px-4 py-2.5">
            {/* Two-block toolbar: status + date pills as ONE left block,
                teacher / course / sort / export / search as ONE right block
                (ml-auto). The right block wraps whole to the next line when
                space is tight — it is never flex-1-squeezed onto the pills'
                line, which made its controls zigzag across three lines. */}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
              <div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-2 gap-y-1">
              <div className="flex min-w-0 flex-wrap items-center gap-1" aria-label={`Filter ${cfg.title.toLowerCase()} by status`}>
                {filters.map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFilter(f)}
                    aria-pressed={filter === f}
                    className={`inline-flex shrink-0 max-w-full items-center gap-1.5 break-words rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold transition ${
                      filter === f
                        ? 'bg-mint text-brand shadow-xs'
                        : 'text-muted hover:bg-pale hover:text-ink'
                    }`}
                  >
                    <span className="break-words">{f}</span>
                    <span
                      className={`rounded-full px-1.5 py-px text-[10px] font-bold leading-tight ${
                        filter === f ? 'bg-brand text-white' : 'bg-pale text-muted'
                      }`}
                    >
                      {filterCounts[f] ?? 0}
                    </span>
                  </button>
                ))}
              </div>

              {table === 'demos' && (
                <>
                  <span className="hidden h-5 w-px shrink-0 bg-line sm:block" aria-hidden="true" />
                  <div className="flex min-w-0 flex-wrap items-center gap-1" aria-label="Filter demos by date">
                    <CalendarDays size={13} className="mr-0.5 shrink-0 text-muted" aria-hidden="true" />
                    <button
                      type="button"
                      onClick={() => setActiveDemoDateFilter('')}
                      aria-pressed={!activeDemoDateFilter}
                      title="Show demos on all dates"
                      className={`inline-flex shrink-0 max-w-full items-center gap-1.5 break-words rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold transition ${
                        !activeDemoDateFilter
                          ? 'bg-brand text-white shadow-xs'
                          : 'border border-line bg-white text-muted hover:border-brand/30 hover:text-ink'
                      }`}
                    >
                      <span className="break-words">All dates</span>
                      <span
                        className={`rounded-full px-1.5 py-px text-[10px] font-bold leading-tight ${
                          !activeDemoDateFilter ? 'bg-white/20 text-white' : 'bg-pale text-muted'
                        }`}
                      >
                        {demoDateCounts?.All ?? 0}
                      </span>
                    </button>
                    {DEMO_DATE_FILTERS.map((f) => {
                      const active = activeDemoDateFilter === f.value;
                      return (
                        <button
                          key={f.value}
                          type="button"
                          onClick={() => setActiveDemoDateFilter(active ? '' : f.value)}
                          aria-pressed={active}
                          title={`Show ${f.label.toLowerCase()} demos only — click again for all dates`}
                          className={`inline-flex shrink-0 max-w-full items-center gap-1.5 break-words rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold transition ${
                            active
                              ? 'bg-brand text-white shadow-xs'
                              : 'border border-line bg-white text-muted hover:border-brand/30 hover:text-ink'
                          }`}
                        >
                          <span className="break-words">{f.label}</span>
                          <span
                            className={`rounded-full px-1.5 py-px text-[10px] font-bold leading-tight ${
                              active ? 'bg-white/20 text-white' : 'bg-pale text-muted'
                            }`}
                          >
                            {demoDateCounts?.[f.value] ?? 0}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
              </div>

              <div className="ml-auto flex min-w-0 max-w-full flex-wrap items-center gap-1.5 max-sm:ml-0 max-sm:w-full">
                {table !== 'zoom' && secondaryOptions.length > 0 && (
                  <select
                    value={secondaryFilter}
                    onChange={(e) => setSecondaryFilter(e.target.value)}
                    aria-label={table === 'students' || table === 'intake' ? 'Filter by payment' : 'Filter by teacher'}
                    title={table === 'students' || table === 'intake' ? 'Filter by payment' : 'Filter by teacher'}
                    className="h-8 w-28 min-w-0 max-w-full rounded-lg border border-line bg-white px-2 text-xs font-medium text-ink outline-0 focus:border-brand-2"
                  >
                    {secondaryOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt === 'All'
                          ? table === 'students' || table === 'intake'
                            ? 'All payments'
                            : table === 'zoom'
                              ? 'All types'
                              : 'All teachers'
                          : opt}
                      </option>
                    ))}
                  </select>
                )}

                {courseOptions.length > 0 && (
                  <select
                    value={courseFilter}
                    onChange={(e) => setCourseFilter(e.target.value)}
                    aria-label="Filter by course"
                    title="Filter by course"
                    className={`h-8 w-28 min-w-0 rounded-lg border border-line bg-white px-2 text-xs font-medium text-ink outline-0 focus:border-brand-2 ${table === 'demos' ? 'max-w-28' : 'max-w-36'}`}
                  >
                    {courseOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt === 'All' ? 'All courses' : opt}
                      </option>
                    ))}
                  </select>
                )}

                <SortControl options={sortCfg.options} sort={sort} onChange={setSort} className="min-w-0 shrink" />

                {table === 'teachers' && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={copyAllTeachersForWhatsApp}
                    title="Copy every teacher shown here as one WhatsApp-ready message (the copy-paste twin of Export — clear filters to copy all teachers)"
                  >
                    <Copy size={13} /> Copy all for WhatsApp ({visible.length})
                  </Button>
                )}

                {table !== 'users' && !readOnly && (
                  <>
                    <Button size="sm" variant="secondary" onClick={() => exportTable(table)}>
                      <ArrowDownToLine size={13} /> Export
                    </Button>
                    {canManageBackups && (
                      <Button size="sm" variant="secondary" onClick={() => fileRef.current?.click()}>
                        <FileUp size={13} /> Import
                      </Button>
                    )}
                  </>
                )}

                <div className="flex h-8 min-w-0 items-center gap-1.5 rounded-lg border border-line bg-pale px-2.5 focus-within:border-brand-2 max-sm:w-full sm:w-36">
                  <Search size={14} className="shrink-0 text-muted" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={`Search ${cfg.title.toLowerCase()}…`}
                    aria-label={`Search ${cfg.title.toLowerCase()}`}
                    className="w-full min-w-0 border-0 bg-transparent text-xs text-ink outline-0 placeholder:text-muted"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      aria-label="Clear search"
                      title="Clear search"
                      className="grid size-5 shrink-0 place-items-center rounded-full text-muted transition hover:bg-white hover:text-brand"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {hasActiveFilters && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="break-words text-[11px] font-semibold text-muted">
                  Showing {visible.length} of {rows.length}
                </span>
                {filter !== 'All' && (
                  <button
                    type="button"
                    onClick={() => setFilter('All')}
                    title="Remove the status filter"
                    className="inline-flex items-center gap-1 rounded-full bg-mint px-2 py-0.5 text-[11px] font-semibold text-brand transition hover:bg-brand hover:text-white"
                  >
                    Status: {filter} <X size={11} />
                  </button>
                )}
                {table === 'demos' && activeDemoDateFilter && (
                  <button
                    type="button"
                    onClick={() => setActiveDemoDateFilter('')}
                    title="Remove the date filter"
                    className="inline-flex items-center gap-1 rounded-full bg-brand px-2 py-0.5 text-[11px] font-semibold text-white"
                  >
                    Date: {activeDemoDateFilter} <X size={11} />
                  </button>
                )}
                {secondaryFilter !== 'All' && (
                  <button
                    type="button"
                    onClick={() => setSecondaryFilter('All')}
                    title="Remove this filter"
                    className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-2 py-0.5 text-[11px] font-semibold text-muted transition hover:border-brand/30 hover:text-brand"
                  >
                    {table === 'students' || table === 'intake' ? 'Payment' : 'Teacher'}: {secondaryFilter} <X size={11} />
                  </button>
                )}
                {courseFilter !== 'All' && (
                  <button
                    type="button"
                    onClick={() => setCourseFilter('All')}
                    title="Remove the course filter"
                    className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-2 py-0.5 text-[11px] font-semibold text-muted transition hover:border-brand/30 hover:text-brand"
                  >
                    Course: {courseFilter} <X size={11} />
                  </button>
                )}
                {query.trim() && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    title="Clear the search"
                    className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-2 py-0.5 text-[11px] font-semibold text-muted transition hover:border-brand/30 hover:text-brand"
                  >
                    Search: “{query.trim()}” <X size={11} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={clearAllFilters}
                  aria-label="Clear all filters"
                  title="Clear all filters"
                  className="text-[11px] font-semibold text-brand underline-offset-2 hover:underline"
                >
                  Clear all
                </button>
              </div>
            )}
          </div>

          {/* Bulk Action Bar */}
          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-mint/60 px-4 py-2 text-xs text-brand">
              <span className="font-semibold">{selectedIds.length} selected</span>
              <div className="flex flex-wrap items-center gap-1.5">
                {askPrompt && (
                  <Button
                    size="sm"
                    variant="soft"
                    onClick={() => {
                      const names = rows
                        .filter((r) => selectedIds.includes(r.id))
                        .map((r) => r.name || r.person || r.studentName || r.title)
                        .filter(Boolean)
                        .slice(0, 12);
                      askPrompt(
                        `Review these selected ${cfg.title.toLowerCase()} (${names.join(', ')}) and summarize their status and next admin actions.`
                      );
                    }}
                  >
                    <Sparkles size={13} /> Ask AI
                  </Button>
                )}
                {canModifyTable && onBulkUpdate && table === 'students' && (
                  <>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        onBulkUpdate(table, selectedIds, { payment: 'Paid', paymentDate: todayISO() });
                        setSelectedIds([]);
                      }}
                    >
                      Mark Paid
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        onBulkUpdate(table, selectedIds, { status: 'Paused' });
                        setSelectedIds([]);
                      }}
                    >
                      Pause
                    </Button>
                  </>
                )}
                {canModifyTable && onBulkUpdate && table === 'demos' && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      onBulkUpdate(table, selectedIds, { status: 'Done' });
                      setSelectedIds([]);
                    }}
                  >
                    Mark Done
                  </Button>
                )}
                {canModifyTable && onBulkUpdate && table === 'leads' && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      onBulkUpdate(table, selectedIds, { status: 'Contacted' });
                      setSelectedIds([]);
                    }}
                  >
                    Mark Contacted
                  </Button>
                )}
                <span className="inline-flex flex-wrap items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      exportRows(table, rows.filter((r) => selectedIds.includes(r.id)))
                    }
                  >
                    <ArrowDownToLine size={13} /> XLSX
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      exportRows(table, rows.filter((r) => selectedIds.includes(r.id)), 'csv')
                    }
                  >
                    CSV
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      exportRows(table, rows.filter((r) => selectedIds.includes(r.id)), 'pdf')
                    }
                  >
                    Print / PDF
                  </Button>
                  {['students','demos','teachers'].includes(table) && (
                    <Button size="sm" variant="secondary" onClick={copySelectedAsList}>
                      <Copy size={13} /> Copy selected ({selectedIds.length})
                    </Button>
                  )}
                </span>
                {onSendWhatsApp && (can ? can('messaging') : canEdit) && ['students', 'demos', 'leads', 'intake', 'teachers'].includes(table) && (
                  <Button
                    size="sm"
                    variant="soft"
                    onClick={() => {
                      const sel = rows.filter((r) => selectedIds.includes(r.id));
                      const kind =
                        table === 'teachers'
                          ? 'Teacher update'
                          : table === 'demos'
                            ? 'Demo/ class reminder'
                            : 'Academy update';
                      onSendWhatsApp(
                        sel,
                        (t) =>
                          `Assalamu Alaikum ${t.name},\n\nGreetings from SYB Hedayat Academy — ${kind}: please confirm today's class/demo timing and details with the academy desk. If you have any questions, reply here.\n\n— SYB Hedayat Academy Desk`,
                        { onDone: () => setSelectedIds([]) }
                      );
                    }}
                  >
                    <MessageCircle size={13} /> WhatsApp selected
                  </Button>
                )}
                {table !== 'users' && canDeleteInTable && (
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => setConfirmBulkDelete(true)}
                  >
                    <Trash2 size={13} /> Delete selected ({selectedIds.length})
                  </Button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="text-xs font-semibold text-muted hover:text-ink"
                >
                  Clear
                </button>
              </div>
            </div>
          )}

          {/* Empty State */}
          {pagedRows.length === 0 ? (
            <EmptyState
              icon={Icon}
              title={`No ${cfg.title.toLowerCase()} found`}
              sub={
                table === 'demos' && activeDemoDateFilter
                  ? `No ${activeDemoDateFilter.toLowerCase()} demos match your filters.`
                  : rows.length
                  ? 'Try adjusting your search or filters.'
                  : 'Add your first item or import a spreadsheet.'
              }
              action={
                !rows.length && canModifyTable ? (
                  <Button
                    variant="primary"
                    onClick={() =>
                      setModal(table === 'users' ? { type: 'invite' } : { type: 'record', table })
                    }
                  >
                    <Plus size={14} /> Add {cfg.singular}
                  </Button>
                ) : null
              }
            />
          ) : (
            <>
              {/* Use full record cards until the content area can fit the table comfortably. */}
              <div className="divide-y divide-line xl:hidden">
                {pagedRows.map((row) => {
                  const name = row.name || row.person || row.id;
                  const active = selectedRow?.id === row.id;
                  return (
                    <div
                      key={row.id}
                      onClick={() => { if (!readOnly) setSelected(row); }}
                      className={`${readOnly ? 'cursor-default' : 'cursor-pointer'} space-y-2 p-4 transition ${
                        active ? 'bg-mint/40' : 'hover:bg-pale/60'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 flex-1 items-start gap-2.5">
                          {!readOnly && (
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(row.id)}
                              onChange={() => toggleOne(row.id)}
                              onClick={(e) => e.stopPropagation()}
                              aria-label={`Select ${name}`}
                              className="mt-1 size-4 shrink-0 accent-brand"
                            />
                          )}
                          <div className="grid size-8 shrink-0 place-items-center rounded-full bg-mint text-xs font-bold text-brand">
                            {String(name)[0]?.toUpperCase()}
                          </div>
                          <div className="min-w-0 flex-1">
                            <b className="block break-words text-sm font-bold text-ink">
                              {['students', 'demos', 'teachers'].includes(table) ? (
                                <EntityHover kind={table === 'teachers' ? 'teacher' : table === 'demos' ? 'demo' : 'student'} name={name} studentId={table === 'students' ? row.id : undefined} demoId={table === 'demos' ? row.id : undefined} teacherId={table === 'teachers' ? row.id : undefined} data={data} onOpen={(rec) => setSelected(rec)}>
                                  {name}
                                </EntityHover>
                              ) : (
                                name
                              )}
                            </b>
                            {table === 'students' && row.status === 'Enrolled' && (row.payment === 'Due' || !row.teacher || !row.time) ? (
                              <small className="block text-[11px] font-semibold text-gold">Needs check</small>
                            ) : null}
                            {table === 'teachers' && (
                              <small className="block break-words text-[11px] text-muted">
                                {typeof row._studentsCount === 'number' ? row._studentsCount : 0} student{(row._studentsCount || 0) === 1 ? '' : 's'} · {typeof row._classesCount === 'number' ? row._classesCount : 0} weekly class{(row._classesCount || 0) === 1 ? '' : 'es'}
                              </small>
                            )}
                            {(table === 'demos' || table === 'students') && row.age ? (
                              <small className="block text-[11px] text-muted">{String(row.age).trim()} years old</small>
                            ) : null}
                          </div>
                        </div>
                        <Badge status={row.status || row.studentMark || 'Active'}>
                          {row.status || row.studentMark || 'Active'}
                        </Badge>
                      </div>
                      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 rounded-lg bg-pale/70 px-3 py-2 text-xs text-muted sm:grid-cols-3 lg:grid-cols-4">
                        {row.course ? <div className="min-w-0 break-words"><span className="font-semibold text-ink/70">Course: </span>{row.course}</div> : null}
                        {(row.teacher || row.backup1) ? <div className="min-w-0 break-words"><span className="font-semibold text-ink/70">Teacher: </span>{row.teacher || row.backup1}</div> : null}
                        {table === 'teachers' && row.subjects ? <div className="min-w-0 break-words"><span className="font-semibold text-ink/70">Subjects: </span>{row.subjects}</div> : null}
                        {table === 'teachers' && row.languages ? <div className="min-w-0 break-words"><span className="font-semibold text-ink/70">Languages: </span>{row.languages}</div> : null}
                        {table === 'teachers' && row.zoom ? (
                          <div className="min-w-0 break-all" onClick={(e) => e.stopPropagation()}>
                            <span className="font-semibold text-ink/70">Zoom: </span>
                            <CopyChip value={row.zoom} />
                          </div>
                        ) : null}
                        {row.plan ? (
                          <div className="flex min-w-0 flex-wrap items-center gap-1.5 break-words">
                            <span className="font-semibold text-ink/70">Plan: </span>
                            {row.plan}
                            {table === 'demos' && <FeePlanBadge record={row} onClick={openFeeInfo} />}
                          </div>
                        ) : null}
                        {table === 'students' && (row.payment || row.fee || row.paymentAmount) ? (
                          <div className="flex min-w-0 flex-wrap items-center gap-1.5 break-words">
                            <span className="font-semibold text-ink/70">Payment: </span>
                            {[row.payment || '', ...moneySummaryParts(row)].filter(Boolean).join(' · ')}
                            <FeePlanBadge record={row} onClick={openFeeInfo} />
                            <PaymentLinkButton record={row} onOpen={openProof} />
                          </div>
                        ) : null}
                        {table === 'intake' && (row.payment || getPaymentLink(row)) ? (
                          <div className="flex min-w-0 flex-wrap items-center gap-1.5 break-words">
                            <span className="font-semibold text-ink/70">Payment: </span>
                            {row.payment || 'Pending'}
                            <FeePlanBadge record={row} onClick={openFeeInfo} />
                            <PaymentLinkButton record={row} onOpen={openProof} />
                          </div>
                        ) : null}
                        {table === 'demos' && getPaymentLink(row) ? (
                          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-ink/70">Payment link: </span>
                            <PaymentLinkButton record={row} onOpen={openProof} />
                          </div>
                        ) : null}
                        {row.joined ? <div className="min-w-0 break-words"><span className="font-semibold text-ink/70">Joined: </span>{prettyDate(row.joined)}</div> : null}
                        {row.created ? <div className="min-w-0 break-words"><span className="font-semibold text-ink/70">Created: </span>{prettyDate(row.created)}</div> : null}
                        {row.date ? <div className="min-w-0 break-words"><span className="font-semibold text-ink/70">Date: </span>{prettyDate(row.date)}</div> : null}
                        {row.time ? <div><TimeTag t={row.time} compact /></div> : null}
                        {(row.whatsapp || row.contact) ? (
                          <div className="min-w-0 break-all" onClick={(e) => e.stopPropagation()}>
                            <span className="font-semibold text-ink/70">Phone: </span>
                            <CopyChip value={row.whatsapp || row.contact} />
                          </div>
                        ) : null}
                        {row.email ? (
                          <div className="min-w-0 break-all" onClick={(e) => e.stopPropagation()}>
                            <span className="font-semibold text-ink/70">Email: </span>
                            <CopyChip value={row.email} />
                          </div>
                        ) : null}
                        {table === 'demos' && row.response1 ? <div className="min-w-0 break-words"><span className="font-semibold text-ink/70">Response: </span>{row.response1}</div> : null}
                        {table === 'demos' && row.teacherPreference ? <div className="min-w-0 break-words"><span className="font-semibold text-ink/70">Preference: </span>{row.teacherPreference}</div> : null}
                        {table === 'demos' && row.backup2 ? <div className="min-w-0 break-words"><span className="font-semibold text-ink/70">Teacher 2: </span>{row.backup2}</div> : null}
                        {table === 'leads' && row.source ? <div className="min-w-0 break-words"><span className="font-semibold text-ink/70">Source: </span>{row.source}</div> : null}
                        {table === 'sessions' && (row.studentMark || row.teacherMark) ? (
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {row.studentMark ? <Badge status={row.studentMark}>Student: {row.studentMark}</Badge> : null}
                            {row.teacherMark ? <Badge status={row.teacherMark}>Teacher: {row.teacherMark}</Badge> : null}
                          </div>
                        ) : null}
                        {table !== 'teachers' && row.zoom ? (
                          <div className="min-w-0 break-all" onClick={(e) => e.stopPropagation()}>
                            <span className="font-semibold text-ink/70">Zoom: </span>
                            <CopyChip value={row.zoom} />
                          </div>
                        ) : null}
                        {table === 'zoom' && row.meeting ? (
                          <div className="min-w-0 break-all" onClick={(e) => e.stopPropagation()}>
                            <span className="font-semibold text-ink/70">Meeting: </span>
                            <CopyChip value={row.meeting} />
                          </div>
                        ) : null}
                        {table === 'zoom' && row.type ? <div className="min-w-0 break-words"><span className="font-semibold text-ink/70">Type: </span>{row.type}</div> : null}
                        {table === 'users' && row.role ? <div className="min-w-0 break-words"><span className="font-semibold text-ink/70">Role: </span>{row.role}</div> : null}
                        {row.needsAttention ? <div className="min-w-0 break-words font-medium text-gold">{row.needsAttention}</div> : null}
                        <div className="pt-1">
                          <Button size="sm" variant="secondary" onClick={(e)=>{e.stopPropagation(); copyRowInfo(row);}}>
                            {copiedRowId===row.id ? <><Check size={12}/> Copied</> : <><Copy size={12}/> Copy details</>}
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Wide desktop table — fixed layout with explicit column
                  widths, cells wrap; nothing scrolls sideways or is cut */}
              <div className="hidden overflow-hidden xl:block">
                <table className="w-full table-fixed border-collapse text-left text-xs">
                  <colgroup>
                    {(TABLE_COL_WIDTHS[table] || []).map((pct, i) => (
                      <col key={i} style={{ width: `${pct}%` }} />
                    ))}
                  </colgroup>
                  <thead>
                    <tr className="border-b border-brand/15 bg-mint/55 text-[11px] font-bold uppercase tracking-wider text-brand/90">
                      <th className="px-4 py-3 align-middle">
                        <input
                          type="checkbox"
                          checked={allOnPageSelected}
                          onChange={toggleAllOnPage}
                          disabled={readOnly}
                          className="size-3.5 accent-brand"
                        />
                      </th>
                      <SortableTh
                        label={
                          table === 'demos' || table === 'sessions'
                            ? 'STUDENT'
                            : cfg.singular.toUpperCase()
                        }
                        sortKey={sortCfg.primarySortKey}
                        sort={sort}
                        onSort={handleHeaderSort}
                        className="px-3 py-3"
                      />
                      {sortCfg.columns.map((col) => (
                        <SortableTh
                          key={col.key}
                          label={col.label}
                          sortKey={col.sortKey}
                          defaultDir={col.defaultDir || 'asc'}
                          sort={sort}
                          onSort={handleHeaderSort}
                          className="px-3 py-3"
                        />
                      ))}
                      <th className="px-3 py-3 align-middle text-right text-[11px] font-bold uppercase tracking-wider text-brand/90">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {pagedRows.map((row) => {
                      const name = row.name || row.person || row.id;
                      const active = selectedRow?.id === row.id;
                      return (
                        <tr
                          key={row.id}
                          onClick={() => { if (!readOnly) setSelected(row); }}
                          className={`${readOnly ? 'cursor-default' : 'cursor-pointer'} transition ${
                            active ? 'bg-mint/45' : 'hover:bg-pale/60'
                          }`}
                        >
                          <td className="px-4 py-3 align-middle" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(row.id)}
                              onChange={() => toggleOne(row.id)}
                              disabled={readOnly}
                              className="size-3.5 accent-brand"
                            />
                          </td>
                          <td className="max-w-0 px-3 py-3 align-middle">
                            <div className="flex min-w-0 items-center gap-2.5">
                              <div className="grid size-7 shrink-0 place-items-center rounded-full bg-mint text-xs font-bold text-brand">
                                {String(name)[0]?.toUpperCase()}
                              </div>
                              <div className="min-w-0">
                                <b className="block break-words font-semibold text-ink">
                                  {['students', 'demos', 'teachers'].includes(table) ? (
                                    <EntityHover kind={table === 'teachers' ? 'teacher' : table === 'demos' ? 'demo' : 'student'} name={name} studentId={table === 'students' ? row.id : undefined} demoId={table === 'demos' ? row.id : undefined} teacherId={table === 'teachers' ? row.id : undefined} data={data} onOpen={(rec) => setSelected(rec)}>
                                      {name}
                                    </EntityHover>
                                  ) : (
                                    name
                                  )}
                                </b>
                                {table === 'teachers' ? (
                                  <small className="block text-[10px] text-muted">
                                    {typeof row._studentsCount === 'number' ? row._studentsCount : 0} student{(row._studentsCount || 0) === 1 ? '' : 's'} · {typeof row._classesCount === 'number' ? row._classesCount : 0} weekly class{(row._classesCount || 0) === 1 ? '' : 'es'}
                                  </small>
                                ) : table === 'students' && row.status === 'Enrolled' && (row.payment === 'Due' || !row.teacher || !row.time) ? (
                                  <small className="block text-[10px] font-semibold text-gold">Needs check</small>
                                ) : (table === 'demos' || table === 'students') && row.age ? (
                                  <small className="block text-[10px] text-muted">{String(row.age).trim()} years old</small>
                                ) : null}
                              </div>
                            </div>
                          </td>
                          {renderCells(row).map((cell, ci) => (
                            <td key={ci} className="max-w-0 px-3 py-3 align-middle text-ink/85">
                              {cell}
                            </td>
                          ))}
                          <td className="px-3 py-3 text-right align-middle" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center justify-end gap-1">
                              {table === 'demos' && canModifyTable && onQuickSave && (
                                <select
                                  aria-label={`Demo status for ${name}`}
                                  value={row.status || 'Scheduled'}
                                  onChange={(e) =>
                                    onQuickSave('demos', { ...row, status: e.target.value, _existing: row.id })
                                  }
                                  className="h-7 w-full max-w-full min-w-0 rounded-md border border-line bg-white px-1.5 text-[11px] font-semibold text-ink outline-0 hover:border-brand/40"
                                >
                                  {['Scheduled', 'Done', 'Successful', 'Unsuccessful', 'No show', 'Reschedule', 'Not joining', 'Cancelled'].map(
                                    (st) => (
                                      <option key={st} value={st}>
                                        {st}
                                      </option>
                                    )
                                  )}
                                </select>
                              )}
                              {table === 'demos' && canModifyTable && row.enrollment !== 'Enrolled' && onEnrollFromDemo && (
                                <button
                                  type="button"
                                  title="Enroll student from this demo"
                                  onClick={() => onEnrollFromDemo(row)}
                                  className="grid size-7 place-items-center rounded-lg border border-brand/20 bg-mint text-brand transition hover:bg-brand hover:text-white"
                                >
                                  <GraduationCap size={13} />
                                </button>
                              )}
                              {table === 'leads' && canModifyTable && row.status !== 'Converted' && onConvertLeadToDemo && (
                                <button
                                  type="button"
                                  title="Book demo from this lead"
                                  onClick={() => onConvertLeadToDemo(row)}
                                  className="grid size-7 place-items-center rounded-lg border border-brand/20 bg-mint text-brand transition hover:bg-brand hover:text-white"
                                >
                                  <Video size={13} />
                                </button>
                              )}
                              {table === 'students' && onOpenStudentCalendar && (
                                <button
                                  type="button"
                                  title="Open student attendance calendar"
                                  onClick={() => onOpenStudentCalendar(row)}
                                  className="grid size-7 place-items-center rounded-lg border border-line bg-white text-muted transition hover:border-brand/30 hover:text-brand"
                                >
                                  <CalendarDays size={13} />
                                </button>
                              )}
                              {table === 'teachers' && go && (
                                <button
                                  type="button"
                                  title="View teacher payouts"
                                  onClick={() => go('Teacher Payouts')}
                                  className="grid size-7 place-items-center rounded-lg border border-line bg-white text-muted transition hover:border-brand/30 hover:text-brand"
                                >
                                  <Wallet size={13} />
                                </button>
                              )}
                              <button
                                type="button"
                                title="Copy full details — ready to paste"
                                aria-label={`Copy full details for ${name}`}
                                onClick={() => copyRowInfo(row)}
                                className={`grid size-7 place-items-center rounded-lg border transition ${copiedRowId===row.id ? 'border-brand bg-mint text-brand' : 'border-line bg-white text-muted hover:border-brand/30 hover:text-brand'}`}
                              >
                                {copiedRowId===row.id ? <Check size={12}/> : <Copy size={12}/>}
                              </button>
                              {whatsappHref(row.whatsapp || row.contact) && (
                                <a
                                  href={whatsappHref(row.whatsapp || row.contact)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title="Message on WhatsApp"
                                  className="grid size-7 place-items-center rounded-lg border border-line bg-white text-brand-2 transition hover:border-brand/30 hover:bg-mint/50 hover:text-brand"
                                >
                                  <ExternalLink size={12} />
                                </a>
                              )}
                              {canModifyTable && table !== 'users' && (
                                <button
                                  type="button"
                                  title={`Edit ${name}`}
                                  onClick={() => setModal({ type: 'record', table, record: row })}
                                  className="grid size-7 place-items-center rounded-lg border border-line bg-white text-muted transition hover:border-brand/30 hover:text-brand"
                                >
                                  <Edit3 size={12} />
                                </button>
                              )}
                              {!readOnly && (
                                <button
                                  type="button"
                                  onClick={() => setSelected(row)}
                                  className="grid size-7 place-items-center rounded-lg border-0 bg-transparent text-muted hover:bg-pale hover:text-ink"
                                  aria-label="View details"
                                >
                                  <MoreHorizontal size={16} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* Pagination Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 text-xs text-muted">
            <span className="flex flex-wrap items-center gap-2">
              <span>
                Showing <b className="text-ink">{pagedRows.length}</b> of{' '}
                <b className="text-ink">{visible.length}</b> matching ({rows.length} total)
              </span>
              <label className="inline-flex items-center gap-1.5">
                <span className="text-[11px] font-semibold text-muted">Per page</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value) || PAGE_SIZE);
                    setPageIndex(1);
                  }}
                  aria-label="Rows per page"
                  className="h-7 rounded-md border border-line bg-white px-1.5 text-[11px] font-semibold text-ink outline-0 focus:border-brand-2 focus:ring-2 focus:ring-mint"
                >
                  {[10, 25, 50, 100].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPageIndex((p) => Math.max(1, p - 1))}
                className="grid size-7 place-items-center rounded-lg border border-line bg-white text-ink hover:bg-pale disabled:opacity-40"
                aria-label="Previous page"
              >
                <ChevronLeft size={14} />
              </button>
              <span className="rounded-lg border border-brand/20 bg-mint px-2.5 py-1 text-[11px] font-bold text-brand">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPageIndex((p) => Math.min(totalPages, p + 1))}
                className="grid size-7 place-items-center rounded-lg border border-line bg-white text-ink hover:bg-pale disabled:opacity-40"
                aria-label="Next page"
              >
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </Card>

        {confirmBulkDelete && (
          <ModalShell
            eyebrow="CONFIRM DELETE"
            title={`Delete ${selectedIds.length} selected item${selectedIds.length === 1 ? '' : 's'}?`}
            sub="This action applies immediately — you can restore it with Undo."
            onClose={() => setConfirmBulkDelete(false)}
            footer={
              <>
                <Button variant="secondary" onClick={() => setConfirmBulkDelete(false)}>
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  onClick={() => {
                    onBulkDelete(table, selectedIds);
                    setSelectedIds([]);
                    setConfirmBulkDelete(false);
                  }}
                >
                  <Trash2 size={14} /> Delete {selectedIds.length} item{selectedIds.length === 1 ? '' : 's'}
                </Button>
              </>
            }
          >
            <p className="text-xs leading-relaxed text-muted">
              Selected {cfg.singular.toLowerCase()}s will be permanently removed and will also disappear
              from all linked views (schedule, attendance, tasks). If this was a mistake, press Undo in the toast.
            </p>
          </ModalShell>
        )}

        {feeInfoRow && (
          <FeeInfoModal
            record={feeInfoRow}
            onClose={() => setFeeInfoRow(null)}
            onOpenScreenshot={(url) => openProof(url, feeInfoRow)}
            onOpenRecord={
              readOnly
                ? undefined
                : () => {
                    const row = feeInfoRow;
                    setFeeInfoRow(null);
                    setSelected(row);
                  }
            }
          />
        )}

        {proofView && (
          <PaymentProofModal
            url={proofView.url}
            title={proofView.title}
            onClose={() => setProofView(null)}
          />
        )}

        {selectedRow && (
          <RecordDetail
            table={table}
            row={selectedRow}
            data={data}
            go={go}
            setModal={setModal}
            onDelete={onDelete}
            onRemoveMember={onRemoveMember}
            onEnrollFromDemo={onEnrollFromDemo}
            onConvertLeadToDemo={onConvertLeadToDemo}
            onQuickSessionMark={onQuickSessionMark}
            onMoveToFollowUp={onMoveToFollowUp}
            onConfirmPaymentAndEnroll={onConfirmPaymentAndEnroll}
            onOpenStudentCalendar={onOpenStudentCalendar}
            askPrompt={askPrompt}
            onClose={() => setSelected(null)}
            onCopyRecord={() => copyRowInfo(selectedRow)}
            recordPosition={selectedVisibleIndex >= 0 ? { index: selectedVisibleIndex, total: visible.length } : null}
            onNavigateRecord={(direction) => {
              const next = visible[selectedVisibleIndex + direction];
              if (next) setSelected(next);
            }}
          />
        )}
      </div>
    </div>
  );
}
