import React, { useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  FileUp,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { WEEKDAYS, normalize, prettyDate, shiftDate, todayISO } from '../lib/constants.js';
import { sortItems, toggleSortState } from '../lib/sorting.js';
import { getDaySessions } from '../lib/syncEngine.js';
import { Badge, Button, Card, EmptyState, PageHeader, SortControl, SortableTh, TimeTag } from './ui.jsx';
import { usePermissions } from '../lib/permissions.js';

const SCHEDULE_SORTS = {
  Daily: [
    { key: 'time', label: 'Time', type: 'time', getValue: (x) => x.time },
    { key: 'kind', label: 'Type', type: 'text', getValue: (x) => x.kind },
    { key: 'name', label: 'Student', type: 'text', getValue: (x) => x.name },
    { key: 'teacher', label: 'Teacher', type: 'text', getValue: (x) => x.teacher },
    { key: 'status', label: 'Status', type: 'text', getValue: (x) => x.studentMark || x.status || 'Scheduled' },
  ],
  Weekly: [
    { key: 'time', label: 'Time', type: 'time', getValue: (x) => x.time },
    { key: 'studentName', label: 'Student', type: 'text', getValue: (x) => x.studentName },
    { key: 'teacher', label: 'Teacher', type: 'text', getValue: (x) => x.teacher },
    { key: 'status', label: 'Status', type: 'text', getValue: (x) => x.status },
  ],
  Slots: [
    { key: 'studentName', label: 'Student', type: 'text', getValue: (x) => x.studentName },
    { key: 'teacher', label: 'Teacher', type: 'text', getValue: (x) => x.teacher },
    {
      key: 'weekday',
      label: 'Weekday',
      type: 'weekday',
      getValue: (x) => x.weekday,
      tieBreakers: [{ type: 'time', getValue: (x) => x.time, dir: 'asc' }],
    },
    { key: 'time', label: 'Time', type: 'time', getValue: (x) => x.time },
    { key: 'status', label: 'Status', type: 'text', getValue: (x) => x.status },
  ],
};

export function SchedulePage({
  data,
  initialTab = 'Daily',
  go,
  setModal,
  onQuickMark,
  onCreateSessionFromTemplate,
  onApproveSlot,
  onDeleteSlot,
  exportTable,
  fileRef,
  askPrompt,
}) {
  const { canEdit } = usePermissions();
  const today = todayISO();
  const [tab, setTab] = useState(initialTab);

  const openTeacher = (name) => {
    if (!name || !go) return;
    const q = normalize(name);
    const matched = (data?.teachers || []).find((t) => normalize(t.name) === q);
    go('Teachers', matched ? { selected: matched } : {});
  };

  const openStudentOrDemo = (item) => {
    if (!go || !item) return;
    const isDemo = item.kind === 'Demo' || item.type === 'Demo';
    if (isDemo) {
      const q = normalize(item.name || item.studentName);
      const dm = (data?.demos || []).find((d) => normalize(d.id) === normalize(item.id) || (q && normalize(d.name) === q));
      go('Demos', dm ? { selected: dm } : {});
      return;
    }
    const q = normalize(item.studentName || item.name);
    const st = (data?.students || []).find(
      (s) => (item.studentId && s.id === item.studentId) || (item.student && s.id === item.student) || (q && normalize(s.name) === q)
    );
    go('Students', st ? { selected: st } : {});
  };
  const [date, setDate] = useState(today);
  const [kindFilter, setKindFilter] = useState('All');
  const [teacherFilter, setTeacherFilter] = useState('All');
  const [slotStatusFilter, setSlotStatusFilter] = useState('All');
  const [includeReviewInWeekly, setIncludeReviewInWeekly] = useState(true);
  const [slotQuery, setSlotQuery] = useState('');
  const [sortsByTab, setSortsByTab] = useState({
    Daily: { key: 'time', dir: 'asc' },
    Weekly: { key: 'time', dir: 'asc' },
    Slots: { key: 'weekday', dir: 'asc' },
  });

  const activeSort = sortsByTab[tab] || { key: 'time', dir: 'asc' };
  const activeSortOptions = SCHEDULE_SORTS[tab] || SCHEDULE_SORTS.Daily;
  const updateActiveSort = (next) =>
    setSortsByTab((prev) => ({ ...prev, [tab]: next }));
  const handleHeaderSort = (key, defaultDir = 'asc') =>
    setSortsByTab((prev) => ({
      ...prev,
      [tab]: toggleSortState(prev[tab], key, defaultDir),
    }));

  React.useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab]);

  const teacherNames = useMemo(() => {
    const names = new Set((data.teachers || []).map((t) => t.name).filter(Boolean));
    for (const sl of data.slots || []) if (sl.teacher) names.add(sl.teacher);
    return ['All', ...Array.from(names).sort()];
  }, [data.teachers, data.slots]);

  const dailyItems = useMemo(() => {
    const classes = getDaySessions(date, data).map((x) => ({ ...x, kind: 'Class' }));
    const demos = (data.demos || [])
      .filter((x) => x.date === date && x.status !== 'Cancelled')
      .map((x) => ({ ...x, kind: 'Demo' }));

    return sortItems(
      [...classes, ...demos]
        .filter((item) => kindFilter === 'All' || item.kind === kindFilter)
        .filter((item) => teacherFilter === 'All' || item.teacher === teacherFilter),
      sortsByTab.Daily,
      SCHEDULE_SORTS.Daily
    );
  }, [date, data, kindFilter, teacherFilter, sortsByTab.Daily]);

  const weeklySlots = useMemo(
    () =>
      (data.slots || [])
        .filter((x) =>
          includeReviewInWeekly ? ['Active', 'Review'].includes(x.status) : x.status === 'Active'
        )
        .filter((x) => teacherFilter === 'All' || x.teacher === teacherFilter)
        .filter(
          (x) =>
            !slotQuery.trim() ||
            [x.studentName, x.teacher, x.weekday, x.time, x.status].some((v) =>
              String(v || '').toLowerCase().includes(slotQuery.toLowerCase())
            )
        ),
    [data.slots, includeReviewInWeekly, teacherFilter, slotQuery]
  );

  const allSlots = useMemo(
    () =>
      sortItems(
        (data.slots || [])
          .filter((x) => slotStatusFilter === 'All' || x.status === slotStatusFilter)
          .filter((x) => teacherFilter === 'All' || x.teacher === teacherFilter)
          .filter(
            (x) =>
              !slotQuery.trim() ||
              [x.studentName, x.teacher, x.weekday, x.status, x.time, x.notes].some((v) =>
                String(v || '').toLowerCase().includes(slotQuery.toLowerCase())
              )
          ),
        sortsByTab.Slots,
        SCHEDULE_SORTS.Slots
      ),
    [data.slots, slotStatusFilter, teacherFilter, slotQuery, sortsByTab.Slots]
  );

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="CLASSES & TIMETABLE"
        title="Class Timetable"
        sub="View daily classes, weekly timetable, and recurring class timings."
        action={
          <>
            <Button
              variant="soft"
              onClick={() => askPrompt('Check today and weekly schedule for teacher conflicts or gaps')}
            >
              <Sparkles size={14} /> Check Schedule Conflicts
            </Button>
            {tab === 'Slots' && (
              <>
                <Button variant="secondary" onClick={() => fileRef.current?.click()}>
                  <FileUp size={14} /> Import
                </Button>
                <Button variant="secondary" onClick={() => exportTable('slots')}>
                  <ArrowDownToLine size={14} /> Export
                </Button>
              </>
            )}
            {canEdit && (
              <Button
                variant="primary"
                onClick={() =>
                  setModal(tab === 'Daily' ? { type: 'quick-add' } : { type: 'record', table: 'slots' })
                }
              >
                <Plus size={15} /> {tab === 'Daily' ? 'Add Class / Demo' : 'Add Weekly Class'}
              </Button>
            )}
          </>
        }
      />

      <Card className="overflow-hidden">
        {/* Top Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
          <div className="inline-flex flex-wrap rounded-lg border border-line bg-pale p-0.5">
            {[
              ['Daily', 'Daily Schedule'],
              ['Weekly', 'Weekly Timetable'],
              ['Slots', `Recurring Classes (${(data.slots || []).length})`],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  tab === key ? 'bg-white text-brand shadow-xs' : 'text-muted hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {tab === 'Daily' && (
              <>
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

                <div className="inline-flex flex-wrap rounded-lg border border-line bg-pale p-0.5">
                  {['All', 'Class', 'Demo'].map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setKindFilter(k)}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                        kindFilter === k ? 'bg-white text-brand shadow-2xs' : 'text-muted'
                      }`}
                    >
                      {k}
                    </button>
                  ))}
                </div>
              </>
            )}

            {tab === 'Weekly' && (
              <button
                type="button"
                onClick={() => setIncludeReviewInWeekly((v) => !v)}
                className={`h-8 rounded-lg border px-2.5 text-xs font-semibold transition ${
                  includeReviewInWeekly
                    ? 'border-gold/30 bg-[#f7f1e5] text-gold'
                    : 'border-line bg-white text-muted'
                }`}
              >
                {includeReviewInWeekly ? 'Showing Unconfirmed' : 'Confirmed Only'}
              </button>
            )}

            {tab === 'Slots' && (
              <select
                value={slotStatusFilter}
                onChange={(e) => setSlotStatusFilter(e.target.value)}
                className="h-8 rounded-lg border border-line bg-white px-2.5 text-xs font-medium text-ink outline-0"
              >
                <option value="All">All statuses</option>
                {['Active', 'Review', 'Paused', 'Closed'].map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            )}

            {tab !== 'Daily' && (
              <div className="flex h-8 items-center gap-1.5 rounded-lg border border-line bg-pale px-2.5">
                <Search size={14} className="text-muted" />
                <input
                  value={slotQuery}
                  onChange={(e) => setSlotQuery(e.target.value)}
                  placeholder="Filter student or weekday…"
                  className="w-36 border-0 bg-transparent text-xs text-ink outline-0 placeholder:text-muted sm:w-44"
                />
              </div>
            )}

            <select
              value={teacherFilter}
              onChange={(e) => setTeacherFilter(e.target.value)}
              className="h-8 rounded-lg border border-line bg-white px-2.5 text-xs font-medium text-ink outline-0 focus:border-brand-2"
            >
              {teacherNames.map((t) => (
                <option key={t} value={t}>
                  {t === 'All' ? 'All teachers' : t}
                </option>
              ))}
            </select>

            <SortControl
              options={activeSortOptions}
              sort={activeSort}
              onChange={updateActiveSort}
            />
          </div>
        </div>

        {/* DAILY VIEW */}
        {tab === 'Daily' && (
          <>
            {dailyItems.length === 0 ? (
              <EmptyState
                icon={CalendarDays}
                title={`Nothing scheduled for ${prettyDate(date)}`}
                sub="Add a class booking, book a demo, or change the teacher filter."
                action={
                  canEdit ? (
                    <Button variant="secondary" onClick={() => setModal({ type: 'quick-add' })}>
                      <Plus size={14} /> Add Class / Demo
                    </Button>
                  ) : null
                }
              />
            ) : (
              <>
                {/* Mobile Cards */}
                <div className="divide-y divide-line md:hidden">
                  {dailyItems.map((x) => (
                    <div key={x.id} className="flex flex-col gap-2.5 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            {go && x.name ? (
                              <button
                                type="button"
                                onClick={() => openStudentOrDemo(x)}
                                className="text-left text-sm font-bold text-ink underline-offset-2 hover:text-brand hover:underline"
                              >
                                {x.name}
                              </button>
                            ) : (
                              <b className="text-sm font-bold text-ink">{x.name || '—'}</b>
                            )}
                            <Badge status={x.kind === 'Demo' ? 'Scheduled' : 'Active'}>{x.kind}</Badge>
                          </div>
                          <div className="mt-1 text-xs text-muted">
                            Teacher:{' '}
                            {x.teacher && go ? (
                              <button
                                type="button"
                                onClick={() => openTeacher(x.teacher)}
                                className="text-brand-2 underline-offset-2 hover:text-brand hover:underline"
                              >
                                {x.teacher}
                              </button>
                            ) : (
                              x.teacher || 'Unassigned'
                            )}
                          </div>
                        </div>
                        <TimeTag t={x.time} />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <Badge status={x.studentMark || x.status}>{x.studentMark || x.status || 'Scheduled'}</Badge>
                        {x.template ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => onCreateSessionFromTemplate(x, date)}
                          >
                            <Plus size={13} /> Add to Attendance
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => go(x.kind === 'Demo' ? 'Demos' : 'Attendance')}
                          >
                            Open <ChevronRight size={14} />
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Table */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-brand/15 bg-mint/55 text-[11px] font-bold uppercase tracking-wider text-brand/90">
                        <SortableTh label="Time" sortKey="time" sort={sortsByTab.Daily} onSort={handleHeaderSort} className="px-4 py-3" />
                        <SortableTh label="Type" sortKey="kind" sort={sortsByTab.Daily} onSort={handleHeaderSort} className="px-4 py-3" />
                        <SortableTh label="Student" sortKey="name" sort={sortsByTab.Daily} onSort={handleHeaderSort} className="px-4 py-3" />
                        <SortableTh label="Teacher" sortKey="teacher" sort={sortsByTab.Daily} onSort={handleHeaderSort} className="px-4 py-3" />
                        <SortableTh label="Status" sortKey="status" sort={sortsByTab.Daily} onSort={handleHeaderSort} className="px-4 py-3" />
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {dailyItems.map((x) => (
                        <tr key={x.id} className="hover:bg-pale/50">
                          <td className="px-4 py-3 tabular-nums">
                            <TimeTag t={x.time} />
                          </td>
                          <td className="px-4 py-3">
                            <Badge status={x.kind === 'Demo' ? 'Scheduled' : 'Active'}>{x.kind}</Badge>
                          </td>
                          <td className="px-4 py-3 font-semibold text-ink">
                            {go && x.name ? (
                              <button
                                type="button"
                                onClick={() => openStudentOrDemo(x)}
                                className="text-left font-semibold text-ink underline-offset-2 hover:text-brand hover:underline"
                              >
                                {x.name}
                              </button>
                            ) : (
                              x.name || '—'
                            )}
                          </td>
                          <td className="px-4 py-3 text-muted">
                            {x.teacher && go ? (
                              <button
                                type="button"
                                onClick={() => openTeacher(x.teacher)}
                                className="text-left text-brand-2 underline-offset-2 hover:text-brand hover:underline"
                              >
                                {x.teacher}
                              </button>
                            ) : (
                              x.teacher || 'Unassigned'
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge status={x.studentMark || x.status}>
                                {x.studentMark || x.status || 'Scheduled'}
                              </Badge>
                              {x.bookingCheck && x.bookingCheck !== 'Booked' && (
                                <Badge status={x.bookingCheck}>{x.bookingCheck}</Badge>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {x.kind === 'Class' && onQuickMark && (
                                <>
                                  {['Present', 'Absent', 'Excused'].map((v) => (
                                    <button
                                      key={v}
                                      type="button"
                                      title={`Mark ${v}`}
                                      onClick={() => onQuickMark(x, 'studentMark', v)}
                                      className={`h-7 w-7 rounded-md border text-[11px] font-bold transition ${
                                        x.studentMark === v
                                          ? 'border-brand/40 bg-mint text-brand'
                                          : 'border-line bg-white text-muted hover:text-ink'
                                      }`}
                                    >
                                      {v[0]}
                                    </button>
                                  ))}
                                </>
                              )}
                              {x.template ? (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => onCreateSessionFromTemplate(x, date)}
                                >
                                  <Plus size={13} /> Mark Attendance
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => go(x.kind === 'Demo' ? 'Demos' : 'Attendance')}
                                >
                                  Open <ChevronRight size={14} />
                                </Button>
                              )}
                            </div>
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

        {/* WEEKLY TIMETABLE VIEW */}
        {tab === 'Weekly' && (
          <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
            {WEEKDAYS.map((day) => {
              const daySlots = sortItems(
                weeklySlots.filter((x) => x.weekday === day),
                sortsByTab.Weekly,
                SCHEDULE_SORTS.Weekly
              );
              return (
                <div
                  key={day}
                  className="flex min-h-[170px] flex-col overflow-hidden rounded-xl border border-line bg-pale/40"
                >
                  <div className="flex items-center justify-between border-b border-line bg-white px-3.5 py-2.5">
                    <b className="font-display text-xs font-bold text-ink">{day}</b>
                    <span className="rounded-md bg-pale px-2 py-0.5 text-[11px] font-semibold text-muted">
                      {daySlots.length}
                    </span>
                  </div>
                  <div className="flex-1 divide-y divide-line p-2">
                    {daySlots.length === 0 ? (
                      <div className="py-6 text-center text-xs text-muted">No classes</div>
                    ) : (
                      daySlots.map((slot) => (
                        <div
                          key={slot.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => setModal({ type: 'record', table: 'slots', record: slot })}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setModal({ type: 'record', table: 'slots', record: slot });
                            }
                          }}
                          className="flex w-full cursor-pointer items-start gap-2.5 rounded-lg px-2 py-2.5 text-left transition hover:bg-white"
                        >
                          <span className="mt-1 h-7 w-1 shrink-0 rounded-full bg-brand-2" />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-brand">
                              <TimeTag t={slot.time} empty="Time not set" compact />
                              {slot.status === 'Review' && (
                                <Badge status="Review" className="px-1.5 py-0 text-[9px]">
                                  Review
                                </Badge>
                              )}
                            </div>
                            {go && slot.studentName ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openStudentOrDemo(slot);
                                }}
                                className="mt-0.5 block max-w-full truncate text-left text-xs font-semibold text-ink underline-offset-2 hover:text-brand hover:underline"
                              >
                                {slot.studentName}
                              </button>
                            ) : (
                              <b className="mt-0.5 block truncate text-xs font-semibold text-ink">
                                {slot.studentName}
                              </b>
                            )}
                            {slot.teacher && go ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openTeacher(slot.teacher);
                                }}
                                className="block max-w-full truncate text-left text-[11px] text-brand-2 underline-offset-2 hover:text-brand hover:underline"
                              >
                                {slot.teacher}
                              </button>
                            ) : (
                              <small className="block truncate text-[11px] text-muted">
                                {slot.teacher || 'No teacher'}
                              </small>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ALL SLOTS MANAGEMENT VIEW */}
        {tab === 'Slots' && (
          <>
            {allSlots.length === 0 ? (
              <EmptyState
                icon={CalendarDays}
                title="No weekly classes match"
                sub="Add a weekly class or clear your search filter."
                action={
                  canEdit ? (
                    <Button variant="primary" onClick={() => setModal({ type: 'record', table: 'slots' })}>
                      <Plus size={14} /> Add Weekly Class
                    </Button>
                  ) : null
                }
              />
            ) : (
              <>
                <div className="divide-y divide-line md:hidden">
                  {allSlots.map((slot) => (
                    <div key={slot.id} className="flex items-center justify-between gap-3 p-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          {go && slot.studentName ? (
                            <button
                              type="button"
                              onClick={() => openStudentOrDemo(slot)}
                              className="truncate text-left text-sm font-bold text-ink underline-offset-2 hover:text-brand hover:underline"
                            >
                              {slot.studentName}
                            </button>
                          ) : (
                            <b className="truncate text-sm font-bold text-ink">{slot.studentName}</b>
                          )}
                          <Badge status={slot.status}>{slot.status}</Badge>
                        </div>
                        <div className="mt-1 text-xs text-muted">
                          {slot.weekday} · <TimeTag t={slot.time} compact /> ·{' '}
                          {slot.teacher && go ? (
                            <button
                              type="button"
                              onClick={() => openTeacher(slot.teacher)}
                              className="text-brand-2 underline-offset-2 hover:text-brand hover:underline"
                            >
                              {slot.teacher}
                            </button>
                          ) : (
                            slot.teacher || 'Unassigned'
                          )}
                        </div>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        {canEdit && (
                          <>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => setModal({ type: 'record', table: 'slots', record: slot })}
                            >
                              Edit
                            </Button>
                            <Button size="sm" variant="danger" onClick={() => onDeleteSlot(slot)}>
                              <Trash2 size={13} />
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-brand/15 bg-mint/55 text-[11px] font-bold uppercase tracking-wider text-brand/90">
                        <SortableTh label="Student" sortKey="studentName" sort={sortsByTab.Slots} onSort={handleHeaderSort} className="px-4 py-3" />
                        <SortableTh label="Teacher" sortKey="teacher" sort={sortsByTab.Slots} onSort={handleHeaderSort} className="px-4 py-3" />
                        <SortableTh label="Weekday" sortKey="weekday" sort={sortsByTab.Slots} onSort={handleHeaderSort} className="px-4 py-3" />
                        <SortableTh label="Time" sortKey="time" sort={sortsByTab.Slots} onSort={handleHeaderSort} className="px-4 py-3" />
                        <SortableTh label="Status" sortKey="status" sort={sortsByTab.Slots} onSort={handleHeaderSort} className="px-4 py-3" />
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {allSlots.map((slot) => (
                        <tr key={slot.id} className="hover:bg-pale/50">
                          <td className="px-4 py-3 font-semibold text-ink">
                            {go && slot.studentName ? (
                              <button
                                type="button"
                                onClick={() => openStudentOrDemo(slot)}
                                className="text-left font-semibold text-ink underline-offset-2 hover:text-brand hover:underline"
                              >
                                {slot.studentName}
                              </button>
                            ) : (
                              slot.studentName
                            )}
                            <div className="text-[10px] font-normal text-muted">{slot.id}</div>
                          </td>
                          <td className="px-4 py-3 text-ink">
                            {slot.teacher && go ? (
                              <button
                                type="button"
                                onClick={() => openTeacher(slot.teacher)}
                                className="text-left text-brand-2 underline-offset-2 hover:text-brand hover:underline"
                              >
                                {slot.teacher}
                              </button>
                            ) : (
                              slot.teacher || '—'
                            )}
                          </td>
                          <td className="px-4 py-3 text-ink">{slot.weekday}</td>
                          <td className="px-4 py-3 tabular-nums">
                            <TimeTag t={slot.time} />
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge status={slot.status}>{slot.status}</Badge>
                              {slot.setupCheck && slot.setupCheck !== 'Ready' && slot.setupCheck !== 'Closed' && (
                                <Badge status={slot.setupCheck}>{slot.setupCheck}</Badge>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex gap-1.5">
                              {slot.status === 'Review' && onApproveSlot && slot.teacher && slot.time && (
                                <Button
                                  size="sm"
                                  variant="soft"
                                  onClick={() => onApproveSlot(slot)}
                                >
                                  <Check size={13} /> Activate
                                </Button>
                              )}
                              {canEdit && (
                                <>
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() =>
                                      setModal({ type: 'record', table: 'slots', record: slot })
                                    }
                                  >
                                    Edit
                                  </Button>
                                  <Button size="sm" variant="danger" onClick={() => onDeleteSlot(slot)}>
                                    <Trash2 size={13} />
                                  </Button>
                                </>
                              )}
                            </div>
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
      </Card>

      <div className="flex items-center gap-2 px-1 text-xs text-muted">
        <CircleHelp size={15} className="shrink-0" />
        <span>
          Updating a student&apos;s class days, teacher, or time automatically updates their weekly timetable and upcoming classes.
        </span>
      </div>
    </div>
  );
}
