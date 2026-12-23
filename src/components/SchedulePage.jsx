import React, { useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Copy,
  FileUp,
  PencilLine,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { WEEKDAYS, normalize, prettyDate, shiftDate, todayISO } from '../lib/constants.js';
import { sortItems, toggleSortState } from '../lib/sorting.js';
import { getDaySessions } from '../lib/syncEngine.js';
import { Badge, Button, Card, EmptyState, ModalShell, PageHeader, SortControl, SortableTh, TimeTag } from './ui.jsx';
import { KindTag } from './KindTag.jsx';
import { EntityHover } from './EntityHover.jsx';
import { alertAction, confirmAction } from './ConfirmDialog.jsx';
import { usePermissions } from '../lib/permissions.js';
import { buildScheduleItemMessage, buildScheduleListMessage, copyTextToClipboard } from '../lib/shareMessages.js';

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
  onDeleteRecord,
  onOpenQuickView,
  exportTable,
  fileRef,
  askPrompt,
  onNotify,
}) {
  const { canEdit, can } = usePermissions();
  const canSchedule = can ? can('attendance') : canEdit;
  const canDelete = can ? can('deleteRecords') : canEdit;
  const today = todayISO();
  const [tab, setTab] = useState(initialTab);
  const [detailItem, setDetailItem] = useState(null);

  // One schedule row can be a saved class (session), a weekly class (slot) or
  // a demo. Resolve the real record by ID first (a demo-type session is still
  // a session, not the demo record) so Edit always opens the right form and
  // Delete removes exactly what the row shows.
  const resolveScheduleItem = (item) => {
    if (!item) return null;
    const demoRec = (data.demos || []).find((d) => d.id === item.id);
    if (demoRec) return { table: 'demos', record: demoRec, label: demoRec.name || 'demo' };
    const sessionRec = (data.sessions || []).find((s) => s.id === item.id);
    if (sessionRec) return { table: 'sessions', record: sessionRec, label: sessionRec.name || sessionRec.student || 'class' };
    if (item.template) {
      const rec =
        (data.slots || []).find((s) => s.id === item.slotId) ||
        { id: item.slotId, studentName: item.name, teacher: item.teacher, time: item.time };
      return { table: 'slots', record: rec, label: rec.studentName || item.name || 'weekly class' };
    }
    if (item.weekday && !item.date) {
      return { table: 'slots', record: item, label: item.studentName || 'weekly class' };
    }
    return { table: 'sessions', record: item, label: item.name || item.student || 'class' };
  };

  const openScheduleEdit = (item) => {
    const target = resolveScheduleItem(item);
    if (!target) return;
    setDetailItem(null);
    setModal({ type: 'record', table: target.table, record: target.record });
  };

  const deleteScheduleItem = async (item) => {
    const target = resolveScheduleItem(item);
    if (!target) return;
    const { table, record, label } = target;
    if (table === 'sessions' && record.reviewed) {
      await alertAction({
        title: 'Attendance is confirmed',
        message: `${label}'s attendance is confirmed and locked. Reopen the confirmation first, then delete the class.`,
        tone: 'warning',
      });
      return;
    }
    const message =
      table === 'demos'
        ? `Delete the demo of ${label}? The demo is removed from the list. A linked student record is kept.`
        : table === 'slots'
          ? `Delete ${label}'s weekly class (${record.weekday || item.weekday || 'day'} ${record.time || item.time || ''})? Future classes from it stop; saved attendance stays in the records.`
          : `Delete ${label}'s class on ${prettyDate(record.date)} ${record.time || ''}? Any coverup already arranged for it stays in the Reschedule record.`;
    const ok = await confirmAction({
      title: 'Delete this schedule item?',
      message,
      tone: 'danger',
      confirmLabel: 'Delete',
    });
    if (!ok) return;
    setDetailItem(null);
    if (table === 'slots' && onDeleteSlot) onDeleteSlot(record);
    else onDeleteRecord?.(table, record);
  };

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

  const hasScheduleFilters = Boolean(
    teacherFilter !== 'All' || kindFilter !== 'All' || slotStatusFilter !== 'All' ||
    slotQuery.trim() || !includeReviewInWeekly
  );
  const clearScheduleFilters = () => {
    setKindFilter('All');
    setTeacherFilter('All');
    setSlotStatusFilter('All');
    setIncludeReviewInWeekly(true);
    setSlotQuery('');
  };

  const scheduleItemsToCopy = tab === 'Daily' ? dailyItems : tab === 'Weekly' ? weeklySlots : allSlots;
  const scheduleShareTitle = tab === 'Daily'
    ? `Class Schedule — ${prettyDate(date)}`
    : tab === 'Weekly' ? 'Weekly Class Timetable' : 'Recurring Classes';
  const copySchedule = async () => {
    const text = buildScheduleListMessage(scheduleItemsToCopy, {
      date: tab === 'Daily' ? date : '',
      title: scheduleShareTitle,
    });
    if (!text) {
      onNotify?.('There are no schedule details to copy for the current date and filters.');
      return;
    }
    const copied = await copyTextToClipboard(text);
    onNotify?.(copied ? `${scheduleShareTitle} copied — ready to paste.` : 'Could not copy the schedule. Please try again.');
  };
  const copyScheduleItem = async (item) => {
    const text = buildScheduleItemMessage(item, item.date || (tab === 'Daily' ? date : ''));
    const copied = await copyTextToClipboard(text);
    onNotify?.(copied ? 'Class details copied — ready to paste.' : 'Could not copy the class details. Please try again.');
  };

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="CLASSES & TIMETABLE"
        title="Class Timetable"
        sub="View daily classes, weekly timetable, and recurring class timings."
        primaryAction={
          <>
            <Button variant="soft" onClick={() => askPrompt('Check today and weekly schedule for teacher conflicts or gaps')}>
              <Sparkles size={14} /> Check Schedule Conflicts
            </Button>
            {canSchedule && <Button variant="primary" onClick={() => setModal(tab === 'Daily' ? { type: 'quick-add' } : { type: 'record', table: 'slots' })}>
              <Plus size={15} /> {tab === 'Daily' ? 'Add Class / Demo' : 'Add Weekly Class'}
            </Button>}
          </>
        }
        action={tab === 'Slots' ? (
          <>
            <Button variant="secondary" onClick={() => fileRef.current?.click()}>
              <FileUp size={14} /> Import
            </Button>
            <Button variant="secondary" onClick={() => exportTable('slots')}>
              <ArrowDownToLine size={14} /> Export
            </Button>
          </>
        ) : null}
      />

      <Card className="overflow-hidden">
        {/* Top Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 align-middle">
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

          <Button className="ml-auto" variant="secondary" onClick={copySchedule} disabled={!scheduleItemsToCopy.length}>
            <Copy size={14} /> Copy Schedule
          </Button>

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
              <div className="order-last ml-auto flex h-8 items-center gap-1.5 rounded-lg border border-line bg-pale px-2.5 max-sm:ml-0 max-sm:w-full">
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
            {hasScheduleFilters && (
              <Button size="sm" variant="secondary" onClick={clearScheduleFilters}>
                <RotateCcw size={13} /> Clear filters
              </Button>
            )}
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
                  canSchedule ? (
                    <Button variant="secondary" onClick={() => setModal({ type: 'quick-add' })}>
                      <Plus size={14} /> Add Class / Demo
                    </Button>
                  ) : null
                }
              />
            ) : (
              <>
                {/* Keep rows in cards until the timetable has enough room for every column. */}
                <div className="divide-y divide-line xl:hidden">
                  {dailyItems.map((x) => (
                    <div key={x.id} className="flex flex-col gap-2.5 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            {go && x.name ? (
                              <span className="text-sm font-bold text-ink">
                                <EntityHover kind={x.kind === 'Demo' ? 'demo' : 'student'} name={x.name} studentId={x.studentId || x.student} demoId={x.kind === 'Demo' ? x.id : undefined} data={data} onOpen={onOpenQuickView || (() => openStudentOrDemo(x))}>
                                  {x.name}
                                </EntityHover>
                              </span>
                            ) : (
                              <b className="text-sm font-bold text-ink">{x.name || '—'}</b>
                            )}
                            <KindTag item={x} label={x.kind} />
                          </div>
                          <div className="mt-1 text-xs text-muted">
                            Teacher:{' '}
                            {x.teacher && go ? (
                              <EntityHover kind="teacher" name={x.teacher} data={data} onOpen={onOpenQuickView || openTeacher}>
                                {x.teacher}
                              </EntityHover>
                            ) : (
                              x.teacher || 'Unassigned'
                            )}
                          </div>
                        </div>
                        <TimeTag t={x.time} />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <Badge status={x.studentMark || x.status}>{x.studentMark || x.status || 'Scheduled'}</Badge>
                        <div className="flex flex-wrap items-center gap-2">
                          <Button size="sm" variant="ghost" onClick={() => setDetailItem({ ...x, date })}>
                            Details
                          </Button>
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
                          {canSchedule && (
                            <Button size="sm" variant="secondary" onClick={() => openScheduleEdit(x)}>
                              <PencilLine size={13} /> Edit
                            </Button>
                          )}
                          {canDelete && (
                            <Button size="sm" variant="danger" onClick={() => deleteScheduleItem(x)}>
                              <Trash2 size={13} />
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Wide desktop table — explicit column widths keep controls readable. */}
                <div className="hidden overflow-hidden xl:block">
                  <table className="w-full table-fixed border-collapse text-left text-xs">
                    <colgroup>
                      <col className="w-[10%]" />
                      <col className="w-[9%]" />
                      <col className="w-[18%]" />
                      <col className="w-[16%]" />
                      <col className="w-[14%]" />
                      <col className="w-[33%]" />
                    </colgroup>
                    <thead>
                      <tr className="border-b border-brand/15 bg-mint/55 text-[11px] font-bold uppercase tracking-wider text-brand/90">
                        <SortableTh label="Time" sortKey="time" sort={sortsByTab.Daily} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                        <SortableTh label="Type" sortKey="kind" sort={sortsByTab.Daily} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                        <SortableTh label="Student" sortKey="name" sort={sortsByTab.Daily} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                        <SortableTh label="Teacher" sortKey="teacher" sort={sortsByTab.Daily} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                        <SortableTh label="Status" sortKey="status" sort={sortsByTab.Daily} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                        <th className="px-4 py-3 text-right align-middle">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {dailyItems.map((x) => (
                        <tr key={x.id} className="hover:bg-pale/50">
                          <td className="px-4 py-3 tabular-nums">
                            <TimeTag t={x.time} />
                          </td>
                          <td className="px-4 py-3 align-middle">
                            <KindTag item={x} label={x.kind} />
                          </td>
                          <td className="max-w-0 px-4 py-3 font-semibold text-ink">
                            <span className="block min-w-0 break-words">
                              {go && x.name ? (
                                <EntityHover kind={x.kind === 'Demo' ? 'demo' : 'student'} name={x.name} studentId={x.studentId || x.student} demoId={x.kind === 'Demo' ? x.id : undefined} data={data} onOpen={onOpenQuickView || (() => openStudentOrDemo(x))}>
                                  {x.name}
                                </EntityHover>
                              ) : (
                                x.name || '—'
                              )}
                            </span>
                          </td>
                          <td className="max-w-0 px-4 py-3 text-muted">
                            <span className="block break-words">
                              {x.teacher && go ? (
                                <EntityHover kind="teacher" name={x.teacher} data={data} onOpen={onOpenQuickView || openTeacher}>
                                  {x.teacher}
                                </EntityHover>
                              ) : (
                                x.teacher || 'Unassigned'
                              )}
                            </span>
                          </td>
                          <td className="px-4 py-3 align-middle">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge status={x.studentMark || x.status}>
                                {x.studentMark || x.status || 'Scheduled'}
                              </Badge>
                              {x.bookingCheck && x.bookingCheck !== 'Booked' && (
                                <Badge status={x.bookingCheck}>{x.bookingCheck}</Badge>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right align-middle">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              <Button size="sm" variant="ghost" onClick={() => setDetailItem({ ...x, date })}>
                                Details
                              </Button>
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
                              {canSchedule && (
                                <Button size="sm" variant="secondary" onClick={() => openScheduleEdit(x)}>
                                  <PencilLine size={13} /> Edit
                                </Button>
                              )}
                              {canDelete && (
                                <Button size="sm" variant="danger" onClick={() => deleteScheduleItem(x)}>
                                  <Trash2 size={13} />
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
                          onClick={() => setDetailItem(slot)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setDetailItem(slot);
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
                              <span className="mt-0.5 block break-words text-xs font-semibold text-ink" onClick={(e) => e.stopPropagation()}>
                                <EntityHover kind="student" name={slot.studentName} studentId={slot.studentId} data={data} onOpen={onOpenQuickView || (() => openStudentOrDemo(slot))}>
                                  {slot.studentName}
                                </EntityHover>
                              </span>
                            ) : (
                              <b className="mt-0.5 block break-words text-xs font-semibold text-ink">
                                {slot.studentName}
                              </b>
                            )}
                            {slot.teacher && go ? (
                              <span className="block break-words text-[11px]" onClick={(e) => e.stopPropagation()}>
                                <EntityHover kind="teacher" name={slot.teacher} data={data} onOpen={onOpenQuickView || openTeacher}>
                                  {slot.teacher}
                                </EntityHover>
                              </span>
                            ) : (
                              <small className="block break-words text-[11px] text-muted">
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
                  canSchedule ? (
                    <Button variant="primary" onClick={() => setModal({ type: 'record', table: 'slots' })}>
                      <Plus size={14} /> Add Weekly Class
                    </Button>
                  ) : null
                }
              />
            ) : (
              <>
                <div className="divide-y divide-line xl:hidden">
                  {allSlots.map((slot) => (
                    <div key={slot.id} className="flex items-center justify-between gap-3 p-4">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          {go && slot.studentName ? (
                            <span className="min-w-0 break-words text-sm font-bold text-ink">
                              <EntityHover kind="student" name={slot.studentName} studentId={slot.studentId} data={data} onOpen={onOpenQuickView || (() => openStudentOrDemo(slot))}>
                                {slot.studentName}
                              </EntityHover>
                            </span>
                          ) : (
                            <b className="min-w-0 break-words text-sm font-bold text-ink">{slot.studentName}</b>
                          )}
                          <Badge status={slot.status}>{slot.status}</Badge>
                        </div>
                        <div className="mt-1 break-words text-xs text-muted">
                          {slot.weekday} · <TimeTag t={slot.time} compact /> ·{' '}
                          {slot.teacher && go ? (
                            <EntityHover kind="teacher" name={slot.teacher} data={data} onOpen={onOpenQuickView || openTeacher}>
                              {slot.teacher}
                            </EntityHover>
                          ) : (
                            slot.teacher || 'Unassigned'
                          )}
                        </div>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <Button size="sm" variant="ghost" onClick={() => setDetailItem(slot)}>
                          Details
                        </Button>
                        {canSchedule && (
                          <>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => setModal({ type: 'record', table: 'slots', record: slot })}
                            >
                              Edit
                            </Button>
                            <Button size="sm" variant="danger" onClick={() => deleteScheduleItem(slot)}>
                              <Trash2 size={13} />
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="hidden overflow-hidden xl:block">
                  <table className="w-full table-fixed border-collapse text-left text-xs">
                    <colgroup>
                      <col className="w-[22%]" />
                      <col className="w-[18%]" />
                      <col className="w-[12%]" />
                      <col className="w-[12%]" />
                      <col className="w-[12%]" />
                      <col className="w-[24%]" />
                    </colgroup>
                    <thead>
                      <tr className="border-b border-brand/15 bg-mint/55 text-[11px] font-bold uppercase tracking-wider text-brand/90">
                        <SortableTh label="Student" sortKey="studentName" sort={sortsByTab.Slots} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                        <SortableTh label="Teacher" sortKey="teacher" sort={sortsByTab.Slots} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                        <SortableTh label="Weekday" sortKey="weekday" sort={sortsByTab.Slots} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                        <SortableTh label="Time" sortKey="time" sort={sortsByTab.Slots} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                        <SortableTh label="Status" sortKey="status" sort={sortsByTab.Slots} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                        <th className="px-4 py-3 text-right align-middle">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {allSlots.map((slot) => (
                        <tr key={slot.id} className="hover:bg-pale/50">
                          <td className="max-w-0 px-4 py-3 font-semibold text-ink">
                            <span className="block min-w-0 break-words">
                              {go && slot.studentName ? (
                                <EntityHover kind="student" name={slot.studentName} studentId={slot.studentId} data={data} onOpen={onOpenQuickView || (() => openStudentOrDemo(slot))}>
                                  {slot.studentName}
                                </EntityHover>
                              ) : (
                                slot.studentName
                              )}
                            </span>
                            <div className="break-all text-[10px] font-normal text-muted">{slot.id}</div>
                          </td>
                          <td className="max-w-0 px-4 py-3 text-ink">
                            <span className="block break-words">
                              {slot.teacher && go ? (
                                <EntityHover kind="teacher" name={slot.teacher} data={data} onOpen={onOpenQuickView || openTeacher}>
                                  {slot.teacher}
                                </EntityHover>
                              ) : (
                                slot.teacher || '—'
                              )}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-ink">{slot.weekday}</td>
                          <td className="px-4 py-3 tabular-nums">
                            <TimeTag t={slot.time} />
                          </td>
                          <td className="px-4 py-3 align-middle">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge status={slot.status}>{slot.status}</Badge>
                              {slot.setupCheck && slot.setupCheck !== 'Ready' && slot.setupCheck !== 'Closed' && (
                                <Badge status={slot.setupCheck}>{slot.setupCheck}</Badge>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right align-middle">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              <Button size="sm" variant="ghost" onClick={() => setDetailItem(slot)}>
                                Details
                              </Button>
                              {slot.status === 'Review' && onApproveSlot && slot.teacher && slot.time && (
                                <Button
                                  size="sm"
                                  variant="soft"
                                  onClick={() => onApproveSlot(slot)}
                                >
                                  <Check size={13} /> Activate
                                </Button>
                              )}
                              {canSchedule && (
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
                                  <Button size="sm" variant="danger" onClick={() => deleteScheduleItem(slot)}>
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

      {detailItem && (
        <ModalShell
          eyebrow="CLASS TIMETABLE"
          title={`${detailItem.kind || detailItem.type || 'Class'} Details`}
          sub={detailItem.name || detailItem.studentName || detailItem.student || 'Scheduled class'}
          onClose={() => setDetailItem(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => copyScheduleItem(detailItem)}>
                <Copy size={14} /> Copy Details
              </Button>
              {canDelete && (
                <Button variant="danger" onClick={() => deleteScheduleItem(detailItem)}>
                  <Trash2 size={14} /> Delete
                </Button>
              )}
              {canSchedule && (
                <Button variant="primary" onClick={() => openScheduleEdit(detailItem)}>
                  <PencilLine size={14} /> Edit Details
                </Button>
              )}
            </>
          }
        >
          <div className="divide-y divide-line rounded-xl border border-line bg-pale/40 px-3">
            <div className="py-2.5">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">Student</span>
              <b className="mt-0.5 block break-words text-xs text-ink">
                {detailItem.name || detailItem.studentName || detailItem.student || 'Not assigned'}
              </b>
            </div>
            <div className="py-2.5">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">Date / Day</span>
              <b className="mt-0.5 block break-words text-xs text-ink">
                {detailItem.date ? prettyDate(detailItem.date) : detailItem.weekday || 'Not set'}
              </b>
            </div>
            <div className="py-2.5">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">Time</span>
              <b className="mt-0.5 block break-words text-xs text-ink"><TimeTag t={detailItem.time} empty="Not set" /></b>
            </div>
            <div className="py-2.5">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">Teacher</span>
              <b className="mt-0.5 block break-words text-xs text-ink">{detailItem.teacher || 'Not assigned'}</b>
            </div>
            {(detailItem.course || detailItem.status || detailItem.studentMark || detailItem.teacherMark) && (
              <div className="flex flex-wrap gap-x-5 gap-y-2 py-2.5 text-xs">
                {detailItem.course && <span><b>Course:</b> {detailItem.course}</span>}
                {detailItem.status && <span><b>Status:</b> {detailItem.status}</span>}
                {detailItem.studentMark && <span><b>Student:</b> {detailItem.studentMark}</span>}
                {detailItem.teacherMark && <span><b>Teacher:</b> {detailItem.teacherMark}</span>}
              </div>
            )}
            {detailItem.makeupForDate && (
              <div className="py-2.5">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">Coverup for</span>
                <b className="mt-0.5 block break-words text-xs text-ink">{prettyDate(detailItem.makeupForDate)}</b>
              </div>
            )}
            {detailItem.notes && (
              <div className="py-2.5">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">Notes</span>
                <p className="mt-0.5 break-words text-xs leading-relaxed text-ink">{detailItem.notes}</p>
              </div>
            )}
          </div>
        </ModalShell>
      )}

      <div className="flex items-center gap-2 px-1 text-xs text-muted">
        <CircleHelp size={15} className="shrink-0" />
        <span>
          Updating a student&apos;s class days, teacher, or time automatically updates their weekly timetable and upcoming classes.
        </span>
      </div>
    </div>
  );
}
