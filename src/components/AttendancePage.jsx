import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  CalendarPlus,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Copy,
  CircleHelp,
  ExternalLink,
  ListChecks,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { normalize, prettyDate, shiftDate, todayISO } from '../lib/constants.js';
import { sortItems, toggleSortState } from '../lib/sorting.js';
import {
  findStudentFor,
  getAllCoverupOverview,
  getDaySessions,
  getOverdueSessions,
  getSessionQuotaBlock,
  getStudentCoverupLedger,
  getStudentQuotaStatus,
  getStudentSummary,
  getTeacherSummary,
  isSessionConducted,
  isCoverupEligible,
  isSessionDue,
  sessionStudentName,
} from '../lib/syncEngine.js';
import { Badge, Button, Card, EmptyState, PageHeader, SortControl, SortableTh, TimeTag } from './ui.jsx';
import { MarkButtons } from '../attendance/MarkButtons.jsx';
import { canConfirm, combinedState } from '../attendance/helpers.js';
import { EntityHover } from './EntityHover.jsx';
import { KindTag } from './KindTag.jsx';
import { usePermissions } from '../lib/permissions.js';
import { buildAttendanceDetailsMessage, copyTextToClipboard } from '../lib/shareMessages.js';

const ATTENDANCE_SORTS = {
  Day: [
    { key: 'time', label: 'Time', type: 'time', getValue: (r) => r.time },
    { key: 'student', label: 'Student', type: 'text', getValue: (r) => sessionStudentName(r) },
    { key: 'teacher', label: 'Teacher', type: 'text', getValue: (r) => r.teacher },
    { key: 'studentMark', label: 'Student Attendance', type: 'text', getValue: (r) => r.studentMark || 'Pending' },
    { key: 'teacherMark', label: 'Teacher Attendance', type: 'text', getValue: (r) => r.teacherMark || 'Pending' },
    { key: 'reviewed', label: 'Confirmed', type: 'boolean', defaultDir: 'desc', getValue: (r) => Boolean(r.reviewed) },
    { key: 'status', label: 'Status', type: 'text', getValue: (r) => (r.template ? 'Scheduled' : combinedState(r)) },
  ],
  Overdue: [
    {
      key: 'date',
      label: 'Date',
      type: 'date',
      defaultDir: 'desc',
      getValue: (r) => r.date,
      tieBreakers: [{ type: 'time', getValue: (r) => r.time, dir: 'asc' }],
    },
    { key: 'student', label: 'Student', type: 'text', getValue: (r) => sessionStudentName(r) },
    { key: 'teacher', label: 'Teacher', type: 'text', getValue: (r) => r.teacher },
    { key: 'studentMark', label: 'Student Attendance', type: 'text', getValue: (r) => r.studentMark || 'Pending' },
    { key: 'teacherMark', label: 'Teacher Attendance', type: 'text', getValue: (r) => r.teacherMark || 'Pending' },
  ],
  Students: [
    { key: 'name', label: 'Student', type: 'text', getValue: (x) => x.student.name },
    { key: 'teacher', label: 'Teacher', type: 'text', getValue: (x) => x.student.teacher },
    { key: 'status', label: 'Status', type: 'text', getValue: (x) => x.student.status },
    { key: 'present', label: 'Present', type: 'number', defaultDir: 'desc', getValue: (x) => x.summary.present },
    { key: 'absent', label: 'Absent', type: 'number', defaultDir: 'desc', getValue: (x) => x.summary.absent },
    { key: 'excused', label: 'Excused', type: 'number', defaultDir: 'desc', getValue: (x) => x.summary.excused },
    { key: 'pending', label: 'Pending', type: 'number', defaultDir: 'desc', getValue: (x) => x.summary.pendingCount },
    { key: 'rate', label: 'Attendance Rate', type: 'number', defaultDir: 'desc', getValue: (x) => x.summary.attendanceRate },
  ],
  Teachers: [
    { key: 'name', label: 'Teacher', type: 'text', getValue: (x) => x.teacher.name },
    { key: 'status', label: 'Status', type: 'text', getValue: (x) => x.teacher.status },
    { key: 'students', label: 'Students', type: 'number', defaultDir: 'desc', getValue: (x) => x.summary.students.length },
    { key: 'slots', label: 'Weekly Classes', type: 'number', defaultDir: 'desc', getValue: (x) => x.summary.slots.length },
    { key: 'held', label: 'Conducted (Payable)', type: 'number', defaultDir: 'desc', getValue: (x) => x.summary.conductedCount },
    { key: 'demos', label: 'Demos (Unpaid)', type: 'number', defaultDir: 'desc', getValue: (x) => x.summary.demosConducted },
    { key: 'punctuality', label: 'Punctuality %', type: 'number', defaultDir: 'desc', getValue: (x) => x.summary.punctualityRate ?? -1 },
    { key: 'pending', label: 'Pending', type: 'number', defaultDir: 'desc', getValue: (x) => x.summary.pendingCount },
    { key: 'today', label: "Today's Classes", type: 'number', defaultDir: 'desc', getValue: (x) => x.summary.todaySessions.length },
  ],
};

export function AttendancePage({
  data,
  initialDate,
  initialView = '',
  go,
  onMark,
  onToggleReviewed,
  onToggleConducted,
  onMarkAllPresent,
  onCreateDay,
  onOpenStudentCalendar,
  onOpenQuickView,
  setModal,
  askPrompt,
  onNotify,
}) {
  const { canEdit, can } = usePermissions();
  const canAttendance = can ? can('attendance') : canEdit;
  const today = todayISO();
  const loadAttendanceView = () => {
    try {
      const raw = localStorage.getItem('syb_attendance_view');
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  };
  const savedAttView = loadAttendanceView();
  const [date, setDate] = useState(initialDate || savedAttView.date || today);
  const [view, setView] = useState(initialView || savedAttView.view || 'Day');
  const [search, setSearch] = useState(savedAttView.search || '');
  const [teacherFilter, setTeacherFilter] = useState(savedAttView.teacherFilter || 'All');
  const [confirmMarkAll, setConfirmMarkAll] = useState(false);
  const [copiedSessionId, setCopiedSessionId] = useState('');
  const copyAttendanceDetails = async (row) => {
    const copied = await copyTextToClipboard(buildAttendanceDetailsMessage(row, sessionStudentName(row)));
    setCopiedSessionId(copied ? row.id : '');
    onNotify?.(copied ? 'Attendance details copied — ready to paste.' : 'Could not copy attendance details. Please try again.');
    window.setTimeout(() => setCopiedSessionId(''), 1600);
  };
  React.useEffect(() => {
    try {
      localStorage.setItem('syb_attendance_view', JSON.stringify({ date, view, search, teacherFilter }));
    } catch {
      // localStorage may be unavailable
    }
  }, [date, view, search, teacherFilter]);
  const [sortsByView, setSortsByView] = useState({
    Day: { key: 'time', dir: 'asc' },
    Overdue: { key: 'date', dir: 'desc' },
    Students: { key: 'name', dir: 'asc' },
    Teachers: { key: 'name', dir: 'asc' },
  });

  const activeSort = sortsByView[view];
  const activeSortOptions = ATTENDANCE_SORTS[view] || [];
  const updateActiveSort = (next) =>
    setSortsByView((prev) => ({ ...prev, [view]: next }));
  const handleHeaderSort = (key, defaultDir = 'asc') =>
    setSortsByView((prev) => ({
      ...prev,
      [view]: toggleSortState(prev[view], key, defaultDir),
    }));

  React.useEffect(() => {
    if (initialDate) setDate(initialDate);
  }, [initialDate]);

  React.useEffect(() => {
    if (initialView && ['Day', 'Week', 'Overdue', 'Coverups', 'Students', 'Teachers'].includes(initialView)) {
      setView(initialView);
    }
  }, [initialView]);

  const teacherOptions = useMemo(() => {
    const set = new Set((data.teachers || []).map((t) => t.name).filter(Boolean));
    for (const s of data.sessions || []) if (s.teacher) set.add(s.teacher);
    return ['All', ...Array.from(set).sort()];
  }, [data.teachers, data.sessions]);

  const weekStartOf = (d) => {
    const t = new Date(`${d}T12:00:00`);
    t.setDate(t.getDate() - ((t.getDay() + 6) % 7));
    return t.toLocaleDateString('en-CA');
  };

  const weekDates = useMemo(
    () => Array.from({ length: 7 }, (_, i) => shiftDate(weekStartOf(date), i)),
    [date]
  );

  const tally = (rows) =>
    rows.reduce(
      (a, r) => {
        a.total++;
        const st = combinedState(r);
        if (st === 'Present') a.present++;
        else if (r.studentMark === 'Absent') a.absent++;
        else if (r.studentMark === 'Excused') a.excused++;
        // Both marks in but class not conducted (teacher absent/excused or
        // marked not conducted): not Present, and not Pending either.
        else if (st === 'Not Conducted' || (r.studentMark && r.teacherMark)) a.notConducted++;
        else a.pending++;
        return a;
      },
      { total: 0, present: 0, absent: 0, excused: 0, notConducted: 0, pending: 0 }
    );

  const filterRows = (rows) =>
    rows
      .filter((r) => teacherFilter === 'All' || normalize(r.teacher) === normalize(teacherFilter))
      .filter(
        (r) =>
          !search.trim() ||
          [sessionStudentName(r), r.teacher, r.date].some((v) =>
            String(v || '').toLowerCase().includes(search.toLowerCase())
          )
      );

  const quotaByStudentId = useMemo(() => {
    const map = new Map();
    for (const stu of data.students || []) {
      map.set(stu.id, getStudentQuotaStatus(data, stu, today));
    }
    return map;
  }, [data, today]);
  const quotaForRow = (row) => {
    if (!row || row.type === 'Demo') return null;
    const stu = findStudentFor(
      data?.students || [],
      row.student || row.name || sessionStudentName(row)
    );
    return stu ? quotaByStudentId.get(stu.id) || null : null;
  };
  const quotaBlockForRow = (row) => {
    if (!row || row.type === 'Demo') return '';
    const stu = findStudentFor(data?.students || [], row.student || row.name || sessionStudentName(row));
    const status = stu ? quotaByStudentId.get(stu.id) : null;
    if (!status?.paused) return '';
    if (isSessionConducted(row)) return '';
    return getSessionQuotaBlock(data, row) || status.message;
  };

  const allDayRows = useMemo(() => getDaySessions(date, data), [date, data]);
  const dayRows = useMemo(
    () => sortItems(filterRows(allDayRows), sortsByView.Day, ATTENDANCE_SORTS.Day),
    [allDayRows, search, teacherFilter, sortsByView.Day]
  );
  const stats = useMemo(() => tally(dayRows), [dayRows]);
  const templatesCount = useMemo(
    () => allDayRows.filter((r) => r.template).length,
    [allDayRows]
  );

  const openCoverupModal = (row) => {
    const stu = findStudentFor(data?.students || [], row.student || sessionStudentName(row));
    if (stu && onOpenStudentCalendar) {
      onOpenStudentCalendar(stu, {
        initialDate: row.date || today,
        initialCoverupForDate: row.date || '',
      });
      return;
    }
    setModal({
      type: 'record',
      table: 'sessions',
      record: {
        student: row.student || '',
        name: sessionStudentName(row),
        type: 'Coverup',
        date: today,
        time: '',
        teacher: row.teacher || '',
        makeupForDate: row.date || '',
        makeupForSessionId: row.template ? '' : row.id || '',
        status: 'Pending',
        notes: row.date ? `Coverup for missed class on ${prettyDate(row.date)}` : 'Coverup class',
      },
    });
  };

  const coverupOverview = useMemo(() => getAllCoverupOverview(data), [data]);

  const coverupForMissedRow = (row) => {
    if (!row?.date || row.type === 'Demo' || row.type === 'Coverup') return null;
    const stu = findStudentFor(data?.students || [], row.student || sessionStudentName(row));
    if (!stu) return null;
    const ledger = getStudentCoverupLedger(stu, data);
    return ledger.coverupByMissedDate[row.date] || null;
  };

  const openStudentCalForRow = (row) => {
    if (!onOpenStudentCalendar) return;
    const stu = findStudentFor(data?.students || [], row.student || sessionStudentName(row));
    onOpenStudentCalendar(stu || { id: row.student || '', name: sessionStudentName(row), teacher: row.teacher || '' }, {
      initialDate: row.date || date,
    });
  };

  const findStudentProfileForRow = (row) =>
    findStudentFor(data?.students || [], row.student || sessionStudentName(row));

  const openStudentProfile = (row) => {
    if (!go) return;
    const stu = findStudentProfileForRow(row);
    if (stu) go('Students', { selected: stu });
  };

  const openTeacher = (name) => {
    if (!name || !go) return;
    const q = normalize(name);
    const matched = (data?.teachers || []).find((t) => normalize(t.name) === q);
    go('Teachers', matched ? { selected: matched } : {});
  };

  const overdue = useMemo(
    () => sortItems(filterRows(getOverdueSessions(data, today)), sortsByView.Overdue, ATTENDANCE_SORTS.Overdue),
    [data, today, search, teacherFilter, sortsByView.Overdue]
  );

  const studentSummaries = useMemo(
    () =>
      sortItems(
        (data.students || [])
          .filter((stu) => stu.status !== 'Follow-up')
          .filter((stu) => teacherFilter === 'All' || normalize(stu.teacher) === normalize(teacherFilter))
          .filter(
            (stu) =>
              !search.trim() ||
              [stu.name, stu.course, stu.teacher].some((v) =>
                String(v || '').toLowerCase().includes(search.toLowerCase())
              )
          )
          .map((stu) => ({ student: stu, summary: getStudentSummary(stu, data) })),
        sortsByView.Students,
        ATTENDANCE_SORTS.Students
      ),
    [data, search, teacherFilter, sortsByView.Students]
  );

  const teacherSummaries = useMemo(
    () =>
      sortItems(
        (data.teachers || [])
          .filter((tea) => teacherFilter === 'All' || normalize(tea.name) === normalize(teacherFilter))
          .filter(
            (tea) =>
              !search.trim() ||
              [tea.name, tea.subjects, tea.status].some((v) =>
                String(v || '').toLowerCase().includes(search.toLowerCase())
              )
          )
          .map((tea) => ({ teacher: tea, summary: getTeacherSummary(tea, data) })),
        sortsByView.Teachers,
        ATTENDANCE_SORTS.Teachers
      ),
    [data, search, teacherFilter, sortsByView.Teachers]
  );

  const hasAttendanceFilters = Boolean(search.trim() || teacherFilter !== 'All');
  const clearAttendanceFilters = () => {
    setSearch('');
    setTeacherFilter('All');
  };

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="DAILY WORK"
        title="Attendance"
        sub="Mark student and teacher attendance, clear unmarked past classes, and track attendance rates."
        primaryAction={
          <>
            <Button variant="soft" onClick={() => askPrompt("Summarize today's attendance and unmarked classes")}>
              <Sparkles size={14} /> Attendance Summary
            </Button>
            {canAttendance && <Button variant="primary" onClick={() => setModal({ type: 'record', table: 'sessions', record: { date, type: 'Class', status: 'Pending' } })}>
              <Plus size={15} /> Add Class
            </Button>}
          </>
        }
      />

      <Card className="overflow-hidden">
        {/* Controls Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 align-middle">
          <div className="flex flex-wrap items-center gap-2">
            <div role="tablist" aria-label="Attendance view" className="inline-flex flex-wrap rounded-lg border border-line bg-pale p-0.5">
              {[
                ['Day', 'Day'],
                ['Week', 'Week'],
                ['Overdue', `Overdue${overdue.length ? ` (${overdue.length})` : ''}`],
                [
                  'Coverups',
                  `Coverups${
                    coverupOverview.counts.needsCoverup + coverupOverview.counts.scheduled > 0
                      ? ` (${coverupOverview.counts.needsCoverup + coverupOverview.counts.scheduled})`
                      : ''
                  }`,
                ],
                ['Students', 'Student summary'],
                ['Teachers', 'Teacher summary'],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={view === key}
                  onClick={() => setView(key)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                    view === key ? 'bg-white text-brand shadow-xs' : 'text-muted hover:text-ink'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {(view === 'Day' || view === 'Week') && (
              <div className="flex items-center gap-1 rounded-lg border border-line bg-pale px-1.5 py-1">
                <button
                  type="button"
                  onClick={() => setDate(shiftDate(date, -1))}
                  className="grid size-7 place-items-center rounded-md text-muted hover:bg-white hover:text-ink"
                  aria-label="Previous day"
                >
                  <ChevronLeft size={15} />
                </button>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value || today)}
                  className="border-0 bg-transparent px-1 text-xs font-medium text-ink outline-0"
                />
                <button
                  type="button"
                  onClick={() => setDate(shiftDate(date, 1))}
                  className="grid size-7 place-items-center rounded-md text-muted hover:bg-white hover:text-ink"
                  aria-label="Next day"
                >
                  <ChevronRight size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => setDate(today)}
                  className="rounded-md bg-white px-2 py-1 text-[11px] font-semibold text-brand shadow-2xs"
                >
                  Today
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="order-last ml-auto flex h-8 items-center gap-1.5 rounded-lg border border-line bg-pale px-2.5 max-sm:ml-0 max-sm:w-full">
              <Search size={14} className="text-muted" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search student…"
                className="w-32 border-0 bg-transparent text-xs text-ink outline-0 placeholder:text-muted sm:w-40"
              />
            </div>

            <select
              value={teacherFilter}
              onChange={(e) => setTeacherFilter(e.target.value)}
              className="h-8 rounded-lg border border-line bg-white px-2.5 text-xs font-medium text-ink outline-0"
            >
              {teacherOptions.map((t) => (
                <option key={t} value={t}>
                  {t === 'All' ? 'All teachers' : t}
                </option>
              ))}
            </select>

            {view !== 'Week' && view !== 'Coverups' && activeSortOptions.length > 0 && (
              <SortControl
                options={activeSortOptions}
                sort={activeSort}
                onChange={updateActiveSort}
              />
            )}

            {hasAttendanceFilters && (
              <Button size="sm" variant="secondary" onClick={clearAttendanceFilters}>
                <X size={13} /> Clear filters
              </Button>
            )}

            {view === 'Day' && templatesCount > 0 && canAttendance && (
              <Button size="sm" variant="secondary" onClick={() => onCreateDay(date)}>
                <Plus size={14} /> Load Scheduled Classes ({templatesCount})
              </Button>
            )}
            {view === 'Day' && dayRows.length > 0 && canAttendance && (
              confirmMarkAll ? (
                <span className="inline-flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-danger">
                    Mark {dayRows.length} classes as present?
                  </span>
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      onMarkAllPresent(date, teacherFilter === 'All' ? '' : teacherFilter);
                      setConfirmMarkAll(false);
                    }}
                  >
                    Yes, mark them
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setConfirmMarkAll(false)}>
                    Cancel
                  </Button>
                </span>
              ) : (
                <Button size="sm" variant="primary" onClick={() => setConfirmMarkAll(true)}>
                  <CheckCheck size={14} /> Mark all present
                </Button>
              )
            )}
          </div>
        </div>

        {/* 7-day selector strip */}
        {(view === 'Day' || view === 'Week') && (
          <div className="border-b border-line bg-pale/50 px-2.5 py-2.5 sm:px-4 sm:py-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
              <span className="text-[10px] font-bold uppercase tracking-widest text-muted">This week</span>
              <span className="text-[10px] font-medium text-muted">Pick a date to see its attendance</span>
            </div>
            <div className="grid grid-cols-7 gap-1 sm:gap-2">
              {weekDates.map((d) => {
                const r = getDaySessions(d, data);
                const t = tally(r);
                const active = d === date;
                const isToday = d === today;
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={active}
                    title={`View attendance for ${prettyDate(d)}`}
                    onClick={() => {
                      setDate(d);
                      setView('Day');
                    }}
                    className={`flex min-w-0 flex-col items-center justify-center rounded-xl border px-1 py-1.5 text-center transition sm:px-2 sm:py-2 ${
                      active
                        ? 'border-brand bg-mint/70 shadow-xs ring-1 ring-brand/30'
                        : 'border-line bg-white hover:border-brand/30'
                    }`}
                  >
                    <span className="text-[9px] font-semibold uppercase tracking-wide text-muted sm:text-[10px] sm:tracking-wider">
                      {new Date(`${d}T12:00:00`).toLocaleDateString('en', { weekday: 'short' })}
                    </span>
                    <b className={`mt-0.5 font-display text-xs font-bold sm:text-sm ${isToday ? 'text-gold' : 'text-ink'}`}>
                      {new Date(`${d}T12:00:00`).getDate()}
                    </b>
                    <span className="mt-0.5 text-[9px] font-medium text-brand-2 sm:text-[10px]">
                      {r.length ? `${t.present}/${r.length}` : '—'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* DAY VIEW */}
        {view === 'Day' && (
          <>
            <div className="border-b border-line bg-white px-4 py-3.5">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-1.5">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-muted">
                  <ListChecks size={12} /> Summary · {prettyDate(date)}
                </span>
                <span className="text-[10px] font-medium text-muted">Selected date</span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                {[
                  { label: 'Total Classes', value: stats.total, tone: 'border-brand/20 bg-[#edf2f2] text-brand-2', dot: 'bg-brand-2' },
                  { label: 'Present', value: stats.present, tone: 'border-brand/30 bg-mint/70 text-brand', dot: 'bg-brand' },
                  { label: 'Absent', value: stats.absent, tone: 'border-danger/25 bg-danger/10 text-danger', dot: 'bg-danger' },
                  { label: 'Excused', value: stats.excused, tone: 'border-gold/30 bg-[#fdf4e4] text-gold', dot: 'bg-gold' },
                  { label: 'Not Conducted', value: stats.notConducted, tone: 'border-[#8b7bb8]/45 bg-[#efeafd] text-[#5b4a8a]', dot: 'bg-[#8b7bb8]' },
                  { label: 'Pending', value: stats.pending, tone: 'border-line bg-pale text-muted', dot: 'bg-muted' },
                ].map((item) => (
                  <div key={item.label} className={`rounded-xl border px-3 py-2.5 ${item.tone}`}>
                    <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider opacity-80">
                      <i className={`size-1.5 rounded-full ${item.dot}`} /> {item.label}
                    </span>
                    <b className="mt-1 block font-display text-2xl font-bold leading-none">{item.value}</b>
                  </div>
                ))}
              </div>
            </div>
            {stats.total > 0 && (
              <div className="border-b border-line px-4 py-3 align-middle">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-ink">
                    {stats.pending === 0
                      ? 'All classes marked ✓'
                      : `${stats.present + stats.absent + stats.excused + stats.notConducted} of ${stats.total} marked · ${stats.pending} pending`}
                  </span>
                  {stats.pending > 0 && canEdit && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        const next = dayRows.find(
                          (r) =>
                            !r.reviewed &&
                            isSessionDue(r) &&
                            !quotaBlockForRow(r) &&
                            (r.type === 'Demo'
                              ? !r.studentMark
                              : !r.studentMark || !r.teacherMark)
                        );
                        if (next) {
                          document
                            .getElementById(`attendance-row-${next.id}`)
                            ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        }
                      }}
                    >
                      Next pending
                    </Button>
                  )}
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-pale">
                  <div
                    className="h-full rounded-full bg-brand transition-all duration-500"
                    style={{
                      width: `${stats.total ? Math.round(((stats.total - stats.pending) / stats.total) * 100) : 0}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {dayRows.length === 0 ? (
              <EmptyState
                icon={ListChecks}
                title={`No classes on ${prettyDate(date)}`}
                sub="Add a class manually or adjust your search or teacher filter."
                action={
                  templatesCount > 0 ? (
                    <Button variant="secondary" onClick={() => onCreateDay(date)}>
                      <Plus size={14} /> Load Scheduled Classes
                    </Button>
                  ) : null
                }
              />
            ) : (
              <>
                {/* Keep the full attendance controls in cards until the page has room for the table. */}
                <div className="divide-y divide-line xl:hidden">
                  {dayRows.map((r) => (
                    <div key={r.id} id={`attendance-row-${r.id}`} className="scroll-mt-24 space-y-3 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-bold text-ink">
                              <EntityHover
                                kind="student"
                                name={sessionStudentName(r)}
                                studentId={r.student}
                                data={data}
                                onOpen={onOpenQuickView || (() => openStudentCalForRow(r))}
                                extraRows={[
                                  { label: 'Class date', value: prettyDate(r.date) },
                                  { label: 'Class time', value: r.time },
                                  { label: 'Student attendance', value: r.studentMark || 'Pending' },
                                  { label: 'Teacher attendance', value: r.teacherMark || 'Pending' },
                                  { label: 'Conducted', value: isSessionConducted(r) ? 'Yes' : 'No' },
                                ]}
                                copyTextOverride={buildAttendanceDetailsMessage(r, sessionStudentName(r))}
                              >
                                {sessionStudentName(r)}
                              </EntityHover>
                            </span>
                            {go && findStudentProfileForRow(r) && (
                              <button
                                type="button"
                                onClick={() => openStudentProfile(r)}
                                title="Open student profile"
                                aria-label="Open student profile"
                                className="grid size-5 place-items-center rounded text-muted transition hover:bg-mint hover:text-brand"
                              >
                                <ExternalLink size={12} />
                              </button>
                            )}
                            {(r.type === 'Coverup' || r.type === 'Demo') && <KindTag item={r} />}
                            {quotaForRow(r)?.paused && (
                              <span title={quotaForRow(r).message}>
                                <Badge status="Pending">Fee Paused</Badge>
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-xs text-muted">
                            {r.teacher && go ? (
                              <EntityHover kind="teacher" name={r.teacher} data={data} onOpen={onOpenQuickView || openTeacher}>
                                {r.teacher}
                              </EntityHover>
                            ) : (
                              r.teacher || 'Unassigned'
                            )}{' '}
                            · <TimeTag t={r.time} compact />
                            {r.type === 'Coverup' && r.makeupForDate && (
                              <span> · For {prettyDate(r.makeupForDate)}</span>
                            )}
                          </div>
                        </div>
                        <Badge status={r.template ? 'Scheduled' : combinedState(r)}>
                          {r.template ? 'Scheduled' : combinedState(r)}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-semibold text-muted">Student:</span>
                          <MarkButtons session={r} field="studentMark" canMark={canAttendance} onChange={(field, value) => onMark(r, field, value)} locked={Boolean(r.reviewed)} paused={Boolean(quotaBlockForRow(r))} pausedMessage={quotaBlockForRow(r)} />
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-semibold text-muted">Teacher:</span>
                          <MarkButtons session={r} field="teacherMark" canMark={canAttendance} onChange={(field, value) => onMark(r, field, value)} locked={Boolean(r.reviewed)} paused={Boolean(quotaBlockForRow(r))} pausedMessage={quotaBlockForRow(r)} />
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {r.type !== 'Demo' && onToggleConducted && (
                            <button
                              type="button"
                              onClick={() => onToggleConducted(r)}
                              disabled={Boolean(r.reviewed) || Boolean(r.template) || !isSessionDue(r) || Boolean(quotaBlockForRow(r))}
                              title={
                                r.reviewed
                                  ? 'Reopen the confirmation to change this.'
                                  : r.template || !isSessionDue(r)
                                    ? 'Mark attendance after the class starts (templates must be marked first).'
                                    : quotaBlockForRow(r) || undefined
                              }
                              className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                                isSessionConducted(r)
                                  ? 'border-brand/40 bg-mint text-brand'
                                  : 'border-line bg-white text-muted hover:text-ink'
                              }`}
                            >
                              <Check size={12} /> {isSessionConducted(r) ? 'Conducted' : 'Not Conducted'}
                            </button>
                          )}
                          {canAttendance && onToggleReviewed && (
                            <button
                              type="button"
                              onClick={() => onToggleReviewed(r)}
                              disabled={!canConfirm(r) || (!r.reviewed && Boolean(quotaBlockForRow(r)))}
                              title={
                                !canConfirm(r)
                                  ? 'Mark attendance for this class first (it must have started).'
                                  : !r.reviewed && quotaBlockForRow(r)
                                    ? quotaBlockForRow(r)
                                    : undefined
                              }
                              className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                                r.reviewed
                                  ? 'border-gold/40 bg-[#fdf4e4] text-gold'
                                  : 'border-line bg-white text-muted hover:text-ink'
                              }`}
                            >
                              {r.reviewed ? <RefreshCw size={12} /> : <Check size={12} />}
                              {r.reviewed ? 'Reopen' : 'Confirm'}
                            </button>
                          )}
                        </div>
                        <Button size="sm" variant="secondary" onClick={() => copyAttendanceDetails(r)}>
                          <Copy size={12} /> {copiedSessionId === r.id ? 'Copied' : 'Copy details'}
                        </Button>
                        {canAttendance && isCoverupEligible(r) &&
                          (() => {
                            const existingCover = coverupForMissedRow(r);
                            return existingCover ? (
                              <button
                                type="button"
                                onClick={() => openStudentCalForRow({ ...r, date: existingCover.date })}
                                className="inline-flex items-center gap-1 rounded-lg border border-brand-2/25 bg-[#edf2f2] px-2.5 py-1 text-[11px] font-semibold text-brand-2 hover:underline"
                              >
                                <RefreshCw size={11} /> Coverup: {prettyDate(existingCover.date)}
                              </button>
                            ) : (
                              <Button size="sm" variant="soft" onClick={() => openCoverupModal(r)}>
                                <CalendarPlus size={12} /> Schedule Coverup
                              </Button>
                            );
                          })()}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Wide desktop table — attendance controls need generous columns. */}
                <div className="hidden overflow-hidden xl:block">
                  <table className="w-full table-fixed border-collapse text-left text-xs">
                    <colgroup>
                      <col className="w-[9%]" />
                      <col className="w-[16%]" />
                      <col className="w-[11%]" />
                      <col className="w-[13%]" />
                      <col className="w-[13%]" />
                      <col className="w-[13%]" />
                      <col className="w-[10%]" />
                      <col className="w-[15%]" />
                    </colgroup>
                    <thead>
                      <tr className="border-b border-brand/15 bg-mint/55 text-[11px] font-bold uppercase tracking-wider text-brand/90">
                        <SortableTh label="Time" sortKey="time" sort={sortsByView.Day} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                        <SortableTh label="Student" sortKey="student" sort={sortsByView.Day} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                        <SortableTh label="Teacher" sortKey="teacher" sort={sortsByView.Day} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                        <SortableTh label={<span className="inline-flex items-center gap-1.5"><i aria-hidden="true" className="size-1.5 rounded-full bg-brand" />Student mark</span>} sortKey="studentMark" sort={sortsByView.Day} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                        <SortableTh label={<span className="inline-flex items-center gap-1.5"><i aria-hidden="true" className="size-1.5 rounded-full bg-indigo-500" />Teacher mark</span>} sortKey="teacherMark" sort={sortsByView.Day} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                        <th className="px-4 py-3 align-middle">Conducted (Payable)</th>
                        <SortableTh label="Confirmed" sortKey="reviewed" defaultDir="desc" sort={sortsByView.Day} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                        <SortableTh label="Status" sortKey="status" sort={sortsByView.Day} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {dayRows.map((r) => (
                        <tr key={r.id} id={`attendance-row-${r.id}`} className="scroll-mt-24 hover:bg-pale/50">
                          <td className="px-4 py-3 tabular-nums">
                            <TimeTag t={r.time} />
                          </td>
                          <td className="max-w-0 px-4 py-3 font-semibold text-ink">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 break-words font-semibold text-ink">
                              <EntityHover
                                kind="student"
                                name={sessionStudentName(r)}
                                studentId={r.student}
                                data={data}
                                onOpen={onOpenQuickView || (() => openStudentCalForRow(r))}
                                extraRows={[
                                  { label: 'Class date', value: prettyDate(r.date) },
                                  { label: 'Class time', value: r.time },
                                  { label: 'Student attendance', value: r.studentMark || 'Pending' },
                                  { label: 'Teacher attendance', value: r.teacherMark || 'Pending' },
                                  { label: 'Conducted', value: isSessionConducted(r) ? 'Yes' : 'No' },
                                ]}
                                copyTextOverride={buildAttendanceDetailsMessage(r, sessionStudentName(r))}
                              >
                                  {sessionStudentName(r)}
                                </EntityHover>
                              </span>
                              {go && findStudentProfileForRow(r) && (
                                <button
                                  type="button"
                                  onClick={() => openStudentProfile(r)}
                                  title="Open student profile"
                                  aria-label="Open student profile"
                                  className="grid size-5 place-items-center rounded text-muted transition hover:bg-mint hover:text-brand"
                                >
                                  <ExternalLink size={12} />
                                </button>
                              )}
                              {(r.type === 'Coverup' || r.type === 'Demo') && <KindTag item={r} />}
                              {quotaForRow(r)?.paused && (
                                <span title={quotaForRow(r).message}>
                                  <Badge status="Pending">Fee Paused</Badge>
                                </span>
                              )}
                              <button type="button" onClick={() => copyAttendanceDetails(r)} title="Copy full attendance details" aria-label={`Copy attendance details for ${sessionStudentName(r)}`} className="grid size-7 shrink-0 place-items-center rounded-lg border border-line bg-white text-muted hover:border-brand/30 hover:text-brand">
                                <Copy size={13} />
                              </button>
                            </div>
                            {r.type === 'Coverup' && r.makeupForDate && (
                              <div className="mt-0.5 text-[10px] font-normal text-muted">
                                Missed: {prettyDate(r.makeupForDate)}
                              </div>
                            )}
                          </td>
                          <td className="max-w-0 px-4 py-3 text-muted">
                            <span className="block break-words">
                              {r.teacher && go ? (
                                <EntityHover kind="teacher" name={r.teacher} data={data} onOpen={onOpenQuickView || openTeacher}>
                                  {r.teacher}
                                </EntityHover>
                              ) : (
                                r.teacher || 'Unassigned'
                              )}
                            </span>
                          </td>
                          <td className="px-4 py-3 align-middle">
                            <MarkButtons session={r} field="studentMark" canMark={canAttendance} onChange={(field, value) => onMark(r, field, value)} locked={Boolean(r.reviewed)} paused={Boolean(quotaBlockForRow(r))} pausedMessage={quotaBlockForRow(r)} />
                          </td>
                          <td className="px-4 py-3 align-middle">
                            <MarkButtons session={r} field="teacherMark" canMark={canAttendance} onChange={(field, value) => onMark(r, field, value)} locked={Boolean(r.reviewed)} paused={Boolean(quotaBlockForRow(r))} pausedMessage={quotaBlockForRow(r)} />
                          </td>
                          <td className="px-4 py-3 align-middle">
                            {r.type === 'Demo' ? (
                              <span className="inline-flex flex-wrap items-center gap-1">
                                <KindTag item={r} />
                                <Badge status="Pending">Unpaid</Badge>
                              </span>
                            ) : onToggleConducted ? (
                              <button
                                type="button"
                                onClick={() => onToggleConducted(r)}
                                disabled={Boolean(r.reviewed) || Boolean(r.template) || !isSessionDue(r) || Boolean(quotaBlockForRow(r))}
                                title={
                                  r.reviewed
                                    ? 'Reopen the confirmation to change this.'
                                    : r.template || !isSessionDue(r)
                                      ? 'Mark attendance after the class starts (templates must be marked first).'
                                      : quotaBlockForRow(r) || undefined
                                }
                                className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                                  isSessionConducted(r)
                                    ? 'border-brand/40 bg-mint text-brand'
                                    : 'border-line bg-white text-muted hover:text-ink'
                                }`}
                              >
                                <Check size={12} /> {isSessionConducted(r) ? 'Conducted' : 'Not Conducted'}
                              </button>
                            ) : (
                              <Badge status={isSessionConducted(r) ? 'Conducted' : 'Neutral'}>
                                {isSessionConducted(r) ? 'Conducted' : 'Not Conducted'}
                              </Badge>
                            )}
                          </td>
                          <td className="px-4 py-3 align-middle">
                            {canAttendance && onToggleReviewed && (
                              <button
                                type="button"
                                onClick={() => onToggleReviewed(r)}
                                disabled={!canConfirm(r)}
                                title={canConfirm(r) ? undefined : 'Mark attendance for this class first (it must have started).'}
                                className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                                  r.reviewed
                                    ? 'border-gold/40 bg-[#fdf4e4] text-gold'
                                    : 'border-line bg-white text-muted hover:text-ink'
                                }`}
                              >
                                {r.reviewed ? <RefreshCw size={12} /> : <Check size={12} />}
                                {r.reviewed ? 'Reopen' : 'Confirm'}
                              </button>
                            )}
                          </td>
                          <td className="px-4 py-3 align-middle">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge status={r.template ? 'Scheduled' : combinedState(r)}>
                                {r.template ? 'Scheduled' : combinedState(r)}
                              </Badge>
                              {r.bookingCheck && r.bookingCheck !== 'Booked' && (
                                <Badge status={r.bookingCheck}>{r.bookingCheck}</Badge>
                              )}
                              {canAttendance && isCoverupEligible(r) &&
                                (() => {
                                  const existingCover = coverupForMissedRow(r);
                                  return existingCover ? (
                                    <button
                                      type="button"
                                      onClick={() => openStudentCalForRow({ ...r, date: existingCover.date })}
                                      className="inline-flex items-center gap-1 rounded-lg border border-brand-2/25 bg-[#edf2f2] px-2 py-1 text-[11px] font-semibold text-brand-2 hover:underline"
                                    >
                                      <RefreshCw size={11} /> Coverup: {prettyDate(existingCover.date)}
                                    </button>
                                  ) : (
                                    <Button size="sm" variant="soft" onClick={() => openCoverupModal(r)}>
                                      <CalendarPlus size={12} /> Schedule Coverup
                                    </Button>
                                  );
                                })()}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            <div className="flex flex-wrap items-center gap-4 border-t border-line bg-pale/60 px-4 py-2.5 text-[11px] text-muted">
              <span className="inline-flex items-center gap-1.5">
                <i className="size-2 rounded-full bg-brand" /> Present
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="size-2 rounded-full bg-danger" /> Absent
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="size-2 rounded-full bg-gold" /> Excused / Pending
              </span>
              <span className="sm:ml-auto">Click P / A / E to save immediately across all views.</span>
            </div>
          </>
        )}

        {/* WEEK VIEW */}
        {view === 'Week' && (
          <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
            {weekDates.map((d) => {
              const r = filterRows(getDaySessions(d, data));
              const t = tally(r);
              return (
                <button
                  key={d}
                  type="button"
                  title={`View attendance for ${prettyDate(d)}`}
                  onClick={() => {
                    setDate(d);
                    setView('Day');
                  }}
                  className={`flex flex-col gap-2 rounded-xl border p-3.5 text-left transition hover:border-brand/30 hover:shadow-xs ${
                    d === today ? 'border-gold/50 bg-[#fdf9f2]' : 'border-line bg-white'
                  }`}
                >
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted">
                    {new Date(`${d}T12:00:00`).toLocaleDateString('en', { weekday: 'long' })}
                  </span>
                  <b className="font-display text-base font-bold text-ink">
                    {new Date(`${d}T12:00:00`).toLocaleDateString('en', {
                      day: 'numeric',
                      month: 'short',
                    })}
                  </b>
                  <div className="flex flex-wrap gap-2 text-xs font-medium">
                    <span className="text-brand">{t.present}P</span>
                    <span className="text-danger">{t.absent}A</span>
                    {t.notConducted > 0 && <span className="text-[#5b4a8a]">{t.notConducted} Not Conducted</span>}
                    <span className="text-gold">{t.pending} Pending</span>
                  </div>
                  <small className="flex items-center justify-between gap-2 text-[11px] text-muted">
                    <span>
                      {r.length} class{r.length === 1 ? '' : 'es'}
                    </span>
                    <span className="font-semibold text-brand">Open →</span>
                  </small>
                </button>
              );
            })}
          </div>
        )}

        {/* OVERDUE VIEW */}
        {view === 'Overdue' && (
          <>
            {overdue.length === 0 ? (
              <EmptyState
                icon={CheckCheck}
                title="No unmarked past classes"
                sub="Every past class has been marked. Great job!"
              />
            ) : (
              <>
                <div className="divide-y divide-line xl:hidden">
                  {overdue.map((r) => (
                    <div key={r.id} className="space-y-2.5 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <b className="text-sm font-bold text-ink">
                            <EntityHover kind="student" name={sessionStudentName(r)} studentId={r.student} data={data} onOpen={onOpenQuickView || (() => openStudentCalForRow(r))}>
                              {sessionStudentName(r)}
                            </EntityHover>
                          </b>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1 text-xs text-muted">
                            {prettyDate(r.date)} · <TimeTag t={r.time} compact /> · {r.teacher ? (
                              <EntityHover kind="teacher" name={r.teacher} data={data} onOpen={onOpenQuickView || openTeacher}>
                                {r.teacher}
                              </EntityHover>
                            ) : (
                              'Unassigned'
                            )}
                          </div>
                        </div>
                        <Badge status="Pending">{r.template ? 'Scheduled' : 'Overdue'}</Badge>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-semibold text-muted">Student:</span>
                          <MarkButtons session={r} field="studentMark" canMark={canAttendance} onChange={(field, value) => onMark(r, field, value)} locked={Boolean(r.reviewed)} paused={Boolean(quotaBlockForRow(r))} pausedMessage={quotaBlockForRow(r)} />
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-semibold text-muted">Teacher:</span>
                          <MarkButtons session={r} field="teacherMark" canMark={canAttendance} onChange={(field, value) => onMark(r, field, value)} locked={Boolean(r.reviewed)} paused={Boolean(quotaBlockForRow(r))} pausedMessage={quotaBlockForRow(r)} />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="hidden overflow-hidden xl:block">
                  <table className="w-full table-fixed border-collapse text-left text-xs">
                    <colgroup>
                      <col className="w-[14%]" />
                      <col className="w-[26%]" />
                      <col className="w-[22%]" />
                      <col className="w-[19%]" />
                      <col className="w-[19%]" />
                    </colgroup>
                    <thead>
                      <tr className="border-b border-brand/15 bg-mint/55 text-[11px] font-bold uppercase tracking-wider text-brand/90">
                        <SortableTh label="Date" sortKey="date" defaultDir="desc" sort={sortsByView.Overdue} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                        <SortableTh label="Student" sortKey="student" sort={sortsByView.Overdue} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                        <SortableTh label="Teacher" sortKey="teacher" sort={sortsByView.Overdue} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                        <SortableTh label="Student" sortKey="studentMark" sort={sortsByView.Overdue} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                        <SortableTh label="Teacher" sortKey="teacherMark" sort={sortsByView.Overdue} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {overdue.map((r) => (
                        <tr key={r.id} id={`attendance-row-${r.id}`} className="scroll-mt-24 hover:bg-pale/50">
                          <td className="px-4 py-3 font-semibold tabular-nums text-ink">
                            <div>{prettyDate(r.date)}</div>
                            <TimeTag t={r.time} compact />
                          </td>
                          <td className="max-w-0 px-4 py-3 font-semibold text-ink">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="min-w-0 max-w-full break-words">
                                <EntityHover kind="student" name={sessionStudentName(r)} studentId={r.student} data={data} onOpen={onOpenQuickView || (() => openStudentCalForRow(r))}>
                                  {sessionStudentName(r)}
                                </EntityHover>
                              </span>
                              {go && findStudentProfileForRow(r) && (
                                <button
                                  type="button"
                                  onClick={() => openStudentProfile(r)}
                                  title="Open student profile"
                                  aria-label="Open student profile"
                                  className="grid size-5 place-items-center rounded text-muted transition hover:bg-mint hover:text-brand"
                                >
                                  <ExternalLink size={12} />
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="max-w-0 px-4 py-3 text-muted">
                            <span className="block break-words">
                              {r.teacher && go ? (
                                <EntityHover kind="teacher" name={r.teacher} data={data} onOpen={onOpenQuickView || openTeacher}>
                                  {r.teacher}
                                </EntityHover>
                              ) : (
                                r.teacher || 'Unassigned'
                              )}
                            </span>
                          </td>
                          <td className="px-4 py-3 align-middle">
                            <MarkButtons session={r} field="studentMark" canMark={canAttendance} onChange={(field, value) => onMark(r, field, value)} locked={Boolean(r.reviewed)} paused={Boolean(quotaBlockForRow(r))} pausedMessage={quotaBlockForRow(r)} />
                          </td>
                          <td className="px-4 py-3 align-middle">
                            <MarkButtons session={r} field="teacherMark" canMark={canAttendance} onChange={(field, value) => onMark(r, field, value)} locked={Boolean(r.reviewed)} paused={Boolean(quotaBlockForRow(r))} pausedMessage={quotaBlockForRow(r)} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </>
        )}

        {/* COVERUPS VIEW */}
        {view === 'Coverups' && (
          <div className="space-y-5 p-4 sm:p-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-gold/25 bg-[#fbf7ec] px-4 py-3 align-middle">
                <span className="text-[11px] font-bold uppercase tracking-wider text-gold">
                  Missed Classes Needing Coverup
                </span>
                <b className="mt-1 block font-display text-2xl font-extrabold text-ink">
                  {coverupOverview.counts.needsCoverup}
                </b>
              </div>
              <div className="rounded-xl border border-brand-2/25 bg-[#edf2f2] px-4 py-3 align-middle">
                <span className="text-[11px] font-bold uppercase tracking-wider text-brand-2">
                  Scheduled Coverups
                </span>
                <b className="mt-1 block font-display text-2xl font-extrabold text-ink">
                  {coverupOverview.counts.scheduled}
                </b>
              </div>
              <div className="rounded-xl border border-brand/25 bg-mint/60 px-4 py-3 align-middle">
                <span className="text-[11px] font-bold uppercase tracking-wider text-brand">
                  Completed Coverups (Payable)
                </span>
                <b className="mt-1 block font-display text-2xl font-extrabold text-ink">
                  {coverupOverview.counts.completed}
                </b>
              </div>
            </div>

            {coverupOverview.counts.total === 0 ? (
              <EmptyState
                icon={RefreshCw}
                title="No missed classes or coverup classes yet"
                sub="Whenever a regular class is not conducted (student or teacher absent/excused, marked not conducted, or a past class left unmarked), you can book a synced coverup in a free 1-hour teacher window."
              />
            ) : (
              <div className="space-y-5">
                {coverupOverview.needsCoverup.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="font-display text-sm font-bold text-ink">
                      Needs Coverup ({coverupOverview.needsCoverup.length})
                    </h3>
                    <div className="divide-y divide-line rounded-xl border border-line bg-white">
                      {coverupOverview.needsCoverup.map(({ student, missedSession }) => (
                        <div
                          key={missedSession.id}
                          className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                        >
                          <div>
                            <span className="font-bold text-ink">
                              <EntityHover kind="student" name={student.name} studentId={student.id} data={data} onOpen={onOpenQuickView || (() => onOpenStudentCalendar?.(student, { initialDate: missedSession.date }))}>
                                {student.name}
                              </EntityHover>
                            </span>
                            <div className="mt-0.5 text-muted">
                              Missed on <b>{prettyDate(missedSession.date)}</b>{' '}
                              ({missedSession.studentMark || 'Unmarked'} · Teacher:{' '}
                              {missedSession.teacherMark || 'Unmarked'}) ·{' '}
                              Teacher: <b>{missedSession.teacher || student.teacher || 'Unassigned'}</b>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                onOpenStudentCalendar?.(student, { initialDate: missedSession.date })
                              }
                            >
                              <CalendarDays size={13} /> Calendar
                            </Button>
                            {canAttendance && (
                              <Button
                                size="sm"
                                variant="primary"
                                onClick={() =>
                                  onOpenStudentCalendar?.(student, {
                                    initialDate: missedSession.date,
                                    initialCoverupForDate: missedSession.date,
                                  })
                                }
                              >
                                <CalendarPlus size={13} /> Schedule Coverup
                              </Button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {coverupOverview.scheduledCoverups.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="font-display text-sm font-bold text-ink">
                      Scheduled Coverups ({coverupOverview.scheduledCoverups.length})
                    </h3>
                    <div className="divide-y divide-line rounded-xl border border-line bg-white">
                      {coverupOverview.scheduledCoverups.map(({ student, coverupSession }) => (
                        <div
                          key={coverupSession.id}
                          className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                        >
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-ink">
                                <EntityHover kind="student" name={student.name} studentId={student.id} data={data} onOpen={onOpenQuickView || (() => onOpenStudentCalendar?.(student, { initialDate: coverupSession.date }))}>
                                  {student.name}
                                </EntityHover>
                              </span>
                              <Badge status="Coverup Class">Coverup</Badge>
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-muted">
                              <span>
                                Date: <b>{prettyDate(coverupSession.date)}</b>
                              </span>
                              <TimeTag t={coverupSession.time} compact />
                              <span>
                                Teacher: <b>{coverupSession.teacher || 'Unassigned'}</b>
                              </span>
                              {coverupSession.makeupForDate && (
                                <span>· For missed {prettyDate(coverupSession.makeupForDate)}</span>
                              )}
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <MarkButtons session={coverupSession} field="studentMark" canMark={canAttendance} onChange={(field, value) => onMark(coverupSession, field, value)} locked={Boolean(coverupSession.reviewed)} paused={Boolean(quotaBlockForRow(coverupSession))} pausedMessage={quotaBlockForRow(coverupSession)} />
                            <MarkButtons session={coverupSession} field="teacherMark" canMark={canAttendance} onChange={(field, value) => onMark(coverupSession, field, value)} locked={Boolean(coverupSession.reviewed)} paused={Boolean(quotaBlockForRow(coverupSession))} pausedMessage={quotaBlockForRow(coverupSession)} />
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                onOpenStudentCalendar?.(student, { initialDate: coverupSession.date })
                              }
                            >
                              <CalendarDays size={13} /> Calendar
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {coverupOverview.completedCoverups.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="font-display text-sm font-bold text-ink">
                      Completed Coverups ({coverupOverview.completedCoverups.length})
                    </h3>
                    <div className="divide-y divide-line rounded-xl border border-line bg-white">
                      {coverupOverview.completedCoverups.map(({ student, coverupSession }) => (
                        <div
                          key={coverupSession.id}
                          className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                        >
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-ink">
                                <EntityHover kind="student" name={student.name} studentId={student.id} data={data} onOpen={onOpenQuickView || (() => onOpenStudentCalendar?.(student, { initialDate: coverupSession.date }))}>
                                  {student.name}
                                </EntityHover>
                              </span>
                              <Badge status="Conducted">Conducted (Payable)</Badge>
                            </div>
                            <div className="mt-0.5 text-muted">
                              Covered on <b>{prettyDate(coverupSession.date)}</b> with{' '}
                              <b>{coverupSession.teacher || 'Teacher'}</b>
                              {coverupSession.makeupForDate
                                ? ` · Made up for ${prettyDate(coverupSession.makeupForDate)}`
                                : ''}
                            </div>
                          </div>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() =>
                              onOpenStudentCalendar?.(student, { initialDate: coverupSession.date })
                            }
                          >
                            <CalendarDays size={13} /> Open Calendar
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* STUDENT SUMMARY VIEW */}
        {view === 'Students' && (
          <div className="overflow-hidden">
            <div className="border-b border-line bg-pale/50 px-4 py-2 text-[11px] text-muted">
              Select a student name to open their monthly attendance calendar with class days, off-days, teacher details, and coverups.
            </div>
            {studentSummaries.length === 0 ? (
              <EmptyState
                icon={ListChecks}
                title={search || teacherFilter !== 'All' ? 'No students match these filters' : 'No student attendance yet'}
                sub={search || teacherFilter !== 'All' ? 'Try another search or choose a different teacher.' : 'Student attendance summaries will appear here after classes are scheduled.'}
              />
            ) : (
              <>
            <div className="space-y-3 p-3 xl:hidden">
              {studentSummaries.map(({ student, summary }) => (
                <article key={student.id} className="rounded-xl border border-line bg-white p-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="break-words text-sm font-bold text-ink">
                        <EntityHover kind="student" name={student.name} studentId={student.id} data={data} onOpen={onOpenQuickView || (() => onOpenStudentCalendar?.(student))}>
                          {student.name}
                        </EntityHover>
                      </div>
                      <p className="mt-0.5 break-words text-xs text-muted">
                        {student.teacher ? `Teacher: ${student.teacher}` : 'Teacher not assigned'}
                      </p>
                    </div>
                    <Badge status={student.status}>{student.status}</Badge>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {[
                      ['Present', summary.present, 'text-brand'],
                      ['Absent', summary.absent, 'text-danger'],
                      ['Excused', summary.excused, 'text-gold'],
                      ['Pending', summary.pendingCount, 'text-gold'],
                    ].map(([label, value, color]) => (
                      <div key={label} className="rounded-lg bg-pale/70 px-2.5 py-2">
                        <span className="block text-[10px] font-semibold text-muted">{label}</span>
                        <b className={`mt-0.5 block text-sm ${color}`}>{value}</b>
                      </div>
                    ))}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-muted">
                      Coverups: {summary.coverupCompletedCount} done · {summary.coverupScheduledCount} booked · {summary.needsCoverupCount} needed
                    </span>
                    <b className="text-ink">
                      {summary.attendanceRate !== null ? `${summary.attendanceRate}% attendance` : 'No attendance yet'}
                    </b>
                  </div>
                </article>
              ))}
            </div>
            <div className="hidden overflow-hidden xl:block">
            <table className="w-full table-fixed border-collapse text-left text-xs">
              <colgroup>
                <col style={{ width: '24%' }} />
                <col style={{ width: '15%' }} />
                <col style={{ width: '11%' }} />
                <col style={{ width: '7%' }} />
                <col style={{ width: '7%' }} />
                <col style={{ width: '7%' }} />
                <col style={{ width: '7%' }} />
                <col style={{ width: '12%' }} />
                <col style={{ width: '10%' }} />
              </colgroup>
              <thead>
                <tr className="border-b border-brand/15 bg-mint/55 text-[11px] font-bold uppercase tracking-wider text-brand/90">
                  <SortableTh label="Student" sortKey="name" sort={sortsByView.Students} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                  <SortableTh label="Teacher" sortKey="teacher" sort={sortsByView.Students} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                  <SortableTh label="Status" sortKey="status" sort={sortsByView.Students} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                  <SortableTh label="Present" sortKey="present" defaultDir="desc" sort={sortsByView.Students} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                  <SortableTh label="Absent" sortKey="absent" defaultDir="desc" sort={sortsByView.Students} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                  <SortableTh label="Excused" sortKey="excused" defaultDir="desc" sort={sortsByView.Students} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                  <SortableTh label="Pending" sortKey="pending" defaultDir="desc" sort={sortsByView.Students} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                  <th className="px-4 py-3 align-middle">Coverups</th>
                  <SortableTh label="Rate" sortKey="rate" defaultDir="desc" sort={sortsByView.Students} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {studentSummaries.map(({ student, summary }) => (
                  <tr
                    key={student.id}
                    onClick={() => onOpenStudentCalendar?.(student)}
                    className="group cursor-pointer transition hover:bg-mint/25"
                  >
                    <td className="max-w-0 px-4 py-3 font-semibold text-ink">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <CalendarDays size={14} className="shrink-0 text-brand opacity-70 group-hover:opacity-100" />
                        <span className="min-w-0 flex-1 break-words group-hover:text-brand group-hover:underline">
                          <EntityHover kind="student" name={student.name} studentId={student.id} data={data} onOpen={onOpenQuickView || (() => onOpenStudentCalendar?.(student))}>
                            {student.name}
                          </EntityHover>
                        </span>
                        {go && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              go('Students', { selected: student });
                            }}
                            title="Open student profile"
                            aria-label="Open student profile"
                            className="grid size-5 place-items-center rounded text-muted transition hover:bg-mint hover:text-brand"
                          >
                            <ExternalLink size={12} />
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="max-w-0 px-4 py-3 text-muted">
                      {student.teacher && go ? (
                        <span className="block break-words" onClick={(e) => e.stopPropagation()}>
                          <EntityHover kind="teacher" name={student.teacher} data={data} onOpen={onOpenQuickView || openTeacher}>
                            {student.teacher}
                          </EntityHover>
                        </span>
                      ) : (
                        student.teacher || '—'
                      )}
                    </td>
                    <td className="px-4 py-3 align-middle">
                      <Badge status={student.status}>{student.status}</Badge>
                    </td>
                    <td className="px-4 py-3 font-semibold text-brand">{summary.present}</td>
                    <td className="px-4 py-3 font-semibold text-danger">{summary.absent}</td>
                    <td className="px-4 py-3 text-gold">{summary.excused}</td>
                    <td className="px-4 py-3 text-muted">{summary.pendingCount}</td>
                    <td className="px-4 py-3 text-[11px]">
                      {summary.coverupCompletedCount > 0 ||
                      summary.coverupScheduledCount > 0 ||
                      summary.needsCoverupCount > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {summary.coverupCompletedCount > 0 && (
                            <Badge status="Conducted">{summary.coverupCompletedCount} done</Badge>
                          )}
                          {summary.coverupScheduledCount > 0 && (
                            <Badge status="Coverup Class">{summary.coverupScheduledCount} booked</Badge>
                          )}
                          {summary.needsCoverupCount > 0 && (
                            <Badge status="Pending">{summary.needsCoverupCount} needed</Badge>
                          )}
                        </div>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-bold text-ink">
                      {summary.attendanceRate !== null ? `${summary.attendanceRate}%` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
              </>
            )}
          </div>
        )}
        {/* TEACHER SUMMARY VIEW */}
        {view === 'Teachers' && (
          <div className="overflow-hidden">
            {teacherSummaries.length === 0 ? (
              <EmptyState
                icon={ListChecks}
                title={search || teacherFilter !== 'All' ? 'No teachers match these filters' : 'No teacher attendance yet'}
                sub={search || teacherFilter !== 'All' ? 'Try another search or choose a different teacher.' : 'Teacher attendance summaries will appear here after classes are scheduled.'}
              />
            ) : (
              <>
            <div className="space-y-3 p-3 xl:hidden">
              {teacherSummaries.map(({ teacher, summary }) => (
                <article key={teacher.id} className="rounded-xl border border-line bg-white p-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 break-words text-sm font-bold text-ink">
                      {go ? (
                        <EntityHover kind="teacher" name={teacher.name} teacherId={teacher.id} data={data} onOpen={onOpenQuickView || (() => go('Teachers', { selected: teacher }))}>
                          {teacher.name}
                        </EntityHover>
                      ) : teacher.name}
                    </div>
                    <Badge status={teacher.status}>{teacher.status}</Badge>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {[
                      ['Students', summary.students.length],
                      ['Weekly classes', summary.slots.length],
                      ['Conducted', summary.conductedCount],
                      ['Demos', summary.demosConducted],
                      ['Pending', summary.pendingCount],
                      ['Today', summary.todaySessions.length],
                    ].map(([label, value]) => (
                      <div key={label} className="rounded-lg bg-pale/70 px-2.5 py-2">
                        <span className="block text-[10px] font-semibold text-muted">{label}</span>
                        <b className="mt-0.5 block text-sm text-ink">{value}</b>
                      </div>
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-muted">
                    Punctuality: <b className="text-ink">{summary.punctualityRate != null ? `${summary.punctualityRate}%` : '—'}</b>
                    {summary.punctualityRate != null && ` (${summary.teacherPresent} present · ${summary.teacherAbsent} absent · ${summary.teacherExcused} excused)`}
                  </p>
                </article>
              ))}
            </div>
            <div className="hidden overflow-hidden xl:block">
            <table className="w-full table-fixed border-collapse text-left text-xs">
              <colgroup>
                <col style={{ width: '18%' }} />
                <col style={{ width: '10%' }} />
                <col style={{ width: '8%' }} />
                <col style={{ width: '10%' }} />
                <col style={{ width: '14%' }} />
                <col style={{ width: '10%' }} />
                <col style={{ width: '16%' }} />
                <col style={{ width: '7%' }} />
                <col style={{ width: '7%' }} />
              </colgroup>
              <thead>
                <tr className="border-b border-brand/15 bg-mint/55 text-[11px] font-bold uppercase tracking-wider text-brand/90">
                  <SortableTh label="Teacher" sortKey="name" sort={sortsByView.Teachers} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                  <SortableTh label="Status" sortKey="status" sort={sortsByView.Teachers} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                  <SortableTh label="Students" sortKey="students" defaultDir="desc" sort={sortsByView.Teachers} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                  <SortableTh label="Weekly classes" sortKey="slots" defaultDir="desc" sort={sortsByView.Teachers} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                  <SortableTh label="Conducted (Payable)" sortKey="held" defaultDir="desc" sort={sortsByView.Teachers} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                  <SortableTh label="Demos (Unpaid)" sortKey="demos" defaultDir="desc" sort={sortsByView.Teachers} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                  <SortableTh label="Punctuality" sortKey="punctuality" defaultDir="desc" sort={sortsByView.Teachers} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                  <SortableTh label="Pending" sortKey="pending" defaultDir="desc" sort={sortsByView.Teachers} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                  <SortableTh label="Today" sortKey="today" defaultDir="desc" sort={sortsByView.Teachers} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {teacherSummaries.map(({ teacher, summary }) => (
                  <tr key={teacher.id} className="hover:bg-pale/50">
                    <td className="max-w-0 px-4 py-3 font-semibold text-ink">
                      {go ? (
                        <span className="block min-w-0 break-words font-semibold text-ink">
                          <EntityHover kind="teacher" name={teacher.name} teacherId={teacher.id} data={data} onOpen={onOpenQuickView || (() => go('Teachers', { selected: teacher }))}>
                            {teacher.name}
                          </EntityHover>
                        </span>
                      ) : (
                        <span className="block break-words">{teacher.name}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 align-middle">
                      <Badge status={teacher.status}>{teacher.status}</Badge>
                    </td>
                    <td className="px-4 py-3 font-semibold text-ink">{summary.students.length}</td>
                    <td className="px-4 py-3 text-muted">{summary.slots.length}</td>
                    <td className="px-4 py-3 font-semibold text-brand">{summary.conductedCount}</td>
                    <td className="px-4 py-3 text-ink">{summary.demosConducted}</td>
                    <td className="px-4 py-3 align-middle">
                      {summary.punctualityRate != null ? (
                        <span className="font-semibold text-ink">
                          {summary.punctualityRate}%{' '}
                          <small className="font-normal text-muted">
                            ({summary.teacherPresent}P/{summary.teacherAbsent}A/{summary.teacherExcused}E)
                          </small>
                        </span>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-gold">{summary.pendingCount}</td>
                    <td className="px-4 py-3 text-ink">{summary.todaySessions.length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
              </>
            )}
          </div>
        )}
      </Card>

      <div className="flex items-center gap-2 px-1 text-xs text-muted">
        <CircleHelp size={15} className="shrink-0" />
        <span>
          Attendance updates automatically from the weekly timetable. Marking any scheduled class saves it right away.
        </span>
      </div>
    </div>
  );
}
