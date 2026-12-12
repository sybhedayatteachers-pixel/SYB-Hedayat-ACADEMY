import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Edit3,
  ExternalLink,
  FileUp,
  GraduationCap,
  MoreHorizontal,
  PhoneCall,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Video,
  Wallet,
} from 'lucide-react';
import { TABLES, fmtFee, normalize, prettyDate, todayISO, whatsappHref } from '../lib/constants.js';
import { sortItems, toggleSortState } from '../lib/sorting.js';
import { checkTeacherAvailability, getFollowUpPipeline } from '../lib/syncEngine.js';
import { usePermissions } from '../lib/permissions.js';
import { RecordDetail } from './RecordDetail.jsx';
import {
  Badge,
  Button,
  Card,
  CopyChip,
  EmptyState,
  PageHeader,
  SortControl,
  SortableTh,
  TimeTag,
} from './ui.jsx';

const PAGE_SIZE = 25;

function getTableSortConfig(table) {
  switch (table) {
    case 'intake':
      return {
        defaultSort: { key: 'joined', dir: 'desc' },
        primarySortKey: 'name',
        columns: [
          { key: 'route', label: 'ROUTE', sortKey: 'route' },
          { key: 'course', label: 'COURSE', sortKey: 'course' },
          { key: 'phone', label: 'PHONE / WHATSAPP', sortKey: 'phone' },
          { key: 'teacher', label: 'TEACHER', sortKey: 'teacher' },
          { key: 'payment', label: 'PAYMENT', sortKey: 'payment' },
          { key: 'stage', label: 'STAGE / FOLLOW-UP', sortKey: 'stage' },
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
          { key: 'dateTime', label: 'DATE & TIME', sortKey: 'dateTime', defaultDir: 'desc' },
          { key: 'phone', label: 'PHONE / WHATSAPP', sortKey: 'phone' },
          { key: 'preference', label: 'PREFERENCE', sortKey: 'preference' },
          { key: 'teacher1', label: 'TEACHER 1 / RESPONSE', sortKey: 'teacher1' },
          { key: 'teacher2', label: 'TEACHER 2', sortKey: 'teacher2' },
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
          { key: 'phone', label: 'Phone', type: 'text', getValue: (r) => r.whatsapp || r.contact },
          { key: 'preference', label: 'Preference', type: 'text', getValue: (r) => r.teacherPreference },
          { key: 'teacher1', label: 'Teacher 1', type: 'text', getValue: (r) => r.backup1 || r.teacher },
          { key: 'teacher2', label: 'Teacher 2', type: 'text', getValue: (r) => r.backup2 },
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
          { key: 'phone', label: 'PHONE / WHATSAPP', sortKey: 'phone' },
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
          { key: 'id', label: 'STAFF ID', sortKey: 'id' },
          { key: 'subjects', label: 'SUBJECTS', sortKey: 'subjects' },
          { key: 'zoom', label: 'ZOOM ACCOUNT', sortKey: 'zoom' },
          { key: 'status', label: 'STATUS', sortKey: 'status' },
        ],
        options: [
          { key: 'name', label: 'Teacher Name', type: 'text', getValue: (r) => r.name || r.id },
          { key: 'id', label: 'Staff ID', type: 'text', getValue: (r) => r.id },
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
          { key: 'id', label: 'ACCOUNT EMAIL', sortKey: 'id' },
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
}) {
  const cfg = TABLES[table];
  const { canEdit, canManageStaff, can, canEditTable } = usePermissions();
  const canModifyTable = table === 'users' ? canManageStaff : (canEditTable ? canEditTable(table) : canEdit);
  const canDeleteInTable = table === 'users' ? canManageStaff : (can ? can('deleteRecords') : canEdit);
  const canManageBackups = can ? can('manageBackups') : canEdit;
  const Icon = cfg.icon;
  const sortCfg = useMemo(() => getTableSortConfig(table), [table]);
  const [secondaryFilter, setSecondaryFilter] = useState('All');
  const [courseFilter, setCourseFilter] = useState('All');
  const [sort, setSort] = useState(() => getTableSortConfig(table).defaultSort);
  const [pageIndex, setPageIndex] = useState(1);
  const [selectedIds, setSelectedIds] = useState([]);

  useEffect(() => {
    setSecondaryFilter('All');
    setCourseFilter('All');
    setSort(getTableSortConfig(table).defaultSort);
    setPageIndex(1);
    setSelectedIds([]);
  }, [table]);

  useEffect(() => {
    setPageIndex(1);
  }, [query, filter, secondaryFilter, courseFilter, sort.key, sort.dir]);

  const filters = useMemo(
    () => [
      'All',
      ...(table === 'intake'
        ? ['Enrolled', 'Follow-up', 'Lead', 'Needs Attention']
        : table === 'students'
          ? ['Enrolled', 'Paused', 'Withdrawn']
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

  const secondaryOptions = useMemo(() => {
    if (table === 'students' || table === 'intake') {
      return ['All', 'Paid', 'Pending', 'Due', 'Free'];
    }
    if (table === 'demos' || table === 'leads' || table === 'sessions') {
      const teachers = [...new Set(rows.map((r) => r.teacher).filter(Boolean))].sort();
      return ['All', ...teachers];
    }
    if (table === 'zoom') {
      return ['All', 'Admin', 'Teacher', 'Student', 'Test'];
    }
    return [];
  }, [table, rows]);

  const courseOptions = useMemo(() => {
    if (!['students', 'demos', 'leads', 'intake'].includes(table)) return [];
    const list = [...new Set(rows.map((r) => String(r.course || '').trim()).filter(Boolean))].sort();
    return list.length ? ['All', ...list] : [];
  }, [table, rows]);

  const visible = useMemo(() => {
    const safeRows = Array.isArray(rows) ? rows.filter((r) => r && typeof r === 'object') : [];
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
        if (table === 'intake') {
          if (filter === 'Needs Attention') return Boolean(r.needsAttention);
          return String(r.rosterStatus || '').toLowerCase() === filter.toLowerCase();
        }
        if (table === 'demos') {
          const cat =
            r.viewCategory ||
            (r.status === 'Cancelled'
              ? 'Cancelled'
              : r.enrollment === 'Enrolled'
                ? 'Enrolled'
                : r.status === 'Scheduled'
                  ? 'Pending'
                  : 'Past');
          return cat.toLowerCase() === filter.toLowerCase();
        }
        const st = String(r.status || r.outcome || r.studentMark || '').toLowerCase();
        return st === filter.toLowerCase() || st.includes(filter.toLowerCase());
      })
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
  }, [rows, query, filter, secondaryFilter, courseFilter, table, sort, sortCfg.options]);

  const totalPages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const safePage = Math.min(pageIndex, totalPages);
  const pagedRows = useMemo(
    () => visible.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [visible, safePage]
  );

  const selectedRow = selected ? rows.find((r) => r.id === selected.id) : null;

  const allOnPageSelected =
    pagedRows.length > 0 && pagedRows.every((r) => selectedIds.includes(r.id));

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

  const renderCells = (row) => {
    if (table === 'intake') {
      return [
        <Badge key="rt" status={row.route === 'Demo' ? 'Scheduled' : 'Pending'}>
          {row.route || 'Demo'}
        </Badge>,
        <span key="crs" className="block max-w-[160px] truncate">
          {row.course || '—'}
        </span>,
        <CopyChip key="ph" value={row.whatsapp || row.contact} />,
        row.teacher || <span key="t" className="text-muted">Unassigned</span>,
        <Badge key="pay" status={row.payment || 'Pending'}>
          {row.payment || 'Pending'}
        </Badge>,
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
            <Badge status="Pending" className="max-w-[160px] truncate" title={row.needsAttention}>
              {row.needsAttention}
            </Badge>
          )}
        </div>,
      ];
    }
    if (table === 'students') {
      return [
        row.course || '—',
        row.teacher || 'Unassigned',
        <div key="ph" className="space-y-1">
          <CopyChip value={row.whatsapp || row.contact} />
          {row.email ? <CopyChip value={row.email} /> : null}
        </div>,
        prettyDate(row.joined),
        <div key="pay" className="flex items-center gap-2">
          <Badge status={row.payment || 'Pending'}>
            {row.payment || '—'}
          </Badge>
          {row.fee ? <span className="text-xs font-medium text-muted">{fmtFee(row.fee)}</span> : null}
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
        <CopyChip key="ph" value={row.whatsapp || row.contact} />,
        <span key="pref" className="block max-w-[150px] truncate text-muted" title={row.teacherPreference || ''}>
          {row.teacherPreference || '—'}
        </span>,
        <div key="t1" className="space-y-0.5">
          <div className="flex items-center gap-1.5">
            <span>{t1 || '—'}</span>
            {avail && !avail.available && (
              <Badge status="Conflict" className="px-1.5 py-0 text-[10px]">
                Conflict
              </Badge>
            )}
          </div>
          {row.response1 && (
            <span className="block text-[10px] text-muted">{row.response1}</span>
          )}
        </div>,
        row.backup2 || '—',
        <div key="st" className="flex flex-wrap items-center gap-1">
          <Badge status={row.status}>{row.status || 'Scheduled'}</Badge>
          {row.enrollment === 'Enrolled' && <Badge status="Enrolled">Enrolled</Badge>}
        </div>,
      ];
    }
    if (table === 'leads') {
      return [
        <span key="crs" className="block max-w-[180px] truncate">
          {row.course || '—'}
        </span>,
        <CopyChip key="ph" value={row.whatsapp || row.contact} />,
        row.source || '—',
        <Badge key="st" status={row.status}>
          {row.status || 'New'}
        </Badge>,
      ];
    }
    if (table === 'teachers') {
      return [
        row.id,
        row.subjects || '—',
        row.zoom || '—',
        <Badge key="st" status={row.status}>
          {row.status || 'Active'}
        </Badge>,
      ];
    }
    if (table === 'sessions') {
      return [
        prettyDate(row.date),
        <TimeTag key="tm" t={row.time} />,
        row.teacher || '—',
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
        row.meeting || '—',
        <Badge key="st" status={row.status}>
          {row.status || '—'}
        </Badge>,
      ];
    }
    return [
      row.email || '—',
      row.role || '—',
      <Badge key="st" status={row.status}>
        {row.status || 'Active'}
      </Badge>,
    ];
  };

  const studentFollowUpPipeline = useMemo(
    () => (table === 'students' ? getFollowUpPipeline(data) : null),
    [table, data]
  );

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
        action={
          <>
            <Button
              variant="soft"
              onClick={() =>
                askPrompt(
                  `Review ${cfg.title.toLowerCase()} and highlight pending admin tasks such as fees due, follow-ups, or missing timings.`
                )
              }
            >
              <Sparkles size={14} /> Ask Assistant
            </Button>
            {table !== 'users' && (
              <>
                <Button variant="secondary" onClick={() => exportTable(table)}>
                  <ArrowDownToLine size={14} /> Export
                </Button>
                {canManageBackups && (
                  <Button variant="secondary" onClick={() => fileRef.current?.click()}>
                    <FileUp size={14} /> Import
                  </Button>
                )}
              </>
            )}
            {canModifyTable && (
              <Button
                variant="primary"
                onClick={() =>
                  setModal(table === 'users' ? { type: 'invite' } : { type: 'record', table })
                }
              >
                <Plus size={15} />{' '}
                {table === 'users'
                  ? 'Invite user'
                  : table === 'demos'
                    ? 'Book Demo'
                    : `Add ${cfg.singular}`}
              </Button>
            )}
          </>
        }
      />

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

      <div
        className={`grid items-start gap-4 ${
          selectedRow ? 'grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px]' : 'grid-cols-1'
        }`}
      >
        <Card className="min-w-0 overflow-hidden">
          {/* Filter + Search Bar */}
          <div className="flex flex-col gap-3 border-b border-line px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-1">
              {filters.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilter(f)}
                  className={`whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                    filter === f
                      ? 'bg-mint text-brand'
                      : 'text-muted hover:bg-pale hover:text-ink'
                  }`}
                >
                  {f}
                  {f === 'All' && (
                    <span className="ml-1.5 text-muted">
                      ({table === 'students' ? rows.filter((r) => r.status !== 'Follow-up').length : rows.length})
                    </span>
                  )}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {secondaryOptions.length > 0 && (
                <select
                  value={secondaryFilter}
                  onChange={(e) => setSecondaryFilter(e.target.value)}
                  className="h-8 rounded-lg border border-line bg-white px-2.5 text-xs font-medium text-ink outline-0 focus:border-brand-2"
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
                  className="h-8 max-w-[160px] rounded-lg border border-line bg-white px-2.5 text-xs font-medium text-ink outline-0 focus:border-brand-2"
                >
                  {courseOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt === 'All' ? 'All courses' : opt}
                    </option>
                  ))}
                </select>
              )}

              <SortControl options={sortCfg.options} sort={sort} onChange={setSort} />

              <div className="flex h-8 flex-1 items-center gap-1.5 rounded-lg border border-line bg-pale px-2.5 sm:flex-none">
                <Search size={14} className="text-muted" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={`Search ${cfg.title.toLowerCase()}…`}
                  className="w-full border-0 bg-transparent text-xs text-ink outline-0 placeholder:text-muted sm:w-44"
                />
              </div>
            </div>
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
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    exportRows(
                      table,
                      rows.filter((r) => selectedIds.includes(r.id))
                    )
                  }
                >
                  <ArrowDownToLine size={13} /> Export selected
                </Button>
                {table !== 'users' && canDeleteInTable && (
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => {
                      onBulkDelete(table, selectedIds);
                      setSelectedIds([]);
                    }}
                  >
                    <Trash2 size={13} /> Delete selected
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
                rows.length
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
              {/* Mobile Cards */}
              <div className="divide-y divide-line md:hidden">
                {pagedRows.map((row) => {
                  const name = row.name || row.person || row.id;
                  const active = selectedRow?.id === row.id;
                  return (
                    <div
                      key={row.id}
                      onClick={() => setSelected(row)}
                      className={`cursor-pointer space-y-2 p-4 transition ${
                        active ? 'bg-mint/40' : 'hover:bg-pale/60'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div className="grid size-8 shrink-0 place-items-center rounded-full bg-mint text-xs font-bold text-brand">
                            {String(name)[0]?.toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <b className="block truncate text-sm font-bold text-ink">{name}</b>
                            <small className="text-[11px] text-muted">{row.id}</small>
                          </div>
                        </div>
                        <Badge status={row.status || row.studentMark || 'Active'}>
                          {row.status || row.studentMark || 'Active'}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                        {row.course && <span>{row.course}</span>}
                        {row.teacher && <span>Teacher: {row.teacher}</span>}
                        {table === 'students' && (row.payment || row.fee) && (
                          <span>
                            {row.payment || '—'}
                            {row.fee ? ` · ${fmtFee(row.fee)}` : ''}
                          </span>
                        )}
                        {row.date && <span>{prettyDate(row.date)}</span>}
                        {row.time && <TimeTag t={row.time} compact />}
                        {row.contact && <span>{row.contact}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-brand/15 bg-mint/55 text-[11px] font-bold uppercase tracking-wider text-brand/90">
                      <th className="w-10 px-4 py-3">
                        <input
                          type="checkbox"
                          checked={allOnPageSelected}
                          onChange={toggleAllOnPage}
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
                      <th className="w-10 px-3 py-3" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {pagedRows.map((row) => {
                      const name = row.name || row.person || row.id;
                      const active = selectedRow?.id === row.id;
                      return (
                        <tr
                          key={row.id}
                          onClick={() => setSelected(row)}
                          className={`cursor-pointer transition ${
                            active ? 'bg-mint/45' : 'hover:bg-pale/60'
                          }`}
                        >
                          <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(row.id)}
                              onChange={() => toggleOne(row.id)}
                              className="size-3.5 accent-brand"
                            />
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex items-center gap-2.5">
                              <div className="grid size-7 shrink-0 place-items-center rounded-full bg-mint text-xs font-bold text-brand">
                                {String(name)[0]?.toUpperCase()}
                              </div>
                              <div className="min-w-0">
                                <b className="block max-w-[165px] truncate font-semibold text-ink">
                                  {name}
                                </b>
                                <small className="block text-[10px] text-muted">
                                  {row.id}
                                  {row.roll ? ` · ${row.roll}` : ''}
                                  {table === 'students' && row.status === 'Enrolled' && (row.payment === 'Due' || !row.teacher || !row.time) ? ' · Needs check' : ''}
                                </small>
                              </div>
                            </div>
                          </td>
                          {renderCells(row).map((cell, ci) => (
                            <td key={ci} className="whitespace-nowrap px-3 py-3 text-ink/85">
                              {cell}
                            </td>
                          ))}
                          <td className="px-3 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                            <div className="inline-flex items-center justify-end gap-1">
                              {table === 'demos' && canModifyTable && onQuickSave && (
                                <select
                                  aria-label={`Demo status for ${name}`}
                                  value={row.status || 'Scheduled'}
                                  onChange={(e) =>
                                    onQuickSave('demos', { ...row, status: e.target.value, _existing: row.id })
                                  }
                                  className="h-7 rounded-md border border-line bg-white px-1.5 text-[11px] font-semibold text-ink outline-0 hover:border-brand/40"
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
                              <button
                                type="button"
                                onClick={() => setSelected(row)}
                                className="grid size-7 place-items-center rounded-lg border-0 bg-transparent text-muted hover:bg-pale hover:text-ink"
                                aria-label="View details"
                              >
                                <MoreHorizontal size={16} />
                              </button>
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
            <span>
              Showing <b className="text-ink">{pagedRows.length}</b> of{' '}
              <b className="text-ink">{visible.length}</b> matching ({rows.length} total)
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
          />
        )}
      </div>
    </div>
  );
}
