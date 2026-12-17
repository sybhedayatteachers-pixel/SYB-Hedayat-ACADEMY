import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock3,
  ExternalLink,
  ListChecks,
  MapPin,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Users,
  Video,
  X,
  Copy,
  Download,
  FileUp,
} from 'lucide-react';
import {
  EVENT_CATEGORIES,
  EVENT_STATUSES,
  TABLES,
  pad2,
  pktClock,
  prettyDate,
  shiftDate,
  todayISO,
} from '../lib/constants.js';
import { sortItems } from '../lib/sorting.js';
import { checkTeacherAvailability, getCalendarEvents, getDayActivity } from '../lib/syncEngine.js';
import { usePermissions } from '../lib/permissions.js';
import { Badge, Button, Card, CardHeader, EmptyState, PageHeader, SlideOverDrawer, SortControl, StatCard, TimeTag } from './ui.jsx';
import { EntityHover } from './EntityHover.jsx';
import { KIND_META, KindTag, itemColorClasses, itemKind, kindMeta } from './KindTag.jsx';
import { QuickCopyHubPage } from './QuickCopyHubPage.jsx';
import {
  buildCalendarDayMessage,
  buildCalendarItemMessage,
  copyTextToClipboard,
} from '../lib/shareMessages.js';

const TODAY_EVENT_SORTS = [
  { key: 'time', label: 'Time', type: 'time', getValue: (it) => (it.allDay ? '' : it.time) },
  { key: 'title', label: 'Title', type: 'text', getValue: (it) => it.title },
  { key: 'category', label: 'Type', type: 'text', getValue: (it) => it.badgeLabel || it.category },
  { key: 'teacher', label: 'Teacher', type: 'text', getValue: (it) => it.teacher },
];

const CALENDAR_SORTS = [
  {
    key: 'date',
    label: 'Date & Time',
    type: 'date',
    getValue: (it) => it.date,
    tieBreakers: [{ type: 'time', getValue: (it) => (it.allDay ? '' : it.time) }],
  },
  { key: 'time', label: 'Time', type: 'time', getValue: (it) => (it.allDay ? '' : it.time) },
  { key: 'title', label: 'Title', type: 'text', getValue: (it) => it.title },
  { key: 'category', label: 'Category', type: 'text', getValue: (it) => it.category },
  { key: 'teacher', label: 'Teacher', type: 'text', getValue: (it) => it.teacher },
  { key: 'status', label: 'Status', type: 'text', getValue: (it) => it.status },
];

const LAYER_META = [
  { key: 'events', label: 'Events & Meetings', dot: 'bg-brand', pill: 'border-brand/30 bg-mint text-brand' },
  { key: 'demos', label: 'Demo Classes', dot: 'bg-gold', pill: 'border-gold/30 bg-[#f7f1e5] text-gold' },
  { key: 'classes', label: 'Classes & Coverups', dot: 'bg-brand-2', pill: 'border-brand-2/30 bg-[#edf2f2] text-brand-2' },
];

function monthRange(anchorDate) {
  const d = new Date(`${anchorDate}T12:00:00`);
  const y = d.getFullYear();
  const m = d.getMonth();
  const first = new Date(y, m, 1, 12);
  const offset = (first.getDay() + 6) % 7; // Mon=0..Sun=6
  const start = new Date(first);
  start.setDate(first.getDate() - offset);

  const cells = [];
  for (let i = 0; i < 42; i++) {
    const cur = new Date(start);
    cur.setDate(start.getDate() + i);
    cells.push({
      iso: `${cur.getFullYear()}-${pad2(cur.getMonth() + 1)}-${pad2(cur.getDate())}`,
      dayNum: cur.getDate(),
      inMonth: cur.getMonth() === m,
    });
  }
  return {
    monthLabel: first.toLocaleDateString('en', { month: 'long', year: 'numeric' }),
    startDate: cells[0].iso,
    endDate: cells[cells.length - 1].iso,
    cells,
  };
}

function weekRange(anchorDate) {
  const d = new Date(`${anchorDate}T12:00:00`);
  const offset = (d.getDay() + 6) % 7;
  const start = shiftDate(anchorDate, -offset);
  const days = Array.from({ length: 7 }, (_, i) => shiftDate(start, i));
  return { startDate: days[0], endDate: days[6], days };
}

export function EventsPage({
  data,
  selected,
  setSelected,
  setModal,
  go,
  onSaveEvent,
  onDeleteEvent,
  onOpenQuickView,
  askPrompt,
  onNotify,
  onImportTable,
  onExportRows,
}) {
  const { canEdit, can } = usePermissions();
  const canEvents = can ? can('messaging') : canEdit;
  const canImport = can ? can('manageBackups') : false;
  const today = todayISO();
  const [view, setView] = useState('Month');
  const [anchorDate, setAnchorDate] = useState(today);
  const [selectedDay, setSelectedDay] = useState(today);
  const [layers, setLayers] = useState({
    events: true,
    demos: true,
    classes: true,
  });
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [teacherFilter, setTeacherFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [todaySort, setTodaySort] = useState({ key: 'time', dir: 'asc' });
  const [calendarSort, setCalendarSort] = useState({ key: 'date', dir: 'asc' });
  const [activeItem, setActiveItem] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [quickCopyOpen, setQuickCopyOpen] = useState(false);
  const detailScrollRef = useRef(null);

  // If navigated from global search with a selected event
  React.useEffect(() => {
    if (selected?.id && String(selected.id).startsWith('E-')) {
      setAnchorDate(selected.date || today);
      setSelectedDay(selected.date || today);
      setActiveItem({
        uid: `ev-${selected.id}`,
        layer: 'events',
        sourceTable: 'events',
        sourceId: selected.id,
        title: selected.title,
        subtitle: selected.location || selected.category,
        category: selected.category,
        date: selected.date,
        time: selected.allDay ? '' : selected.time || '',
        end: selected.allDay ? '' : selected.end || '',
        allDay: Boolean(selected.allDay),
        status: selected.status || 'Scheduled',
        teacher: selected.teacher || '',
        student: selected.student || '',
        link: selected.link || '',
        raw: selected,
      });
    }
  }, [selected?.id, today]);

  const teachers = useMemo(() => {
    const names = new Set((data.teachers || []).map((t) => t.name).filter(Boolean));
    return ['All', ...Array.from(names).sort()];
  }, [data.teachers]);

  const monthInfo = useMemo(() => monthRange(anchorDate), [anchorDate]);
  const weekInfo = useMemo(() => weekRange(anchorDate), [anchorDate]);

  const queryRange = useMemo(() => {
    if (view === 'Month') return { startDate: monthInfo.startDate, endDate: monthInfo.endDate };
    if (view === 'Week') return { startDate: weekInfo.startDate, endDate: weekInfo.endDate };
    return { startDate: shiftDate(anchorDate, -14), endDate: shiftDate(anchorDate, 45) };
  }, [view, monthInfo, weekInfo, anchorDate]);

  const rawItems = useMemo(
    () =>
      getCalendarEvents(data, {
        startDate: queryRange.startDate,
        endDate: queryRange.endDate,
        layers,
      }),
    [data, queryRange, layers]
  );

  const items = useMemo(() => {
    return rawItems
      .filter((it) => categoryFilter === 'All' || it.category === categoryFilter)
      .filter((it) => teacherFilter === 'All' || it.teacher === teacherFilter)
      .filter(
        (it) =>
          !search.trim() ||
          [it.title, it.subtitle, it.teacher, it.student, it.category].some((v) =>
            String(v || '').toLowerCase().includes(search.toLowerCase())
          )
      );
  }, [rawItems, categoryFilter, teacherFilter, search]);

  const exportableEvents = useMemo(() => (data.events || []).filter((event) =>
    layers.events && event.status !== 'Cancelled' && event.date >= queryRange.startDate && event.date <= queryRange.endDate &&
    (categoryFilter === 'All' || event.category === categoryFilter) &&
    (teacherFilter === 'All' || (event.teacher || '') === teacherFilter) &&
    (!search.trim() || [event.title, event.location, event.teacher, event.student, event.category, event.notes]
      .some((value) => String(value || '').toLowerCase().includes(search.toLowerCase())))
  ), [data.events, queryRange, categoryFilter, teacherFilter, search, layers.events]);

  const hasCalendarFilters = Boolean(
    categoryFilter !== 'All' || teacherFilter !== 'All' || search.trim() ||
    Object.values(layers).some((visible) => !visible)
  );
  const clearCalendarFilters = () => {
    setCategoryFilter('All');
    setTeacherFilter('All');
    setSearch('');
    setLayers({ events: true, demos: true, classes: true });
  };

  const dayItemSort = useMemo(
    () => (calendarSort.key === 'date' ? { key: 'time', dir: calendarSort.dir } : calendarSort),
    [calendarSort]
  );

  const itemsByDate = useMemo(() => {
    const map = new Map();
    for (const it of items) {
      if (!map.has(it.date)) map.set(it.date, []);
      map.get(it.date).push(it);
    }
    for (const [d, list] of map.entries()) {
      map.set(d, sortItems(list, dayItemSort, CALENDAR_SORTS));
    }
    return map;
  }, [items, dayItemSort]);

  const dayItems = useMemo(() => itemsByDate.get(selectedDay) || [], [itemsByDate, selectedDay]);

  const todayActivity = useMemo(() => getDayActivity(today, data), [data, today]);
  const selectedDayActivity = useMemo(() => getDayActivity(selectedDay, data), [data, selectedDay]);
  const selectedDayItems = useMemo(() => itemsByDate.get(selectedDay) || [], [itemsByDate, selectedDay]);
  const sortedSelectedDayItems = useMemo(
    () => sortItems(selectedDayItems, todaySort, TODAY_EVENT_SORTS),
    [selectedDayItems, todaySort]
  );

  const next7Count = useMemo(
    () =>
      getCalendarEvents(data, {
        startDate: today,
        endDate: shiftDate(today, 7),
        layers: { events: true, demos: true, classes: true, tasks: false },
      }).length,
    [data, today]
  );

  const kpis = useMemo(() => {
    const allEvs = (data.events || []).filter((e) => e.status !== 'Cancelled');
    const demosUpcoming = (data.demos || []).filter(
      (d) => d.date >= today && d.status !== 'Cancelled'
    ).length;
    const meetings = allEvs.filter((e) =>
      ['Teacher Meeting', 'Parent Meeting', 'Fee Milestone', 'Orientation'].includes(e.category)
    ).length;
    return { demosUpcoming, meetings };
  }, [data.events, data.demos, today]);

  const liveInspect = useMemo(() => {
    if (!activeItem) return null;
    if (activeItem.layer === 'events') {
      const fresh = (data.events || []).find((e) => e.id === activeItem.sourceId);
      if (!fresh) return null;
      return {
        ...activeItem,
        title: fresh.title,
        category: fresh.category,
        date: fresh.date,
        time: fresh.allDay ? '' : fresh.time || '',
        end: fresh.allDay ? '' : fresh.end || '',
        allDay: Boolean(fresh.allDay),
        status: fresh.status,
        teacher: fresh.teacher || '',
        student: fresh.student || '',
        link: fresh.link || '',
        raw: fresh,
      };
    }
    return activeItem;
  }, [activeItem, data.events]);

  useEffect(() => {
    if (detailScrollRef.current) detailScrollRef.current.scrollTop = 0;
  }, [liveInspect?.uid]);

  const teacherCheck = useMemo(() => {
    if (!liveInspect?.teacher || !liveInspect?.date || !liveInspect?.time) return null;
    return checkTeacherAvailability(
      data,
      liveInspect.teacher,
      liveInspect.date,
      liveInspect.time,
      liveInspect.end,
      liveInspect.sourceId
    );
  }, [data, liveInspect]);

  const shiftNav = (dir) => {
    if (view === 'Month') {
      const d = new Date(`${anchorDate}T12:00:00`);
      d.setMonth(d.getMonth() + dir);
      const iso = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-01`;
      setAnchorDate(iso);
      setSelectedDay(iso);
    } else {
      const next = shiftDate(anchorDate, dir * (view === 'Agenda' ? 30 : 7));
      setAnchorDate(next);
      setSelectedDay(next);
    }
  };

  const shiftSelectedDay = (dir) => {
    const next = shiftDate(selectedDay, dir);
    setSelectedDay(next);
    setAnchorDate(next);
  };

  const copyDayDetails = async () => {
    const text = buildCalendarDayMessage(sortedSelectedDayItems, selectedDay);
    if (!text) {
      onNotify?.(`There are no visible classes or events on ${prettyDate(selectedDay)} to copy.`);
      return;
    }
    const copied = await copyTextToClipboard(text);
    onNotify?.(copied ? `Schedule for ${prettyDate(selectedDay)} copied — ready to paste.` : 'Could not copy the schedule. Please try again.');
  };

  const copyCalendarItem = async (item) => {
    const text = buildCalendarItemMessage(item);
    const copied = await copyTextToClipboard(text);
    onNotify?.(copied ? `${item.title || 'Event details'} copied — ready to paste.` : 'Could not copy these details. Please try again.');
  };

  const toggleLayer = (k) => setLayers((prev) => ({ ...prev, [k]: !prev[k] }));

  const openLinkedSource = (it) => {
    if (it.sourceTable === 'demos') {
      const row = (data.demos || []).find((r) => r.id === it.sourceId);
      go('Demos', row ? { selected: row } : {});
    } else if (it.sourceTable === 'sessions') {
      go('Attendance', { date: it.date || today });
    }
  };

  const agendaGroups = useMemo(() => {
    const groups = new Map();
    for (const it of items) {
      if (!groups.has(it.date)) groups.set(it.date, []);
      groups.get(it.date).push(it);
    }
    return Array.from(groups.entries())
      .sort((a, b) =>
        calendarSort.key === 'date' && calendarSort.dir === 'desc'
          ? b[0].localeCompare(a[0])
          : a[0].localeCompare(b[0])
      )
      .map(([dateIso, list]) => [dateIso, sortItems(list, dayItemSort, CALENDAR_SORTS)]);
  }, [items, calendarSort, dayItemSort]);

  const detailContent = liveInspect && (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-white">
      <div className="flex shrink-0 items-center justify-between border-b border-line px-4 py-3">
        <span className="text-[11px] font-bold uppercase tracking-widest text-muted">
          {liveInspect.layer === 'events' ? 'Event Details' : `${liveInspect.category} Details`}
        </span>
        <button
          type="button"
          onClick={() => {
            setActiveItem(null);
            setSelected(null);
          }}
          className="grid size-8 place-items-center rounded-lg text-muted hover:bg-pale hover:text-ink"
          aria-label="Close event panel"
        >
          <X size={17} />
        </button>
      </div>

      <div
        ref={detailScrollRef}
        className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-5 pb-8"
      >
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge status={liveInspect.category}>{liveInspect.category}</Badge>
            <Badge status={liveInspect.status}>{liveInspect.status}</Badge>
          </div>
          <h2 className="mt-2 font-display text-base font-bold text-ink">{liveInspect.title}</h2>
          <div className="mt-2 space-y-1 text-xs text-muted">
            <div className="flex items-center gap-1.5">
              <CalendarDays size={13} />
              <span>{prettyDate(liveInspect.date)}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Clock3 size={13} />
              {liveInspect.allDay ? (
                <span>All day</span>
              ) : (
                <TimeTag t={liveInspect.time} empty="Time not set" />
              )}
            </div>
            {liveInspect.raw?.location && (
              <div className="flex items-center gap-1.5">
                <MapPin size={13} />
                <span>{liveInspect.raw.location}</span>
              </div>
            )}
          </div>
        </div>

        {teacherCheck && (
          <div
            className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${
              teacherCheck.available
                ? 'border-brand/20 bg-mint/50 text-brand'
                : 'border-danger/30 bg-danger/10 text-danger'
            }`}
          >
            {teacherCheck.available ? (
              <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
            ) : (
              <AlertTriangle size={15} className="mt-0.5 shrink-0" />
            )}
            <div>
              <b className="block font-semibold">
                {liveInspect.teacher} · {teacherCheck.available ? 'Available' : 'Schedule Conflict'}
              </b>
              {!teacherCheck.available && (
                <span className="mt-0.5 block text-[11px]">{teacherCheck.label}</span>
              )}
            </div>
          </div>
        )}

        <div className="divide-y divide-line rounded-xl border border-line bg-pale/40 px-3">
          {liveInspect.teacher && (
            <div className="py-2.5">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">
                Teacher / Host
              </span>
              <b className="mt-0.5 block text-xs text-ink">
                <EntityHover kind="teacher" name={liveInspect.teacher} data={data} onOpen={onOpenQuickView}>
                  {liveInspect.teacher}
                </EntityHover>
              </b>
            </div>
          )}
          {liveInspect.student && (
            <div className="py-2.5">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">
                Student / Lead
              </span>
              <b className="mt-0.5 block text-xs text-ink">
                <EntityHover kind={liveInspect.layer === 'demos' ? 'demo' : 'student'} name={liveInspect.student} data={data} onOpen={onOpenQuickView}>
                  {liveInspect.student}
                </EntityHover>
              </b>
            </div>
          )}
          {liveInspect.raw?.attendees && (
            <div className="py-2.5">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">
                Attendees
              </span>
              <b className="mt-0.5 block text-xs text-ink">{liveInspect.raw.attendees}</b>
            </div>
          )}
          {liveInspect.raw?.notes && (
            <div className="py-2.5">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">
                Agenda / Notes
              </span>
              <p className="mt-0.5 text-xs leading-relaxed text-ink/90">{liveInspect.raw.notes}</p>
            </div>
          )}
        </div>

        <Button variant="secondary" className="w-full" onClick={() => copyCalendarItem(liveInspect)}>
          <Copy size={14} /> Copy Full Details
        </Button>

        {liveInspect.link && (
          <a
            href={liveInspect.link}
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-center gap-2 rounded-xl border border-brand/25 bg-mint px-3 py-2 text-xs font-semibold text-brand hover:bg-mint/80"
          >
            <Video size={14} /> Open meeting link <ExternalLink size={12} />
          </a>
        )}

        {liveInspect.layer === 'events' ? (
          <>
            <div className="rounded-xl border border-line bg-pale/60 p-3">
              <span className="mb-2 block text-[10px] font-bold uppercase tracking-wider text-muted">
                Event status
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {EVENT_STATUSES.map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() =>
                      onSaveEvent({ ...liveInspect.raw, _existing: liveInspect.raw.id, status: st })
                    }
                    className={`rounded-lg border px-2 py-1.5 text-xs font-semibold transition ${
                      liveInspect.status === st
                        ? 'border-brand bg-mint text-brand'
                        : 'border-line bg-white text-muted hover:text-ink'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                className="flex-1"
                onClick={() => setModal({ type: 'record', table: 'events', record: liveInspect.raw })}
              >
                Edit event
              </Button>
              <Button
                size="sm"
                variant="soft"
                className="flex-1"
                onClick={() =>
                  setModal({
                    type: 'record',
                    table: 'tasks',
                    record: {
                      title: `Follow up: ${liveInspect.title}`,
                      category: 'Operations',
                      priority: 'Medium',
                      status: 'To Do',
                      dueDate: liveInspect.date,
                      assignee: liveInspect.teacher || 'Admin',
                      linkedTable: 'events',
                      linkedId: liveInspect.sourceId,
                      linkedName: liveInspect.title,
                    },
                  })
                }
              >
                <CheckSquare size={13} /> + Task
              </Button>
            </div>

            <div className="border-t border-line pt-3">
              {canEvents && (!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="mx-auto flex items-center gap-1.5 text-xs font-semibold text-danger hover:underline"
                >
                  <Trash2 size={14} /> Delete event
                </button>
              ) : (
                <div className="rounded-xl border border-danger/25 bg-danger/5 p-3 text-center">
                  <p className="text-xs font-bold text-danger">Delete this event?</p>
                  <div className="mt-2 flex justify-center gap-2">
                    <Button size="sm" variant="secondary" onClick={() => setConfirmDelete(false)}>
                      Cancel
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => {
                        onDeleteEvent(liveInspect.raw);
                        setActiveItem(null);
                        setConfirmDelete(false);
                      }}
                    >
                      Yes, delete
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <Button variant="primary" className="w-full" onClick={() => openLinkedSource(liveInspect)}>
            View in {TABLES[liveInspect.sourceTable]?.title || 'section'} <ExternalLink size={14} />
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="DAILY WORK · TASKS & EVENTS"
        title="Events & Calendar"
        sub="View today's classes, demos, meetings, and upcoming academy events in one calendar."
        primaryAction={
          <>
            <Button variant="soft" onClick={() => askPrompt('Summarize upcoming academy events, demos, and teacher meetings for the next 7 days.')}>
              <Sparkles size={14} /> Assistant Summary
            </Button>
            {canEvents && <Button
              variant="primary"
              onClick={() => setModal({ type: 'record', table: 'events', record: { date: selectedDay || today, time: '17:00', end: '17:30', status: 'Scheduled', category: 'Academy Event' } })}
            >
              <Plus size={15} /> Add event
            </Button>}
          </>
        }
        action={
          <>
            <div className="mr-auto flex max-w-full flex-wrap rounded-lg border border-line bg-pale p-0.5">
              <button
                type="button"
                onClick={() => go('Tasks')}
                className="inline-flex max-w-full items-center gap-1.5 rounded-md px-3 py-1.5 text-left text-xs font-semibold text-muted hover:text-ink"
              >
                <CheckSquare size={13} /> Tasks ({(data.tasks || []).filter((t) => t.status !== 'Done').length})
              </button>
              <button
                type="button"
                className="inline-flex max-w-full items-center gap-1.5 rounded-md bg-white px-3 py-1.5 text-left text-xs font-semibold text-brand shadow-xs"
              >
                <CalendarRange size={13} /> Events ({todayActivity.total})
              </button>
            </div>
            <Button
              variant="secondary"
              onClick={() => setQuickCopyOpen((o) => !o)}
            >
              <Copy size={14} /> Quick Copy
            </Button>
            {canImport && <Button variant="secondary" onClick={() => onImportTable?.('events')}><FileUp size={14} /> Import Events</Button>}
            <Button variant="secondary" onClick={() => onExportRows?.('events', exportableEvents, 'xlsx')} disabled={!exportableEvents.length}><Download size={14} /> Export Excel</Button>
            <Button variant="secondary" onClick={() => onExportRows?.('events', exportableEvents, 'csv')} disabled={!exportableEvents.length}><Download size={14} /> Export CSV</Button>
          </>
        }
      />

      {quickCopyOpen && (
        <Card className="overflow-hidden border-brand/20">
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
            <span className="text-xs font-bold uppercase tracking-widest text-brand">Quick Copy — Teachers, Students & Demos</span>
            <Button size="sm" variant="secondary" onClick={() => setQuickCopyOpen(false)}>
              <X size={13} /> Close
            </Button>
          </div>
          <div className="max-h-[70vh] overflow-y-auto p-4">
            <QuickCopyHubPage data={data} onNotify={onNotify} askPrompt={askPrompt} embedded />
          </div>
        </Card>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Today's events"
          value={todayActivity.total}
          delta={`${todayActivity.classes.length} classes · ${todayActivity.demos.length} demos${todayActivity.events.length ? ` · ${todayActivity.events.length} events` : ''}`}
          icon={CalendarRange}
          tint="mint"
          onClick={() => {
            setAnchorDate(today);
            setSelectedDay(today);
          }}
        />
        <StatCard
          label="Next 7 days"
          value={next7Count}
          delta="Classes, demos & events"
          icon={CalendarDays}
          tint="blue"
          onClick={() => setView('Agenda')}
        />
        <StatCard
          label="Upcoming demos"
          value={kpis.demosUpcoming}
          delta="Scheduled trial classes"
          icon={Video}
          tint="gold"
          onClick={() => go('Demos')}
        />
        <StatCard
          label="Academy events"
          value={kpis.meetings}
          delta="Meetings & milestones"
          icon={Users}
          tint="mint"
          onClick={() => setView('Agenda')}
        />
      </div>

      {/* Today's Events Card */}
      <Card className="overflow-hidden">
        <CardHeader
          className="bg-mint/45"
          title={
            <span className="inline-flex items-center gap-2 text-brand">
              <CalendarRange size={16} />
              <span>
                Events — {prettyDate(selectedDay)} ({selectedDayItems.length})
              </span>
            </span>
          }
          action={
            <>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 rounded-lg border border-line bg-white px-1 py-1">
                  <button type="button" onClick={() => shiftSelectedDay(-1)} className="grid size-7 place-items-center rounded-md text-muted hover:bg-pale" aria-label="Previous day">
                    <ChevronLeft size={14} />
                  </button>
                  <input
                    type="date"
                    value={selectedDay}
                    onChange={(e) => {
                      const next = e.target.value || today;
                      setSelectedDay(next);
                      setAnchorDate(next);
                    }}
                    aria-label="Choose event date"
                    className="max-w-36 border-0 bg-transparent px-1 text-xs font-medium text-ink outline-0"
                  />
                  <button type="button" onClick={() => shiftSelectedDay(1)} className="grid size-7 place-items-center rounded-md text-muted hover:bg-pale" aria-label="Next day">
                    <ChevronRight size={14} />
                  </button>
                  {selectedDay !== today && (
                    <button type="button" onClick={() => { setSelectedDay(today); setAnchorDate(today); }} className="rounded-md bg-pale px-2 py-1 text-[11px] font-semibold text-brand">
                      Today
                    </button>
                  )}
                </div>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-brand-2">
                  <span>{selectedDayActivity.demos.length} demos</span>
                  <span>· {selectedDayActivity.classes.length} classes</span>
                  {selectedDayItems.some((x) => itemKind(x) === 'coverup') && (
                    <span className="text-[#7a4fa3]">
                      ({selectedDayItems.filter((x) => itemKind(x) === 'coverup').length} coverup)
                    </span>
                  )}
                  <span>· {selectedDayActivity.events.length} events</span>
                </span>
                <Button size="sm" variant="secondary" onClick={copyDayDetails} disabled={!selectedDayItems.length}>
                  <Copy size={13} /> Copy Day
                </Button>
              </div>
              {selectedDayItems.length > 1 && (
                <SortControl
                  compact
                  options={TODAY_EVENT_SORTS}
                  sort={todaySort}
                  onChange={setTodaySort}
                />
              )}
            </>
          }
        />
        {selectedDayItems.length === 0 ? (
          <EmptyState
            icon={CalendarRange}
            title={`No visible classes or events for ${prettyDate(selectedDay)}`}
            sub="Choose another date above to view past or future classes, demos, and events."
            action={
              canEvents ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  setModal({
                    type: 'record',
                    table: 'events',
                    record: { date: selectedDay, time: '17:00', end: '17:30', status: 'Scheduled', category: 'Academy Event' },
                  })
                }
              >
                <Plus size={14} /> Add event
              </Button>
              ) : null
            }
          />
        ) : (
          <div className="divide-y divide-line">
            {sortedSelectedDayItems.map((it) => {
              const meta = kindMeta(it);
              const Icon = meta.icon;
              return (
                <div
                  key={it.uid}
                  className={`flex flex-wrap items-center justify-between gap-3 border-l-4 px-4 py-3 transition hover:bg-pale/50 sm:px-5 ${meta.accent}`}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className={`grid size-9 shrink-0 place-items-center rounded-lg ${meta.tile}`}>
                      <Icon size={16} />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <b className="break-words text-xs font-semibold text-ink sm:text-[13px]">
                          {it.title}
                        </b>
                        <KindTag item={it} />
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted">
                        <span className="inline-flex items-center gap-1">
                          <Clock3 size={11} />
                          {it.allDay
                            ? 'All day'
                            : it.time
                              ? `${pktClock(it.time)} PKT`
                              : 'Time not set'}
                        </span>
                        {it.teacher && <span>· Teacher: {it.teacher}</span>}
                        {!it.teacher && it.subtitle && <span>· {it.subtitle}</span>}
                        {it.status && it.status !== 'Scheduled' && (
                          <Badge status={it.status}>{it.status}</Badge>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {it.layer === 'classes' ? (
                      <Button
                        size="sm"
                        variant="soft"
                        onClick={() => go('Attendance', { date: selectedDay })}
                      >
                        View Session
                      </Button>
                    ) : it.layer === 'demos' ? (
                      <Button
                        size="sm"
                        variant="soft"
                        onClick={() => go('Demos', { selected: it.raw })}
                      >
                        View Demo
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="soft"
                        onClick={() => {
                          setAnchorDate(selectedDay);
                          setActiveItem(it);
                        }}
                      >
                        View Details
                      </Button>
                    )}
                    <Button size="sm" variant="secondary" onClick={() => copyCalendarItem(it)}>
                      <Copy size={13} /> Copy Details
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Controls Card */}
      <Card className="overflow-clip">
        <div className="space-y-3 border-b border-line px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-line bg-pale p-0.5">
                {['Month', 'Week', 'Agenda'].map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setView(v)}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                      view === v ? 'bg-white text-brand shadow-xs' : 'text-muted hover:text-ink'
                    }`}
                  >
                    {v}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1 rounded-lg border border-line bg-pale px-1.5 py-1">
                  <button
                    type="button"
                    onClick={() => shiftNav(-1)}
                    className="grid size-7 place-items-center rounded-md text-muted hover:bg-white hover:text-ink"
                    aria-label="Previous"
                  >
                    <ChevronLeft size={15} />
                  </button>
                  <span className="px-2 font-display text-xs font-bold text-ink">
                    {view === 'Month'
                      ? monthInfo.monthLabel
                      : view === 'Week'
                        ? `${prettyDate(weekInfo.startDate)} – ${prettyDate(weekInfo.endDate)}`
                        : `${prettyDate(queryRange.startDate)} – ${prettyDate(queryRange.endDate)}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => shiftNav(1)}
                    className="grid size-7 place-items-center rounded-md text-muted hover:bg-white hover:text-ink"
                    aria-label="Next"
                  >
                    <ChevronRight size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAnchorDate(today);
                      setSelectedDay(today);
                    }}
                    className="rounded-md bg-white px-2 py-1 text-[11px] font-semibold text-brand shadow-2xs"
                  >
                    Today
                  </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="order-last ml-auto flex h-8 items-center gap-1.5 rounded-lg border border-line bg-pale px-2.5 max-sm:ml-0 max-sm:w-full">
                <Search size={14} className="text-muted" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search calendar…"
                  className="w-32 border-0 bg-transparent text-xs text-ink outline-0 placeholder:text-muted sm:w-40"
                />
              </div>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="h-8 rounded-lg border border-line bg-white px-2.5 text-xs font-medium text-ink outline-0"
              >
                <option value="All">All categories</option>
                {[...EVENT_CATEGORIES, 'Demo Class', 'Regular Class', 'Coverup Class'].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                value={teacherFilter}
                onChange={(e) => setTeacherFilter(e.target.value)}
                className="h-8 rounded-lg border border-line bg-white px-2.5 text-xs font-medium text-ink outline-0"
              >
                {teachers.map((t) => (
                  <option key={t} value={t}>
                    {t === 'All' ? 'All teachers' : t}
                  </option>
                ))}
              </select>
              <SortControl
                options={CALENDAR_SORTS}
                sort={calendarSort}
                onChange={setCalendarSort}
              />
              {hasCalendarFilters && (
                <Button size="sm" variant="secondary" onClick={clearCalendarFilters}>
                  <X size={13} /> Clear filters
                </Button>
              )}
            </div>
          </div>

          {/* Show on calendar */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-muted">
              Show on calendar:
            </span>
            {LAYER_META.map((layer) => {
              const active = layers[layer.key];
              return (
                <button
                  key={layer.key}
                  type="button"
                  onClick={() => toggleLayer(layer.key)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                    active ? layer.pill : 'border-line bg-white text-muted hover:text-ink'
                  }`}
                >
                  <span className={`size-2 rounded-full ${active ? layer.dot : 'bg-muted/40'}`} />
                  {layer.label}
                </button>
              );
            })}
          </div>

          {/* Type color key */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-muted">
              Type colors:
            </span>
            {['class', 'demo', 'coverup', 'event'].map((k) => (
              <span
                key={k}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${KIND_META[k].tag}`}
              >
                <span className={`size-2 rounded-full ${KIND_META[k].dot}`} />
                {KIND_META[k].label}
              </span>
            ))}
          </div>
        </div>

        {/* MONTH VIEW + DAY INSPECTOR */}
        {view === 'Month' && (
          <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start">
            <div className="overflow-hidden border-b border-line xl:border-b-0 xl:border-r">
              <div className="min-w-0">
                <div className="grid grid-cols-7 border-b border-line bg-pale/60 text-center text-[10px] font-bold uppercase tracking-wider text-muted">
                  {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                    <div key={d} className="py-2">
                      {d}
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-7 divide-x divide-y divide-line">
                  {monthInfo.cells.map((cell) => {
                    const list = itemsByDate.get(cell.iso) || [];
                    const isToday = cell.iso === today;
                    const isSelected = cell.iso === selectedDay;
                    return (
                      <div
                        key={cell.iso}
                        onClick={() => setSelectedDay(cell.iso)}
                        className={`min-h-[96px] cursor-pointer p-1.5 transition ${
                          isSelected
                            ? 'bg-mint/35'
                            : cell.inMonth
                              ? 'bg-white hover:bg-pale/50'
                              : 'bg-pale/40 text-muted/70'
                        }`}
                      >
                        <div className="mb-1 flex items-center justify-between px-0.5">
                          <span
                            className={`grid size-6 place-items-center rounded-full text-[11px] font-bold ${
                              isToday
                                ? 'bg-brand text-white'
                                : isSelected
                                  ? 'bg-mint text-brand'
                                  : cell.inMonth
                                    ? 'text-ink'
                                    : 'text-muted'
                            }`}
                          >
                            {cell.dayNum}
                          </span>
                          {list.length > 0 && (
                            <span className="text-[10px] font-semibold text-muted">{list.length}</span>
                          )}
                        </div>
                        <div className="space-y-1">
                          {list.slice(0, 3).map((it) => (
                            <button
                              key={it.uid}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedDay(cell.iso);
                                setActiveItem(it);
                              }}
                              className={`block w-full break-words rounded border px-1.5 py-0.5 text-left text-[10px] font-semibold leading-snug transition hover:opacity-85 ${itemColorClasses(
                                it
                              )}`}
                            >
                              {it.time ? `${it.time} ` : ''}
                              {it.title}
                            </button>
                          ))}
                          {list.length > 3 && (
                            <div className="px-1 text-[10px] font-semibold text-brand-2">
                              +{list.length - 3} more
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Day Inspector / Event Detail */}
            <div className="bg-white xl:sticky xl:top-20 xl:flex xl:h-[calc(100dvh-156px)] xl:min-h-[320px] xl:flex-col xl:overflow-hidden">
              {liveInspect && (
                <div className="hidden xl:flex xl:h-full xl:min-h-0 xl:flex-1 xl:flex-col">
                  {detailContent}
                </div>
              )}
              <div
                className={`flex h-full min-h-0 flex-1 flex-col ${
                  liveInspect ? 'xl:hidden' : ''
                }`}
              >
                <div className="flex shrink-0 items-center justify-between border-b border-line px-4 py-3">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted">
                      Selected day
                    </span>
                    <h3 className="font-display text-sm font-bold text-ink">
                      {prettyDate(selectedDay)}
                    </h3>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      setModal({
                        type: 'record',
                        table: 'events',
                        record: { date: selectedDay, time: '17:00', end: '17:30', status: 'Scheduled', category: 'Academy Event' },
                      })
                    }
                  >
                    <Plus size={13} /> Event
                  </Button>
                </div>

                {dayItems.length === 0 ? (
                  <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                    <EmptyState
                      icon={CalendarDays}
                      title="Nothing scheduled for this day"
                      sub="Turn on more calendar filters above or add an event for this day."
                    />
                  </div>
                ) : (
                  <div className="min-h-0 flex-1 divide-y divide-line overflow-y-auto overscroll-contain">
                    {dayItems.map((it) => (
                      <button
                        key={it.uid}
                        type="button"
                        onClick={() => setActiveItem(it)}
                        className="flex w-full items-start gap-2.5 px-4 py-3 text-left transition hover:bg-pale/60"
                      >
                        <div className="w-16 shrink-0 text-[11px]">
                          {it.allDay ? (
                            <span className="font-semibold text-muted">All day</span>
                          ) : (
                            <TimeTag t={it.time} compact />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <b className="block break-words text-xs font-semibold text-ink">
                            {it.title}
                          </b>
                          <span className="mt-0.5 block break-words text-[11px] text-muted">
                            {it.teacher ? `${it.teacher} · ` : ''}
                            {it.subtitle}
                          </span>
                          <div className="mt-1 flex flex-wrap gap-1">
                            <KindTag item={it} />
                            <Badge status={it.status}>{it.status}</Badge>
                          </div>
                        </div>
                        <ChevronRight size={14} className="mt-1 shrink-0 text-muted" />
                      </button>
                    ))}
                  </div>
                )}
                <Button size="sm" variant="ghost" onClick={copyDayDetails} disabled={!dayItems.length}>
                  <Copy size={13} /> Copy Day
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* WEEK VIEW */}
        {view === 'Week' && (
          <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
            {weekInfo.days.map((d) => {
              const list = itemsByDate.get(d) || [];
              const isToday = d === today;
              return (
                <div
                  key={d}
                  className={`flex min-h-[240px] flex-col overflow-hidden rounded-xl border ${
                    isToday ? 'border-brand/40 bg-mint/20' : 'border-line bg-pale/40'
                  }`}
                >
                  <div className="flex items-center justify-between border-b border-line bg-white px-3 py-2.5">
                    <div>
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">
                        {new Date(`${d}T12:00:00`).toLocaleDateString('en', { weekday: 'short' })}
                      </span>
                      <b className={`font-display text-sm font-bold ${isToday ? 'text-brand' : 'text-ink'}`}>
                        {new Date(`${d}T12:00:00`).toLocaleDateString('en', {
                          day: 'numeric',
                          month: 'short',
                        })}
                      </b>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setModal({
                          type: 'record',
                          table: 'events',
                          record: { date: d, time: '17:00', end: '17:30', status: 'Scheduled', category: 'Academy Event' },
                        })
                      }
                      className="grid size-6 place-items-center rounded-md text-muted hover:bg-pale hover:text-brand"
                      title="Add event on this day"
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                  <div className="flex-1 space-y-1.5 p-2">
                    {list.length === 0 ? (
                      <div className="py-8 text-center text-[11px] text-muted">Clear day</div>
                    ) : (
                      list.map((it) => (
                        <button
                          key={it.uid}
                          type="button"
                          onClick={() => setActiveItem(it)}
                          className={`block w-full rounded-lg border p-2 text-left transition hover:shadow-2xs ${itemColorClasses(
                            it
                          )}`}
                        >
                          <div className="text-[10px] font-bold">
                            {it.allDay ? 'All day' : <TimeTag t={it.time} compact />}
                          </div>
                          <b className="mt-0.5 block break-words text-[11px] font-semibold text-ink">
                            {it.title}
                          </b>
                          {it.teacher && (
                            <span className="block break-words text-[10px] text-muted" onClick={(e) => e.stopPropagation()}>
                              <EntityHover kind="teacher" name={it.teacher} data={data} onOpen={onOpenQuickView}>
                                {it.teacher}
                              </EntityHover>
                            </span>
                          )}
                        </button>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* AGENDA VIEW */}
        {view === 'Agenda' && (
          <>
            {agendaGroups.length === 0 ? (
              <EmptyState
                icon={ListChecks}
                title="No matching events"
                sub="Turn on more calendar filters above or clear your search."
              />
            ) : (
              <div className="divide-y divide-line">
                {agendaGroups.map(([dateIso, list]) => (
                  <div key={dateIso} className="p-4">
                    <div className="mb-2.5 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <b className="font-display text-sm font-bold text-ink">
                          {prettyDate(dateIso)}
                        </b>
                        <span className="text-xs text-muted">
                          {new Date(`${dateIso}T12:00:00`).toLocaleDateString('en', { weekday: 'long' })}
                        </span>
                        {dateIso === today && <Badge status="Active">Today</Badge>}
                      </div>
                      <span className="text-xs font-semibold text-muted">{list.length} items</span>
                    </div>

                    <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                      {list.map((it) => (
                        <button
                          key={it.uid}
                          type="button"
                          onClick={() => setActiveItem(it)}
                          className="flex items-start justify-between gap-3 rounded-xl border border-line bg-pale/40 p-3 text-left transition hover:border-brand/30 hover:bg-white"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <KindTag item={it} />
                              <Badge status={it.status}>{it.status}</Badge>
                            </div>
                            <b className="mt-1.5 block break-words text-xs font-semibold text-ink">
                              {it.title}
                            </b>
                            <div className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-muted">
                              <span>
                                {it.allDay ? 'All day' : <TimeTag t={it.time} compact />}
                              </span>
                              {it.teacher && (
                                <span className="min-w-0 break-words" onClick={(e) => e.stopPropagation()}>
                                  <EntityHover kind="teacher" name={it.teacher} data={data} onOpen={onOpenQuickView}>
                                    {it.teacher}
                                  </EntityHover>
                                </span>
                              )}
                              {it.subtitle && <span className="min-w-0 break-words">{it.subtitle}</span>}
                            </div>
                          </div>
                          <ChevronRight size={15} className="mt-1 shrink-0 text-muted" />
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </Card>

      {/* Slide-over detail drawer for Week & Agenda views (and < xl in Month view) */}
      {liveInspect && (
        <SlideOverDrawer
          open
          onClose={() => {
            setActiveItem(null);
            setSelected(null);
          }}
          breakpointClass={view === 'Month' ? 'xl:hidden' : ''}
          lockOnlyBelowXl={view === 'Month'}
        >
          {detailContent}
        </SlideOverDrawer>
      )}
    </div>
  );
}
