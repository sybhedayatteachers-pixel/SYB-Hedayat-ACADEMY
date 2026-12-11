import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CalendarDays,
  CalendarRange,
  Check,
  CheckSquare,
  ChevronRight,
  Clock3,
  GraduationCap,
  ListChecks,
  Plus,
  RefreshCw,
  Sparkles,
  Users,
  Video,
} from 'lucide-react';
import { getGreetingPKT, pktClock, prettyDate, shiftDate, todayISO } from '../lib/constants.js';
import {
  auditAndRepairDatabase,
  getAutoOperationalTasks,
  getDaySessions,
  getOverdueSessions,
  getPendingAttendance,
} from '../lib/syncEngine.js';
import { Badge, Button, Card, CardHeader, EmptyState, StatCard, TimeTag } from './ui.jsx';

export function OverviewPage({
  dateLabel,
  userName,
  data,
  go,
  setModal,
  askPrompt,
  onQuickMark,
  onToggleTaskStatus,
}) {
  const today = todayISO();
  const nextWeek = shiftDate(today, 7);
  const greeting = getGreetingPKT();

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
      (data.tasks || [])
        .filter((t) => t.status !== 'Done')
        .sort((a, b) => {
          const r = { Urgent: 0, High: 1, Medium: 2, Low: 3 };
          return (r[a.priority] ?? 9) - (r[b.priority] ?? 9) || (a.dueDate || '9999').localeCompare(b.dueDate || '9999');
        }),
    [data.tasks]
  );
  const urgentTasksCount = useMemo(
    () => openTasks.filter((t) => t.priority === 'Urgent' || t.priority === 'High').length,
    [openTasks]
  );

  const eventsToday = useMemo(
    () => (data.events || []).filter((e) => e.date === today && e.status !== 'Cancelled'),
    [data.events, today]
  );
  const upcomingEvents = useMemo(
    () =>
      (data.events || [])
        .filter((e) => e.status !== 'Cancelled' && e.date >= today && e.date <= nextWeek)
        .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.time || '').localeCompare(b.time || '')),
    [data.events, today, nextWeek]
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
  const syncAudit = useMemo(() => auditAndRepairDatabase(data), [data]);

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
      [
        ...sessionsToday.map((s) => ({ ...s, agendaType: 'Class' })),
        ...demosToday.map((d) => ({ ...d, agendaType: 'Demo' })),
        ...eventsToday.map((e) => ({ ...e, name: e.title, agendaType: 'Event' })),
      ].sort((a, b) => (a.time || '').localeCompare(b.time || '')),
    [sessionsToday, demosToday, eventsToday]
  );

  const attentionCount =
    pendingList.length +
    unassignedDemos.length +
    incompleteStudents.length +
    reviewSlotsCount +
    syncAudit.autoFixableCount;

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
            Unified command center — tasks, events, demos, timetables, and attendance synced live from your academy data.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="soft" onClick={() => askPrompt("Give me today's full academy briefing including urgent tasks and upcoming events")}>
            <Sparkles size={15} /> AI Briefing
          </Button>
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
          delta={`${urgentTasksCount} urgent/high · ${autoAlerts.length} alerts`}
          icon={CheckSquare}
          tint="gold"
          onClick={() => go('Tasks')}
        />
        <StatCard
          label="Events (7 days)"
          value={upcomingEvents.length}
          delta={upcomingEvents[0]?.title || 'Academy calendar'}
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
          delta={`${activeSlotsCount} active weekly slots`}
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
              title="Today's unified timeline"
              sub={`${dateLabel} · Classes, demos & academy events (PKT)`}
              action={
                <button
                  type="button"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-brand-2 hover:text-brand"
                  onClick={() => go('Schedule')}
                >
                  Full schedule <ArrowRight size={14} />
                </button>
              }
            />
            {agendaToday.length === 0 ? (
              <EmptyState
                icon={CalendarDays}
                title="Your day is clear"
                sub="No classes, demos, or events are scheduled for today."
                action={
                  <Button variant="secondary" onClick={() => setModal({ type: 'quick-add' })}>
                    <Plus size={14} /> Add booking or event
                  </Button>
                }
              />
            ) : (
              <div className="divide-y divide-line px-4 sm:px-5">
                {agendaToday.map((s) => (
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
                          <b className="truncate text-xs font-semibold text-ink sm:text-[13px]">
                            {s.name || s.student}
                          </b>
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
                <button
                  type="button"
                  onClick={() => go('Events')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-brand-2 hover:text-brand"
                >
                  Open calendar <ArrowRight size={14} />
                </button>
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
              sub={`${openTasks.length} open · ${autoAlerts.length} auto-detected ops alerts`}
              action={
                <button
                  type="button"
                  onClick={() => go('Tasks')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-brand-2 hover:text-brand"
                >
                  All tasks <ArrowRight size={14} />
                </button>
              }
            />
            {openTasks.length === 0 ? (
              <div className="p-5 text-center text-xs text-muted">
                All manual tasks are completed! Check live alerts in Tasks.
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
                  sub: 'Open daily register & overdue sessions',
                  onClick: () => go('Attendance'),
                },
              ].map((item) => {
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

      {/* Academy Funnel & Operational Health */}
      <Card>
        <CardHeader
          title="Academy pipeline & operational health"
          sub="Live metrics synced across Leads, Demos, Enrollment, Timetable & Attendance"
        />
        <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              label: 'Lead conversion',
              value: `${convertedLeads} / ${totalLeads}`,
              sub: `${totalDemos} demos logged · ${enrolledStudents.length} enrolled`,
              percent: pct(convertedLeads, totalLeads),
              barCls: 'bg-brand',
            },
            {
              label: 'Month-1 payments',
              value: `${paidStudentsCount} / ${enrolledStudents.length}`,
              sub: `${enrolledStudents.length - paidStudentsCount} awaiting verification`,
              percent: pct(paidStudentsCount, enrolledStudents.length),
              barCls: 'bg-gold',
            },
            {
              label: 'Timetable readiness',
              value: `${activeSlotsCount} / ${totalSlotsRelevant}`,
              sub: `${reviewSlotsCount} slots in Review status`,
              percent: pct(activeSlotsCount, totalSlotsRelevant),
              barCls: 'bg-brand-2',
            },
            {
              label: 'Attendance reviewed',
              value: `${reviewedSessionsCount} / ${markedSessionsCount || (data.sessions || []).length}`,
              sub: `${pendingList.length} pending marks across register`,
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
          sub="Live operational & database checks"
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
                {reviewSlotsCount} slots in Review
              </b>
              <span className="mt-0.5 block text-[11px] text-muted">Confirm weekday & time</span>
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
            onClick={() => go('Settings')}
            className="flex items-center gap-3 rounded-xl border border-line bg-pale/60 p-3 text-left transition hover:border-brand/30 hover:bg-white"
          >
            <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#edf2f2] text-brand-2">
              <RefreshCw size={17} />
            </div>
            <div className="min-w-0 flex-1">
              <b className="block text-xs font-semibold text-ink">
                {syncAudit.autoFixableCount} sync fixes ready
              </b>
              <span className="mt-0.5 block text-[11px] text-muted">Inspect database audit</span>
            </div>
            <ArrowRight size={15} className="shrink-0 text-muted" />
          </button>
        </div>
      </Card>

      {/* AI Launchpad */}
      <div className="flex flex-col gap-3 rounded-2xl border border-brand/15 bg-mint/60 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3 sm:items-center">
          <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-brand shadow-xs">
            <Sparkles size={20} />
          </div>
          <div>
            <b className="block font-display text-sm font-bold text-ink">
              Academy AI Operations Assistant
            </b>
            <p className="mt-0.5 text-xs text-ink/75">
              Ask questions, prioritize tasks & events, generate reports, mark attendance, or update any table safely.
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
            onClick={() => askPrompt('Which students have pending attendance, review slots, or due payments?')}
          >
            Ask AI <ArrowRight size={14} />
          </Button>
        </div>
      </div>
    </div>
  );
}
