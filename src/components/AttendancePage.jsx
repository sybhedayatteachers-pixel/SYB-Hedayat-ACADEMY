import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  CalendarPlus,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  ExternalLink,
  ListChecks,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import { normalize, prettyDate, shiftDate, todayISO } from '../lib/constants.js';
import { sortItems, toggleSortState } from '../lib/sorting.js';
import {
  findStudentFor,
  getAllCoverupOverview,
  getDaySessions,
  getOverdueSessions,
  getStudentCoverupLedger,
  getStudentSummary,
  getTeacherSummary,
  isSessionConducted,
  sessionStudentName,
} from '../lib/syncEngine.js';
import { Badge, Button, Card, EmptyState, PageHeader, SortControl, SortableTh, TimeTag } from './ui.jsx';
import { usePermissions } from '../lib/permissions.js';

const stateOf = (r) => r.studentMark || r.teacherMark || 'Pending';

const ATTENDANCE_SORTS = {
  Day: [
    { key: 'time', label: 'Time', type: 'time', getValue: (r) => r.time },
    { key: 'student', label: 'Student', type: 'text', getValue: (r) => sessionStudentName(r) },
    { key: 'teacher', label: 'Teacher', type: 'text', getValue: (r) => r.teacher },
    { key: 'studentMark', label: 'Student Attendance', type: 'text', getValue: (r) => r.studentMark || 'Pending' },
    { key: 'teacherMark', label: 'Teacher Attendance', type: 'text', getValue: (r) => r.teacherMark || 'Pending' },
    { key: 'reviewed', label: 'Confirmed', type: 'boolean', defaultDir: 'desc', getValue: (r) => Boolean(r.reviewed) },
    { key: 'status', label: 'Status', type: 'text', getValue: (r) => (r.template ? 'Scheduled' : stateOf(r)) },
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
  setModal,
  askPrompt,
}) {
  const { canEdit } = usePermissions();
  const today = todayISO();
  const [date, setDate] = useState(initialDate || today);
  const [view, setView] = useState(initialView || 'Day');
  const [search, setSearch] = useState('');
  const [teacherFilter, setTeacherFilter] = useState('All');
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
        const st = stateOf(r);
        if (st === 'Present') a.present++;
        else if (st === 'Absent') a.absent++;
        else if (st === 'Excused') a.excused++;
        else a.pending++;
        return a;
      },
      { total: 0, present: 0, absent: 0, excused: 0, pending: 0 }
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

  const MarkButtons = ({ row, field }) => {
    if (!canEdit) {
      return (
        <span className="inline-flex h-8 items-center rounded-lg border border-line bg-pale px-2.5 text-xs font-semibold text-muted">
          {row[field] || 'Pending'}
        </span>
      );
    }
    return (
    <div className="inline-flex gap-1">
      {['Present', 'Absent', 'Excused'].map((v) => {
        const active = row[field] === v;
        const activeCls =
          v === 'Present'
            ? 'border-brand/50 bg-mint text-brand'
            : v === 'Absent'
              ? 'border-danger/50 bg-danger/10 text-danger'
              : 'border-gold/50 bg-[#fdf4e4] text-gold';
        return (
          <button
            key={v}
            type="button"
            title={v}
            onClick={() => onMark(row, field, v)}
            className={`h-8 w-8 rounded-lg border text-xs font-bold transition ${
              active
                ? activeCls
                : 'border-line bg-white text-muted hover:border-brand/30 hover:text-ink'
            }`}
          >
            {v[0]}
          </button>
        );
      })}
    </div>
    );
  };

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="DAILY WORK"
        title="Attendance"
        sub="Mark student and teacher attendance, clear unmarked past classes, and track attendance rates."
        action={
          <>
            <Button
              variant="soft"
              onClick={() => askPrompt("Summarize today's attendance and unmarked classes")}
            >
              <Sparkles size={14} /> Attendance Summary
            </Button>
            {canEdit && (
              <Button
                variant="primary"
                onClick={() =>
                  setModal({ type: 'record', table: 'sessions', record: { date, type: 'Class', status: 'Pending' } })
                }
              >
                <Plus size={15} /> Add Class
              </Button>
            )}
          </>
        }
      />

      <Card className="overflow-hidden">
        {/* Controls Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex flex-wrap rounded-lg border border-line bg-pale p-0.5">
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
            <div className="flex h-8 items-center gap-1.5 rounded-lg border border-line bg-pale px-2.5">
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

            {view === 'Day' && templatesCount > 0 && canEdit && (
              <Button size="sm" variant="secondary" onClick={() => onCreateDay(date)}>
                <Plus size={14} /> Load Scheduled Classes ({templatesCount})
              </Button>
            )}
            {view === 'Day' && dayRows.length > 0 && canEdit && (
              <Button
                size="sm"
                variant="primary"
                onClick={() => onMarkAllPresent(date, teacherFilter === 'All' ? '' : teacherFilter)}
              >
                <CheckCheck size={14} /> Mark all present
              </Button>
            )}
          </div>
        </div>

        {/* 7-day selector strip */}
        {(view === 'Day' || view === 'Week') && (
          <div className="grid grid-cols-7 gap-1 border-b border-line bg-pale/50 px-2.5 py-2.5 sm:gap-2 sm:px-4 sm:py-3">
            {weekDates.map((d) => {
              const r = getDaySessions(d, data);
              const t = tally(r);
              const active = d === date;
              const isToday = d === today;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    setDate(d);
                    setView('Day');
                  }}
                  className={`flex min-w-0 flex-col items-center justify-center rounded-xl border px-1 py-1.5 text-center transition sm:px-2 sm:py-2 ${
                    active
                      ? 'border-brand bg-mint/70 shadow-xs'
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
        )}

        {/* DAY VIEW */}
        {view === 'Day' && (
          <>
            <div className="grid grid-cols-2 gap-2.5 border-b border-line p-4 sm:grid-cols-5">
              {[
                ['Total Classes', stats.total, 'text-ink'],
                ['Present', stats.present, 'text-brand'],
                ['Absent', stats.absent, 'text-danger'],
                ['Excused', stats.excused, 'text-gold'],
                ['Pending', stats.pending, 'text-gold'],
              ].map(([label, val, cls]) => (
                <div key={label} className="rounded-xl border border-line bg-pale/60 px-3 py-2.5">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">
                    {label}
                  </span>
                  <b className={`mt-1 block font-display text-xl font-bold ${cls}`}>{val}</b>
                </div>
              ))}
            </div>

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
                {/* Mobile Cards */}
                <div className="divide-y divide-line md:hidden">
                  {dayRows.map((r) => (
                    <div key={r.id} className="space-y-3 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openStudentCalForRow(r)}
                              className="text-left text-sm font-bold text-ink underline-offset-2 hover:text-brand hover:underline"
                            >
                              {sessionStudentName(r)}
                            </button>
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
                            {r.type === 'Coverup' && <Badge status="Coverup Class">Coverup</Badge>}
                          </div>
                          <div className="mt-0.5 text-xs text-muted">
                            {r.teacher && go ? (
                              <button
                                type="button"
                                onClick={() => openTeacher(r.teacher)}
                                className="text-brand-2 underline-offset-2 hover:text-brand hover:underline"
                              >
                                {r.teacher}
                              </button>
                            ) : (
                              r.teacher || 'Unassigned'
                            )}{' '}
                            · <TimeTag t={r.time} compact />
                            {r.type === 'Coverup' && r.makeupForDate && (
                              <span> · For {prettyDate(r.makeupForDate)}</span>
                            )}
                          </div>
                        </div>
                        <Badge status={r.template ? 'Scheduled' : stateOf(r)}>
                          {r.template ? 'Scheduled' : stateOf(r)}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-semibold text-muted">Student:</span>
                          <MarkButtons row={r} field="studentMark" />
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-semibold text-muted">Teacher:</span>
                          <MarkButtons row={r} field="teacherMark" />
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {r.type !== 'Demo' && onToggleConducted && (
                            <button
                              type="button"
                              onClick={() => onToggleConducted(r)}
                              className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition ${
                                isSessionConducted(r)
                                  ? 'border-brand/40 bg-mint text-brand'
                                  : 'border-line bg-white text-muted hover:text-ink'
                              }`}
                            >
                              <Check size={12} /> {isSessionConducted(r) ? 'Conducted' : 'Not Conducted'}
                            </button>
                          )}
                        </div>
                        {r.type !== 'Demo' &&
                          r.type !== 'Coverup' &&
                          (r.studentMark === 'Absent' || r.studentMark === 'Excused') &&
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

                {/* Desktop Table */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-brand/15 bg-mint/55 text-[11px] font-bold uppercase tracking-wider text-brand/90">
                        <SortableTh label="Time" sortKey="time" sort={sortsByView.Day} onSort={handleHeaderSort} className="px-4 py-3" />
                        <SortableTh label="Student" sortKey="student" sort={sortsByView.Day} onSort={handleHeaderSort} className="px-4 py-3" />
                        <SortableTh label="Teacher" sortKey="teacher" sort={sortsByView.Day} onSort={handleHeaderSort} className="px-4 py-3" />
                        <SortableTh label="Student" sortKey="studentMark" sort={sortsByView.Day} onSort={handleHeaderSort} className="px-4 py-3" />
                        <SortableTh label="Teacher" sortKey="teacherMark" sort={sortsByView.Day} onSort={handleHeaderSort} className="px-4 py-3" />
                        <th className="px-4 py-3">Conducted (Payable)</th>
                        <SortableTh label="Confirmed" sortKey="reviewed" defaultDir="desc" sort={sortsByView.Day} onSort={handleHeaderSort} className="px-4 py-3" />
                        <SortableTh label="Status" sortKey="status" sort={sortsByView.Day} onSort={handleHeaderSort} className="px-4 py-3" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {dayRows.map((r) => (
                        <tr key={r.id} className="hover:bg-pale/50">
                          <td className="px-4 py-3 tabular-nums">
                            <TimeTag t={r.time} />
                          </td>
                          <td className="px-4 py-3 font-semibold text-ink">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openStudentCalForRow(r)}
                                className="inline-flex items-center gap-1.5 text-left font-semibold text-ink underline-offset-2 hover:text-brand hover:underline"
                                title="Open student attendance calendar"
                              >
                                <span>{sessionStudentName(r)}</span>
                              </button>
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
                              {r.type === 'Coverup' && <Badge status="Coverup Class">Coverup</Badge>}
                            </div>
                            {r.type === 'Coverup' && r.makeupForDate && (
                              <div className="mt-0.5 text-[10px] font-normal text-muted">
                                Missed: {prettyDate(r.makeupForDate)}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-muted">
                            {r.teacher && go ? (
                              <button
                                type="button"
                                onClick={() => openTeacher(r.teacher)}
                                className="text-left text-brand-2 underline-offset-2 hover:text-brand hover:underline"
                              >
                                {r.teacher}
                              </button>
                            ) : (
                              r.teacher || 'Unassigned'
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <MarkButtons row={r} field="studentMark" />
                          </td>
                          <td className="px-4 py-3">
                            <MarkButtons row={r} field="teacherMark" />
                          </td>
                          <td className="px-4 py-3">
                            {r.type === 'Demo' ? (
                              <Badge status="Demo Class">Unpaid demo</Badge>
                            ) : onToggleConducted ? (
                              <button
                                type="button"
                                onClick={() => onToggleConducted(r)}
                                className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition ${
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
                          <td className="px-4 py-3">
                            {onToggleReviewed && (
                              <button
                                type="button"
                                onClick={() => onToggleReviewed(r)}
                                className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition ${
                                  r.reviewed
                                    ? 'border-brand/40 bg-mint text-brand'
                                    : 'border-line bg-white text-muted hover:text-ink'
                                }`}
                              >
                                <Check size={12} /> {r.reviewed ? 'Confirmed' : 'Confirm'}
                              </button>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge status={r.template ? 'Scheduled' : stateOf(r)}>
                                {r.template ? 'Scheduled' : stateOf(r)}
                              </Badge>
                              {r.bookingCheck && r.bookingCheck !== 'Booked' && (
                                <Badge status={r.bookingCheck}>{r.bookingCheck}</Badge>
                              )}
                              {r.type !== 'Demo' &&
                                r.type !== 'Coverup' &&
                                (r.studentMark === 'Absent' || r.studentMark === 'Excused') &&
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
                    <span className="text-gold">{t.pending} Pending</span>
                  </div>
                  <small className="text-[11px] text-muted">
                    {r.length} class{r.length === 1 ? '' : 'es'}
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
                <div className="divide-y divide-line md:hidden">
                  {overdue.map((r) => (
                    <div key={r.id} className="space-y-2.5 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <b className="text-sm font-bold text-ink">{sessionStudentName(r)}</b>
                          <div className="mt-0.5 text-xs text-muted">
                            {prettyDate(r.date)} · {r.teacher || 'Unassigned'}
                          </div>
                        </div>
                        <Badge status="Pending">Overdue</Badge>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-semibold text-muted">Student:</span>
                          <MarkButtons row={r} field="studentMark" />
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-semibold text-muted">Teacher:</span>
                          <MarkButtons row={r} field="teacherMark" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-brand/15 bg-mint/55 text-[11px] font-bold uppercase tracking-wider text-brand/90">
                        <SortableTh label="Date" sortKey="date" defaultDir="desc" sort={sortsByView.Overdue} onSort={handleHeaderSort} className="px-4 py-3" />
                        <SortableTh label="Student" sortKey="student" sort={sortsByView.Overdue} onSort={handleHeaderSort} className="px-4 py-3" />
                        <SortableTh label="Teacher" sortKey="teacher" sort={sortsByView.Overdue} onSort={handleHeaderSort} className="px-4 py-3" />
                        <SortableTh label="Student" sortKey="studentMark" sort={sortsByView.Overdue} onSort={handleHeaderSort} className="px-4 py-3" />
                        <SortableTh label="Teacher" sortKey="teacherMark" sort={sortsByView.Overdue} onSort={handleHeaderSort} className="px-4 py-3" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {overdue.map((r) => (
                        <tr key={r.id} className="hover:bg-pale/50">
                          <td className="px-4 py-3 font-semibold tabular-nums text-ink">
                            {prettyDate(r.date)}
                          </td>
                          <td className="px-4 py-3 font-semibold text-ink">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openStudentCalForRow(r)}
                                className="text-left font-semibold text-ink underline-offset-2 hover:text-brand hover:underline"
                              >
                                {sessionStudentName(r)}
                              </button>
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
                          <td className="px-4 py-3 text-muted">
                            {r.teacher && go ? (
                              <button
                                type="button"
                                onClick={() => openTeacher(r.teacher)}
                                className="text-left text-brand-2 underline-offset-2 hover:text-brand hover:underline"
                              >
                                {r.teacher}
                              </button>
                            ) : (
                              r.teacher || 'Unassigned'
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <MarkButtons row={r} field="studentMark" />
                          </td>
                          <td className="px-4 py-3">
                            <MarkButtons row={r} field="teacherMark" />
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
              <div className="rounded-xl border border-gold/25 bg-[#fbf7ec] px-4 py-3">
                <span className="text-[11px] font-bold uppercase tracking-wider text-gold">
                  Missed Classes Needing Coverup
                </span>
                <b className="mt-1 block font-display text-2xl font-extrabold text-ink">
                  {coverupOverview.counts.needsCoverup}
                </b>
              </div>
              <div className="rounded-xl border border-brand-2/25 bg-[#edf2f2] px-4 py-3">
                <span className="text-[11px] font-bold uppercase tracking-wider text-brand-2">
                  Scheduled Coverups
                </span>
                <b className="mt-1 block font-display text-2xl font-extrabold text-ink">
                  {coverupOverview.counts.scheduled}
                </b>
              </div>
              <div className="rounded-xl border border-brand/25 bg-mint/60 px-4 py-3">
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
                sub="Whenever a regular class is marked Absent or Excused, you can book a synced coverup in a free 1-hour teacher window."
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
                            <button
                              type="button"
                              onClick={() =>
                                onOpenStudentCalendar?.(student, { initialDate: missedSession.date })
                              }
                              className="font-bold text-ink hover:text-brand hover:underline"
                            >
                              {student.name}
                            </button>
                            <div className="mt-0.5 text-muted">
                              Missed on <b>{prettyDate(missedSession.date)}</b> ({missedSession.studentMark}) ·{' '}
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
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenStudentCalendar?.(student, { initialDate: coverupSession.date })
                                }
                                className="font-bold text-ink hover:text-brand hover:underline"
                              >
                                {student.name}
                              </button>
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
                            <MarkButtons row={coverupSession} field="studentMark" />
                            <MarkButtons row={coverupSession} field="teacherMark" />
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
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenStudentCalendar?.(student, { initialDate: coverupSession.date })
                                }
                                className="font-bold text-ink hover:text-brand hover:underline"
                              >
                                {student.name}
                              </button>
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
          <div className="overflow-x-auto">
            <div className="border-b border-line bg-pale/50 px-4 py-2 text-[11px] text-muted">
              Click any student row to open their monthly attendance calendar (showing class days, disabled off-days, teacher details, and coverups).
            </div>
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-brand/15 bg-mint/55 text-[11px] font-bold uppercase tracking-wider text-brand/90">
                  <SortableTh label="Student" sortKey="name" sort={sortsByView.Students} onSort={handleHeaderSort} className="px-4 py-3" />
                  <SortableTh label="Teacher" sortKey="teacher" sort={sortsByView.Students} onSort={handleHeaderSort} className="px-4 py-3" />
                  <SortableTh label="Status" sortKey="status" sort={sortsByView.Students} onSort={handleHeaderSort} className="px-4 py-3" />
                  <SortableTh label="Present" sortKey="present" defaultDir="desc" sort={sortsByView.Students} onSort={handleHeaderSort} className="px-4 py-3" />
                  <SortableTh label="Absent" sortKey="absent" defaultDir="desc" sort={sortsByView.Students} onSort={handleHeaderSort} className="px-4 py-3" />
                  <SortableTh label="Excused" sortKey="excused" defaultDir="desc" sort={sortsByView.Students} onSort={handleHeaderSort} className="px-4 py-3" />
                  <SortableTh label="Pending" sortKey="pending" defaultDir="desc" sort={sortsByView.Students} onSort={handleHeaderSort} className="px-4 py-3" />
                  <th className="px-4 py-3">Coverups</th>
                  <SortableTh label="Rate" sortKey="rate" defaultDir="desc" sort={sortsByView.Students} onSort={handleHeaderSort} className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {studentSummaries.map(({ student, summary }) => (
                  <tr
                    key={student.id}
                    onClick={() => onOpenStudentCalendar?.(student)}
                    className="group cursor-pointer transition hover:bg-mint/25"
                  >
                    <td className="px-4 py-3 font-semibold text-ink">
                      <div className="flex items-center gap-2">
                        <CalendarDays size={14} className="shrink-0 text-brand opacity-70 group-hover:opacity-100" />
                        <span className="group-hover:text-brand group-hover:underline">{student.name}</span>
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
                    <td className="px-4 py-3 text-muted">
                      {student.teacher && go ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openTeacher(student.teacher);
                          }}
                          className="text-left text-brand-2 underline-offset-2 hover:text-brand hover:underline"
                        >
                          {student.teacher}
                        </button>
                      ) : (
                        student.teacher || '—'
                      )}
                    </td>
                    <td className="px-4 py-3">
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
        )}
        {/* TEACHER SUMMARY VIEW */}
        {view === 'Teachers' && (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-brand/15 bg-mint/55 text-[11px] font-bold uppercase tracking-wider text-brand/90">
                  <SortableTh label="Teacher" sortKey="name" sort={sortsByView.Teachers} onSort={handleHeaderSort} className="px-4 py-3" />
                  <SortableTh label="Status" sortKey="status" sort={sortsByView.Teachers} onSort={handleHeaderSort} className="px-4 py-3" />
                  <SortableTh label="Students" sortKey="students" defaultDir="desc" sort={sortsByView.Teachers} onSort={handleHeaderSort} className="px-4 py-3" />
                  <SortableTh label="Weekly classes" sortKey="slots" defaultDir="desc" sort={sortsByView.Teachers} onSort={handleHeaderSort} className="px-4 py-3" />
                  <SortableTh label="Conducted (Payable)" sortKey="held" defaultDir="desc" sort={sortsByView.Teachers} onSort={handleHeaderSort} className="px-4 py-3" />
                  <SortableTh label="Demos (Unpaid)" sortKey="demos" defaultDir="desc" sort={sortsByView.Teachers} onSort={handleHeaderSort} className="px-4 py-3" />
                  <SortableTh label="Punctuality" sortKey="punctuality" defaultDir="desc" sort={sortsByView.Teachers} onSort={handleHeaderSort} className="px-4 py-3" />
                  <SortableTh label="Pending" sortKey="pending" defaultDir="desc" sort={sortsByView.Teachers} onSort={handleHeaderSort} className="px-4 py-3" />
                  <SortableTh label="Today" sortKey="today" defaultDir="desc" sort={sortsByView.Teachers} onSort={handleHeaderSort} className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {teacherSummaries.map(({ teacher, summary }) => (
                  <tr key={teacher.id} className="hover:bg-pale/50">
                    <td className="px-4 py-3 font-semibold text-ink">
                      {go ? (
                        <button
                          type="button"
                          onClick={() => go('Teachers', { selected: teacher })}
                          className="text-left font-semibold text-ink underline-offset-2 hover:text-brand hover:underline"
                        >
                          {teacher.name}
                        </button>
                      ) : (
                        teacher.name
                      )}
                      <div className="text-[10px] font-normal text-muted">{teacher.id}</div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge status={teacher.status}>{teacher.status}</Badge>
                    </td>
                    <td className="px-4 py-3 font-semibold text-ink">{summary.students.length}</td>
                    <td className="px-4 py-3 text-muted">{summary.slots.length}</td>
                    <td className="px-4 py-3 font-semibold text-brand">{summary.conductedCount}</td>
                    <td className="px-4 py-3 text-ink">{summary.demosConducted}</td>
                    <td className="px-4 py-3">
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
