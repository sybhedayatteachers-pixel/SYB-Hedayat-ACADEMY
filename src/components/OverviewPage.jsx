import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  BookOpenText,
  CalendarDays,
  CalendarRange,
  Check,
  CheckCheck,
  CheckSquare,
  ChevronRight,
  Clock3,
  GraduationCap,
  ListChecks,
  PhoneCall,
  Plus,
  Sparkles,
  Users,
  Video,
} from 'lucide-react';
import { getGreetingPKT, pktClock, prettyDate, shiftDate, todayISO } from '../lib/constants.js';
import { sortItems } from '../lib/sorting.js';
import {
  getAutoOperationalTasks,
  getDayActivity,
  getDaySessions,
  getFollowUpPipeline,
  getOverdueSessions,
  getPendingAttendance,
  getScheduleConflicts,
} from '../lib/syncEngine.js';
import { Badge, Button, Card, CardHeader, EmptyState, SortControl, StatCard, TimeTag } from './ui.jsx';
import { usePermissions } from '../lib/permissions.js';

const AGENDA_SORTS = [
  { key: 'time', label: 'Time', type: 'time', getValue: (s) => s.time },
  { key: 'type', label: 'Type', type: 'text', getValue: (s) => s.agendaType },
  { key: 'name', label: 'Name', type: 'text', getValue: (s) => s.name || s.student },
  { key: 'teacher', label: 'Teacher', type: 'text', getValue: (s) => s.teacher || s.location },
];

const UPCOMING_EVENT_SORTS = [
  {
    key: 'date',
    label: 'Date & Time',
    type: 'date',
    getValue: (e) => e.date,
    tieBreakers: [{ type: 'time', getValue: (e) => e.time }],
  },
  { key: 'title', label: 'Title', type: 'text', getValue: (e) => e.title },
  { key: 'category', label: 'Category', type: 'text', getValue: (e) => e.category },
];

const DASHBOARD_TASK_SORTS = [
  {
    key: 'priority',
    label: 'Priority',
    type: 'priority',
    getValue: (t) => t.priority,
    tieBreakers: [{ type: 'date', getValue: (t) => t.dueDate, dir: 'asc' }],
  },
  {
    key: 'dueDate',
    label: 'Due Date',
    type: 'date',
    getValue: (t) => t.dueDate,
    tieBreakers: [{ type: 'priority', getValue: (t) => t.priority, dir: 'asc' }],
  },
  { key: 'title', label: 'Title', type: 'text', getValue: (t) => t.title },
  { key: 'category', label: 'Category', type: 'text', getValue: (t) => t.category },
];

export function OverviewPage({
  dateLabel,
  userName,
  data,
  go,
  setModal,
  askPrompt,
  onQuickMark,
  onMarkAllPresent,
  onOpenStudentCalendar,
  onToggleTaskStatus,
}) {
  const { canEdit } = usePermissions();
  const today = todayISO();
  const nextWeek = shiftDate(today, 7);
  const greeting = getGreetingPKT();
  const [agendaFilter, setAgendaFilter] = useState('All');
  const [agendaSort, setAgendaSort] = useState({ key: 'time', dir: 'asc' });
  const [eventsSort, setEventsSort] = useState({ key: 'date', dir: 'asc' });
  const [tasksSort, setTasksSort] = useState({ key: 'priority', dir: 'asc' });

  const enrolledStudents = useMemo(
    () => (data.students || []).filter((x) => x.status === 'Enrolled'),
    [data.students]
  );
  const paidStudentsCount = useMemo(
    () => enrolledStudents.filter((x) => x.payment === 'Paid').length,
    [enrolledStudents]
  );
  const activeTeachers = useMemo(
    () => (data.teachers || []).filter((x) => x.status === 'Active').length,
    [data.teachers]
  );
  const demosToday = useMemo(
    () => (data.demos || []).filter((x) => x.date === today && x.status !== 'Cancelled'),
    [data.demos, today]
  );
  const upcomingDemosCount = useMemo(
    () => (data.demos || []).filter((x) => x.date >= today && x.status !== 'Cancelled').length,
    [data.demos, today]
  );
  const sessionsToday = useMemo(() => getDaySessions(today, data), [data, today]);
  const pendingList = useMemo(() => getPendingAttendance(data, today), [data, today]);
  const overdueCount = useMemo(() => getOverdueSessions(data, today).length, [data, today]);

  const openTasks = useMemo(
    () =>
      sortItems(
        (data.tasks || []).filter((t) => t.status !== 'Done'),
        tasksSort,
        DASHBOARD_TASK_SORTS
      ),
    [data.tasks, tasksSort]
  );
  const urgentTasksCount = useMemo(
    () => openTasks.filter((t) => t.priority === 'Urgent' || t.priority === 'High').length,
    [openTasks]
  );

  const todayActivity = useMemo(() => getDayActivity(today, data), [data, today]);
  const eventsToday = todayActivity.events;
  const upcomingEvents = useMemo(
    () =>
      sortItems(
        (data.events || []).filter((e) => e.status !== 'Cancelled' && e.date >= today && e.date <= nextWeek),
        eventsSort,
        UPCOMING_EVENT_SORTS
      ),
    [data.events, today, nextWeek, eventsSort]
  );

  const autoAlerts = useMemo(() => getAutoOperationalTasks(data, today), [data, today]);
  const unassignedDemos = useMemo(
    () => (data.demos || []).filter((x) => x.status === 'Scheduled' && !x.teacher),
    [data.demos]
  );
  const incompleteStudents = useMemo(
    () => enrolledStudents.filter((x) => !x.teacher || !x.time),
    [enrolledStudents]
  );
  const followUpCount = useMemo(() => getFollowUpPipeline(data, today).counts.total, [data, today]);
  const conflictsCount = useMemo(() => getScheduleConflicts(data).length, [data]);

  // Health & Funnel metrics
  const totalLeads = (data.leads || []).length;
  const convertedLeads = (data.leads || []).filter((l) => l.status === 'Converted').length;
  const totalDemos = (data.demos || []).length;
  const activeSlotsCount = (data.slots || []).filter((s) => s.status === 'Active').length;
  const reviewSlotsCount = (data.slots || []).filter((s) => s.status === 'Review').length;
  const totalSlotsRelevant = activeSlotsCount + reviewSlotsCount;
  const reviewedSessionsCount = (data.sessions || []).filter((s) => s.reviewed).length;
  const markedSessionsCount = (data.sessions || []).filter(
    (s) => s.studentMark || s.teacherMark
  ).length;

  const agendaToday = useMemo(
    () =>
      sortItems(
        [
          ...sessionsToday.map((s) => ({ ...s, agendaType: 'Class' })),
          ...demosToday.map((d) => ({ ...d, agendaType: 'Demo' })),
          ...eventsToday.map((e) => ({ ...e, name: e.title, agendaType: 'Event' })),
        ],
        agendaSort,
        AGENDA_SORTS
      ),
    [sessionsToday, demosToday, eventsToday, agendaSort]
  );

  const visibleAgenda = useMemo(() => {
    if (agendaFilter === 'All') return agendaToday;
    if (agendaFilter === 'Pending') {
      return agendaToday.filter((s) => s.agendaType === 'Class' && (!s.studentMark || !s.teacherMark));
    }
    const targetType = agendaFilter === 'Classes' ? 'Class' : agendaFilter === 'Demos' ? 'Demo' : 'Event';
    return agendaToday.filter((s) => s.agendaType === targetType);
  }, [agendaToday, agendaFilter]);

  const unmarkedTodayCount = useMemo(
    () => sessionsToday.filter((s) => !s.studentMark || !s.teacherMark).length,
    [sessionsToday]
  );

  const attentionCount =
    pendingList.length +
    unassignedDemos.length +
    incompleteStudents.length +
    reviewSlotsCount +
    followUpCount +
    conflictsCount;

  const pct = (part, total) => (total > 0 ? Math.min(100, Math.round((part / total) * 100)) : 0);

  return (
    <div className="space-y-5">
      {/* Hero Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-widest text-muted">
            {dateLabel} · PKT · GMT+5
          </div>
          <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-ink sm:text-[28px]">
            {greeting}, {userName || 'Admin'} <span className="text-gold">✦</span>
          </h1>
          <p className="mt-1 text-xs text-muted sm:text-[13px]">
            Your daily overview of classes, demos, tasks, and student attendance.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="soft" onClick={() => askPrompt("Give me today's full academy briefing including urgent tasks and upcoming events")}>
            <Sparkles size={15} /> Daily Summary
          </Button>
          {canEdit && (
            <>
              <Button
                variant="secondary"
                onClick={() =>
                  setModal({
                    type: 'record',
                    table: 'tasks',
                    record: { dueDate: today, priority: 'High', status: 'To Do', category: 'Operations', assignee: 'Admin' },
                  })
                }
              >
                <CheckSquare size={15} /> + Task
              </Button>
              <Button
                variant="secondary"
                onClick={() =>
                  setModal({
                    type: 'record',
                    table: 'events',
                    record: { date: today, time: '17:00', end: '17:30', status: 'Scheduled', category: 'Academy Event' },
                  })
                }
              >
                <CalendarRange size={15} /> + Event
              </Button>
              <Button variant="primary" onClick={() => setModal({ type: 'quick-add' })}>
                <Plus size={16} /> Add new
              </Button>
            </>
          )}
        </div>
      </div>

      {/* 6-Card Executive KPI Strip */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard
          label="Enrolled students"
          value={enrolledStudents.length}
          delta={`${paidStudentsCount} paid · ${activeTeachers} teachers`}
          icon={GraduationCap}
          tint="mint"
          onClick={() => go('Students')}
        />
        <StatCard
          label="Open tasks"
          value={openTasks.length}
          delta={`${urgentTasksCount} urgent or high · ${autoAlerts.length} reminders`}
          icon={CheckSquare}
          tint="gold"
          onClick={() => go('Tasks')}
        />
        <StatCard
          label="Events today"
          value={todayActivity.total}
          delta={`${todayActivity.classes.length} classes · ${todayActivity.demos.length} demos${todayActivity.events.length ? ` · ${todayActivity.events.length} events` : ''}`}
          icon={CalendarRange}
          tint="blue"
          onClick={() => go('Events')}
        />
        <StatCard
          label="Demos"
          value={totalDemos}
          delta={`${demosToday.length} today · ${upcomingDemosCount} upcoming`}
          icon={Video}
          tint="gold"
          onClick={() => go('Demos')}
        />
        <StatCard
          label="Classes today"
          value={sessionsToday.length}
          delta={`${activeSlotsCount} weekly classes`}
          icon={CalendarDays}
          tint="mint"
          onClick={() => go('Schedule')}
        />
        <StatCard
          label="Attendance pending"
          value={pendingList.length}
          delta={overdueCount ? `${overdueCount} overdue` : 'All caught up'}
          icon={ListChecks}
          tint="rose"
          onClick={() => go('Attendance')}
        />
      </div>

      {/* Main Workspace Grid: Today's Unified Timeline + Priority Tasks */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.35fr_1fr]">
        {/* Left: Today's Unified Timeline + Upcoming Events */}
        <div className="space-y-4">
          <Card className="flex flex-col">
            <CardHeader
              title="Today's Schedule"
              sub={`${dateLabel} · Classes, demos & academy events (PKT)`}
              action={
                <>
                  {canEdit && onMarkAllPresent && unmarkedTodayCount > 0 && (
                    <Button
                      size="sm"
                      variant="soft"
                      onClick={() => onMarkAllPresent(today, '')}
                      title="Mark all today's scheduled classes as Present"
                    >
                      <CheckCheck size={13} /> Mark All Present
                    </Button>
                  )}
                  {agendaToday.length > 1 && (
                    <SortControl
                      compact
                      options={AGENDA_SORTS}
                      sort={agendaSort}
                      onChange={setAgendaSort}
                    />
                  )}
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand-2 hover:text-brand"
                    onClick={() => go('Schedule')}
                  >
                    Full schedule <ArrowRight size={14} />
                  </button>
                </>
              }
            />
            {agendaToday.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-4 py-2.5 sm:px-5">
                {['All', 'Classes', 'Demos', 'Events', 'Pending'].map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setAgendaFilter(f)}
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition ${
                      agendaFilter === f
                        ? 'border-brand bg-brand text-white'
                        : 'border-line bg-pale/60 text-muted hover:text-ink'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            )}
            {visibleAgenda.length === 0 ? (
              <EmptyState
                icon={CalendarDays}
                title={agendaToday.length ? 'No items match this filter' : 'Your day is clear'}
                sub={
                  agendaToday.length
                    ? 'Switch back to All to see the rest of today’s schedule.'
                    : 'No classes, demos, or events are scheduled for today.'
                }
                action={
                  agendaToday.length ? (
                    <Button variant="secondary" onClick={() => setAgendaFilter('All')}>
                      Show all
                    </Button>
                  ) : canEdit ? (
                    <Button variant="secondary" onClick={() => setModal({ type: 'quick-add' })}>
                      <Plus size={14} /> Add booking or event
                    </Button>
                  ) : null
                }
              />
            ) : (
              <div className="divide-y divide-line px-4 sm:px-5">
                {visibleAgenda.map((s) => (
                  <div
                    key={`${s.agendaType}-${s.id}`}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 sm:flex-nowrap"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="w-16 shrink-0 text-xs tabular-nums">
                        <TimeTag t={s.time} compact />
                      </div>
                      <div
                        className={`h-8 w-1 shrink-0 rounded-full ${
                          s.agendaType === 'Demo'
                            ? 'bg-gold'
                            : s.agendaType === 'Event'
                              ? 'bg-brand'
                              : 'bg-brand-2'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              if (s.agendaType === 'Class' && onOpenStudentCalendar) {
                                onOpenStudentCalendar(s.name || s.student, { initialDate: today });
                              } else if (s.agendaType === 'Demo') {
                                go('Demos', { selected: s });
                              } else if (s.agendaType === 'Event') {
                                go('Events', { selected: s });
                              } else {
                                go('Attendance');
                              }
                            }}
                            className="truncate text-left text-xs font-semibold text-ink hover:text-brand hover:underline sm:text-[13px]"
                          >
                            {s.name || s.student}
                          </button>
                          <Badge
                            status={
                              s.agendaType === 'Demo'
                                ? 'Scheduled'
                                : s.agendaType === 'Event'
                                  ? s.category || 'Confirmed'
                                  : 'Active'
                            }
                          >
                            {s.agendaType}
                          </Badge>
                          {s.studentMark && <Badge status={s.studentMark}>{s.studentMark}</Badge>}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted">
                          <span className="inline-flex items-center gap-1">
                            <BookOpen size={12} /> {s.teacher || s.location || 'Academy'}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock3 size={12} /> {s.time ? `${pktClock(s.time)} PKT` : 'All day / TBD'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {s.agendaType === 'Class' && onQuickMark && (
                        <div className="inline-flex gap-1">
                          {['Present', 'Absent', 'Excused'].map((markVal) => (
                            <button
                              key={markVal}
                              type="button"
                              title={`Mark student ${markVal}`}
                              onClick={() => onQuickMark(s, 'studentMark', markVal)}
                              className={`h-7 w-7 rounded-md border text-[11px] font-bold transition ${
                                s.studentMark === markVal
                                  ? markVal === 'Present'
                                    ? 'border-brand/40 bg-mint text-brand'
                                    : markVal === 'Absent'
                                      ? 'border-danger/40 bg-danger/10 text-danger'
                                      : 'border-gold/40 bg-[#f7f1e5] text-gold'
                                  : 'border-line bg-white text-muted hover:border-brand/30 hover:text-ink'
                              }`}
                            >
                              {markVal[0]}
                            </button>
                          ))}
                        </div>
                      )}
                      <button
                        type="button"
                        className="grid size-7 place-items-center rounded-lg border-0 bg-transparent text-muted hover:bg-pale hover:text-ink"
                        onClick={() =>
                          go(
                            s.agendaType === 'Demo'
                              ? 'Demos'
                              : s.agendaType === 'Event'
                                ? 'Events'
                                : 'Attendance'
                          )
                        }
                        aria-label="Open details"
                      >
                        <ChevronRight size={16} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Upcoming Events Strip */}
          <Card>
            <CardHeader
              title="Upcoming academy events"
              sub="Next 7 days · Meetings, milestones & follow-ups"
              action={
                <>
                  {upcomingEvents.length > 1 && (
                    <SortControl
                      compact
                      options={UPCOMING_EVENT_SORTS}
                      sort={eventsSort}
                      onChange={setEventsSort}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => go('Events')}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand-2 hover:text-brand"
                  >
                    Open calendar <ArrowRight size={14} />
                  </button>
                </>
              }
            />
            {upcomingEvents.length === 0 ? (
              <div className="p-4 text-xs text-muted">No upcoming events in the next 7 days.</div>
            ) : (
              <div className="divide-y divide-line px-4 sm:px-5">
                {upcomingEvents.slice(0, 4).map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => go('Events', { selected: ev })}
                    className="flex w-full items-center justify-between gap-3 py-3 text-left transition hover:bg-pale/50"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <b className="truncate text-xs font-semibold text-ink">{ev.title}</b>
                        <Badge status={ev.category}>{ev.category}</Badge>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-muted">
                        <span>{prettyDate(ev.date)}</span>
                        {ev.time && <span>{pktClock(ev.time)} PKT</span>}
                        {ev.teacher && <span>{ev.teacher}</span>}
                      </div>
                    </div>
                    <ChevronRight size={15} className="shrink-0 text-muted" />
                  </button>
                ))}
              </div>
            )}
          </Card>
        </div>

        {/* Right: Priority Tasks + Quick Actions */}
        <div className="space-y-4">
          <Card>
            <CardHeader
              title="Priority tasks"
              sub={`${openTasks.length} open · ${autoAlerts.length} pending follow-ups`}
              action={
                <>
                  {openTasks.length > 1 && (
                    <SortControl
                      compact
                      options={DASHBOARD_TASK_SORTS}
                      sort={tasksSort}
                      onChange={setTasksSort}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => go('Tasks')}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand-2 hover:text-brand"
                  >
                    All tasks <ArrowRight size={14} />
                  </button>
                </>
              }
            />
            {openTasks.length === 0 ? (
              <div className="p-5 text-center text-xs text-muted">
                All tasks are completed! Check Reminders in Tasks.
              </div>
            ) : (
              <div className="divide-y divide-line px-4 sm:px-5">
                {openTasks.slice(0, 6).map((t) => {
                  const isOverdue = t.dueDate && t.dueDate < today;
                  return (
                    <div key={t.id} className="flex items-start gap-2.5 py-3">
                      {onToggleTaskStatus && (
                        <button
                          type="button"
                          onClick={() => onToggleTaskStatus(t.id, 'Done')}
                          title="Mark task done"
                          className="mt-0.5 grid size-4 shrink-0 place-items-center rounded border border-muted/50 bg-white text-transparent transition hover:border-brand hover:text-brand"
                        >
                          <Check size={11} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => go('Tasks', { selected: t })}
                        className="min-w-0 flex-1 text-left"
                      >
                        <b className="line-clamp-1 block text-xs font-semibold text-ink hover:text-brand">
                          {t.title}
                        </b>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                          <Badge status={t.priority} className="px-1.5 py-0 text-[10px]">
                            {t.priority}
                          </Badge>
                          <span className="text-muted">{t.category}</span>
                          {t.dueDate && (
                            <span className={isOverdue ? 'font-bold text-danger' : 'text-muted'}>
                              · {prettyDate(t.dueDate)}
                            </span>
                          )}
                        </div>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <Card>
            <CardHeader title="Quick actions" sub="Common workflows, one click away" />
            <div className="divide-y divide-line px-4 sm:px-5">
              {[
                {
                  icon: CheckSquare,
                  title: 'Add a task',
                  sub: 'Track follow-ups, payments, or timetable fixes',
                  onClick: () =>
                    setModal({
                      type: 'record',
                      table: 'tasks',
                      record: { dueDate: today, priority: 'High', status: 'To Do', category: 'Operations', assignee: 'Admin' },
                    }),
                },
                {
                  icon: CalendarRange,
                  title: 'Schedule an event',
                  sub: 'Meetings, fee milestones, or orientations',
                  onClick: () =>
                    setModal({
                      type: 'record',
                      table: 'events',
                      record: { date: today, time: '17:00', end: '17:30', status: 'Scheduled', category: 'Academy Event' },
                    }),
                },
                {
                  icon: Users,
                  title: 'Add a new lead',
                  sub: 'Capture a prospective student inquiry',
                  onClick: () => setModal({ type: 'record', table: 'leads' }),
                },
                {
                  icon: Video,
                  title: 'Book a demo',
                  sub: 'Assign primary & up to 3 backup teachers',
                  onClick: () => setModal({ type: 'record', table: 'demos' }),
                },
                {
                  icon: ListChecks,
                  title: 'Mark attendance',
                  sub: 'Open daily attendance & unmarked classes',
                  onClick: () => go('Attendance'),
                },
                {
                  icon: BookOpenText,
                  title: 'Browse & share courses',
                  sub: 'View curriculum details & send on WhatsApp',
                  onClick: () => go('Courses'),
                },
              ].filter((item) => canEdit || item.title === 'Mark attendance' || item.title === 'Browse & share courses').map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.title}
                    type="button"
                    onClick={item.onClick}
                    className="group flex w-full items-center gap-3 py-3 text-left transition"
                  >
                    <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-pale text-brand-2 transition group-hover:bg-mint">
                      <Icon size={16} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <b className="block text-xs font-semibold text-ink group-hover:text-brand">
                        {item.title}
                      </b>
                      <span className="mt-0.5 block truncate text-[11px] text-muted">{item.sub}</span>
                    </div>
                    <ChevronRight size={15} className="text-muted transition group-hover:translate-x-0.5" />
                  </button>
                );
              })}
            </div>
          </Card>
        </div>
      </div>

      {/* Academy Summary */}
      <Card>
        <CardHeader
          title="Academy Summary"
          sub="Admissions, fees, weekly classes, and attendance overview"
        />
        <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              label: 'Admissions Progress',
              value: `${convertedLeads} / ${totalLeads}`,
              sub: `${(data.intake || []).length} intake · ${totalDemos} demos · ${enrolledStudents.length} enrolled`,
              percent: pct(convertedLeads, totalLeads),
              barCls: 'bg-brand',
            },
            {
              label: 'First-Month Fees',
              value: `${paidStudentsCount} / ${enrolledStudents.length}`,
              sub: `${enrolledStudents.length - paidStudentsCount} awaiting payment`,
              percent: pct(paidStudentsCount, enrolledStudents.length),
              barCls: 'bg-gold',
            },
            {
              label: 'Timetable Setup',
              value: `${activeSlotsCount} / ${totalSlotsRelevant}`,
              sub: `${reviewSlotsCount} classes needing confirmation`,
              percent: pct(activeSlotsCount, totalSlotsRelevant),
              barCls: 'bg-brand-2',
            },
            {
              label: 'Attendance Checked',
              value: `${reviewedSessionsCount} / ${markedSessionsCount || (data.sessions || []).length}`,
              sub: `${pendingList.length} classes pending attendance`,
              percent: pct(reviewedSessionsCount, Math.max(1, markedSessionsCount)),
              barCls: 'bg-brand',
            },
          ].map((m) => (
            <div key={m.label} className="rounded-xl border border-line bg-pale/50 p-3.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-semibold text-ink">{m.label}</span>
                <b className="font-display text-sm font-bold text-brand">{m.value}</b>
              </div>
              <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-line">
                <div
                  className={`h-full rounded-full transition-all ${m.barCls}`}
                  style={{ width: `${m.percent}%` }}
                />
              </div>
              <span className="mt-2 block text-[11px] text-muted">{m.sub}</span>
            </div>
          ))}
        </div>
      </Card>

      {/* Needs Attention */}
      <Card>
        <CardHeader
          title="Needs attention"
          sub="Items needing admin action today"
          action={<Badge status={attentionCount ? 'Pending' : 'Active'}>{attentionCount} items</Badge>}
        />
        <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => go('Attendance')}
            className="flex items-center gap-3 rounded-xl border border-line bg-pale/60 p-3 text-left transition hover:border-brand/30 hover:bg-white"
          >
            <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#f8f1e5] text-gold">
              <ListChecks size={17} />
            </div>
            <div className="min-w-0 flex-1">
              <b className="block text-xs font-semibold text-ink">
                {pendingList.length} attendance pending
              </b>
              <span className="mt-0.5 block text-[11px] text-muted">Mark student & teacher</span>
            </div>
            <ArrowRight size={15} className="shrink-0 text-muted" />
          </button>

          <button
            type="button"
            onClick={() => go('Schedule', { scheduleTab: 'Slots' })}
            className="flex items-center gap-3 rounded-xl border border-line bg-pale/60 p-3 text-left transition hover:border-brand/30 hover:bg-white"
          >
            <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-mint text-brand">
              <CalendarDays size={17} />
            </div>
            <div className="min-w-0 flex-1">
              <b className="block text-xs font-semibold text-ink">
                {reviewSlotsCount} classes to confirm
              </b>
              <span className="mt-0.5 block text-[11px] text-muted">Confirm day & time</span>
            </div>
            <ArrowRight size={15} className="shrink-0 text-muted" />
          </button>

          <button
            type="button"
            onClick={() => go('Students')}
            className="flex items-center gap-3 rounded-xl border border-line bg-pale/60 p-3 text-left transition hover:border-brand/30 hover:bg-white"
          >
            <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-danger/10 text-danger">
              <AlertTriangle size={17} />
            </div>
            <div className="min-w-0 flex-1">
              <b className="block text-xs font-semibold text-ink">
                {incompleteStudents.length} missing time/teacher
              </b>
              <span className="mt-0.5 block text-[11px] text-muted">Complete student schedule</span>
            </div>
            <ArrowRight size={15} className="shrink-0 text-muted" />
          </button>

          <button
            type="button"
            onClick={() => go('Demos')}
            className="flex items-center gap-3 rounded-xl border border-line bg-pale/60 p-3 text-left transition hover:border-brand/30 hover:bg-white"
          >
            <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#edf2f2] text-brand-2">
              <Video size={17} />
            </div>
            <div className="min-w-0 flex-1">
              <b className="block text-xs font-semibold text-ink">
                {unassignedDemos.length} demos need a teacher
              </b>
              <span className="mt-0.5 block text-[11px] text-muted">Assign a teacher</span>
            </div>
            <ArrowRight size={15} className="shrink-0 text-muted" />
          </button>

          {followUpCount > 0 && (
            <button
              type="button"
              onClick={() => go('Follow-ups')}
              className="flex items-center gap-3 rounded-xl border border-line bg-pale/60 p-3 text-left transition hover:border-brand/30 hover:bg-white"
            >
              <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#f8f1e5] text-gold">
                <PhoneCall size={17} />
              </div>
              <div className="min-w-0 flex-1">
                <b className="block text-xs font-semibold text-ink">
                  {followUpCount} follow-ups awaiting payment
                </b>
                <span className="mt-0.5 block text-[11px] text-muted">Confirm payment &amp; enroll</span>
              </div>
              <ArrowRight size={15} className="shrink-0 text-muted" />
            </button>
          )}

          {conflictsCount > 0 && (
            <button
              type="button"
              onClick={() => go('Issues')}
              className="flex items-center gap-3 rounded-xl border border-line bg-pale/60 p-3 text-left transition hover:border-brand/30 hover:bg-white"
            >
              <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-danger/10 text-danger">
                <AlertTriangle size={17} />
              </div>
              <div className="min-w-0 flex-1">
                <b className="block text-xs font-semibold text-ink">
                  {conflictsCount} schedule conflict{conflictsCount === 1 ? '' : 's'}
                </b>
                <span className="mt-0.5 block text-[11px] text-muted">Resolve timing overlap</span>
              </div>
              <ArrowRight size={15} className="shrink-0 text-muted" />
            </button>
          )}
        </div>
      </Card>

      {/* Assistant Banner */}
      <div className="flex flex-col gap-3 rounded-2xl border border-brand/15 bg-mint/60 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3 sm:items-center">
          <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-brand shadow-xs">
            <Sparkles size={20} />
          </div>
          <div>
            <b className="block font-display text-sm font-bold text-ink">
              SYB Assistant
            </b>
            <p className="mt-0.5 text-xs text-ink/75">
              Ask about pending fees, follow-ups, class schedules, attendance, or add new bookings.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => askPrompt('Prioritize my urgent tasks and upcoming events')}>
            Prioritize tasks
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              askPrompt(
                'I want to add a new demo class — ask me for the student name, date, time, and teacher, then prepare the record.'
              )
            }
          >
            Add demo
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => askPrompt('Which students have pending attendance, unconfirmed classes, or due fees?')}
          >
            Ask Assistant <ArrowRight size={14} />
          </Button>
        </div>
      </div>
    </div>
  );
}
