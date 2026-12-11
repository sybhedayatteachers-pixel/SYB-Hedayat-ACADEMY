import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CalendarDays,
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
import { getGreetingPKT, pktClock, todayISO } from '../lib/constants.js';
import {
  auditAndRepairDatabase,
  getDaySessions,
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
}) {
  const today = todayISO();
  const greeting = getGreetingPKT();

  const activeStudents = useMemo(
    () => (data.students || []).filter((x) => x.status === 'Enrolled').length,
    [data.students]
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

  const unassignedDemos = useMemo(
    () => (data.demos || []).filter((x) => x.status === 'Scheduled' && !x.teacher),
    [data.demos]
  );
  const incompleteStudents = useMemo(
    () => (data.students || []).filter((x) => x.status === 'Enrolled' && (!x.teacher || !x.time)),
    [data.students]
  );
  const syncAudit = useMemo(() => auditAndRepairDatabase(data), [data]);

  const agendaToday = useMemo(
    () =>
      [
        ...sessionsToday.map((s) => ({ ...s, agendaType: 'Class' })),
        ...demosToday.map((d) => ({ ...d, agendaType: 'Demo' })),
      ].sort((a, b) => (a.time || '').localeCompare(b.time || '')),
    [sessionsToday, demosToday]
  );

  const attentionCount =
    pendingList.length + unassignedDemos.length + incompleteStudents.length + syncAudit.autoFixableCount;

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
            Real-time academy overview — students, teachers, classes, and attendance stay synced automatically.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="soft" onClick={() => askPrompt("Give me today's full academy briefing")}>
            <Sparkles size={15} /> AI Briefing
          </Button>
          <Button variant="primary" onClick={() => setModal({ type: 'quick-add' })}>
            <Plus size={16} /> Add new
          </Button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <StatCard
          label="Enrolled students"
          value={activeStudents}
          delta={`${activeTeachers} active teachers`}
          icon={GraduationCap}
          tint="mint"
          onClick={() => go('Students')}
        />
        <StatCard
          label="Demos today"
          value={demosToday.length}
          delta={`${upcomingDemosCount} upcoming`}
          icon={Video}
          tint="gold"
          onClick={() => go('Demos')}
        />
        <StatCard
          label="Classes today"
          value={sessionsToday.length}
          delta="Synced from timetable"
          icon={CalendarDays}
          tint="blue"
          onClick={() => go('Schedule')}
        />
        <StatCard
          label="Attendance pending"
          value={pendingList.length}
          delta={pendingList.length ? 'Needs your attention' : 'All caught up'}
          icon={ListChecks}
          tint="rose"
          onClick={() => go('Attendance')}
        />
      </div>

      {/* Schedule + Quick Actions */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.5fr_1fr]">
        <Card className="flex flex-col">
          <CardHeader
            title="Today's schedule"
            sub={`${dateLabel} · Pakistan Standard Time (PKT)`}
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
              sub="No classes or demos are booked for today."
              action={
                <Button variant="secondary" onClick={() => setModal({ type: 'quick-add' })}>
                  <Plus size={14} /> Schedule a session
                </Button>
              }
            />
          ) : (
            <div className="divide-y divide-line px-4 sm:px-5">
              {agendaToday.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 sm:flex-nowrap"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="w-16 shrink-0 text-xs tabular-nums">
                      <TimeTag t={s.time} compact />
                    </div>
                    <div
                      className={`h-8 w-1 shrink-0 rounded-full ${
                        s.agendaType === 'Demo' ? 'bg-gold' : 'bg-brand-2'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <b className="truncate text-xs font-semibold text-ink sm:text-[13px]">
                          {s.name || s.student}
                        </b>
                        <Badge status={s.agendaType === 'Demo' ? 'Scheduled' : 'Active'}>
                          {s.agendaType}
                        </Badge>
                        {s.studentMark && <Badge status={s.studentMark}>{s.studentMark}</Badge>}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted">
                        <span className="inline-flex items-center gap-1">
                          <BookOpen size={12} /> {s.teacher || 'Teacher not assigned'}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock3 size={12} /> {s.time ? `${pktClock(s.time)} PKT` : 'Time not set'}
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
                      onClick={() => go(s.agendaType === 'Demo' ? 'Demos' : 'Attendance')}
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

        <Card>
          <CardHeader title="Quick actions" sub="Common workflows, one click away" />
          <div className="divide-y divide-line px-4 sm:px-5">
            {[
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
              {
                icon: GraduationCap,
                title: 'Enroll a student',
                sub: 'Auto-creates synced weekly class slots',
                onClick: () => setModal({ type: 'record', table: 'students' }),
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.title}
                  type="button"
                  onClick={item.onClick}
                  className="group flex w-full items-center gap-3 py-3.5 text-left transition"
                >
                  <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-pale text-brand-2 transition group-hover:bg-mint">
                    <Icon size={17} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <b className="block text-xs font-semibold text-ink group-hover:text-brand">
                      {item.title}
                    </b>
                    <span className="mt-0.5 block truncate text-[11px] text-muted">{item.sub}</span>
                  </div>
                  <ChevronRight size={16} className="text-muted transition group-hover:translate-x-0.5" />
                </button>
              );
            })}
          </div>
        </Card>
      </div>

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
            onClick={() => go('Demos')}
            className="flex items-center gap-3 rounded-xl border border-line bg-pale/60 p-3 text-left transition hover:border-brand/30 hover:bg-white"
          >
            <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-mint text-brand">
              <Video size={17} />
            </div>
            <div className="min-w-0 flex-1">
              <b className="block text-xs font-semibold text-ink">
                {unassignedDemos.length} demos need teacher
              </b>
              <span className="mt-0.5 block text-[11px] text-muted">Confirm teacher or backup</span>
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
              Ask questions, generate formatted reports, mark attendance, or update any table safely.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => askPrompt("Show today's schedule")}>
            Today&apos;s schedule
          </Button>
          <Button variant="secondary" size="sm" onClick={() => askPrompt('Audit & sync database')}>
            Audit database
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => askPrompt('Which students have pending attendance or due payments?')}
          >
            Ask AI <ArrowRight size={14} />
          </Button>
        </div>
      </div>
    </div>
  );
}
