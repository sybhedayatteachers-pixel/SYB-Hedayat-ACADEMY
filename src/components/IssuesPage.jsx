import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Pencil,
  Search,
  ShieldAlert,
  Sparkles,
  UserCheck,
  Video,
  X,
} from 'lucide-react';
import { prettyDate } from '../lib/constants.js';
import { getPlanDaysMismatches } from '../lib/syncEngine.js';
import { Badge, Button, Card, EmptyState, PageHeader, StatCard, TimeTag } from './ui.jsx';
import { EntityHover } from './EntityHover.jsx';
import { usePermissions } from '../lib/permissions.js';

const TYPE_TABS = [
  ['all', 'All Issues'],
  ['regular-regular', 'Regular vs Regular'],
  ['demo-regular', 'Demo vs Regular'],
  ['demo-demo', 'Demo vs Demo'],
  ['outside-hours', 'Outside Teacher Hours'],
  ['plan-days', 'Plan vs Days'],
];

export function IssuesPage({
  data,
  conflicts = [],
  setModal,
  onMarkAttendance,
  onOpenQuickView,
  askPrompt,
}) {
  const { canEdit, can } = usePermissions();
  const canFixIssue = can ? can('attendance') : canEdit;
  const [typeFilter, setTypeFilter] = useState('all');
  const [teacherFilter, setTeacherFilter] = useState('All');
  const [timeFilter, setTimeFilter] = useState('all');
  const [query, setQuery] = useState('');

  // "4 days a week" plan with only 2 class days picked - listed together with
  // the teacher conflicts so every issue lives on this one page.
  const planDaysMismatches = useMemo(() => getPlanDaysMismatches(data), [data]);
  const allRows = useMemo(
    () => [...conflicts, ...planDaysMismatches],
    [conflicts, planDaysMismatches]
  );

  const counts = useMemo(() => {
    let regularRegular = 0;
    let demoRegular = 0;
    let demoDemo = 0;
    let outsideHours = 0;
    for (const c of conflicts) {
      if (c.type === 'regular-regular') regularRegular++;
      else if (c.type === 'demo-regular') demoRegular++;
      else if (c.type === 'demo-demo') demoDemo++;
      else if (c.type === 'outside-hours') outsideHours++;
    }
    return {
      total: conflicts.length,
      regularRegular,
      demoRegular,
      demoDemo,
      outsideHours,
      planDays: planDaysMismatches.length,
    };
  }, [conflicts, planDaysMismatches]);

  const teacherNames = useMemo(() => {
    const names = new Set((data?.teachers || []).map((t) => t.name).filter(Boolean));
    for (const c of allRows) if (c.teacher) names.add(c.teacher);
    return ['All', ...Array.from(names).sort()];
  }, [data?.teachers, allRows]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allRows.filter((c) => {
      if (typeFilter !== 'all' && c.type !== typeFilter) return false;
      if (teacherFilter !== 'All' && c.teacher !== teacherFilter) return false;
      if (timeFilter === 'upcoming' && !c.isUpcoming) return false;
      if (timeFilter === 'past' && c.isUpcoming) return false;
      if (!q) return true;
      return [
        c.teacher,
        c.typeLabel,
        c.name,
        c.plan,
        c.days,
        c.date,
        c.weekday,
        c.time,
        c.itemA?.name,
        c.itemB?.name,
        c.itemA?.kindLabel,
        c.itemB?.kindLabel,
      ].some((v) => String(v || '').toLowerCase().includes(q));
    });
  }, [allRows, typeFilter, teacherFilter, timeFilter, query]);

  const hasFilters = typeFilter !== 'all' || teacherFilter !== 'All' || timeFilter !== 'all' || query.trim();
  const clearFilters = () => {
    setTypeFilter('all');
    setTeacherFilter('All');
    setTimeFilter('all');
    setQuery('');
  };

  const renderBookingSide = (item, sideLabel) => (    <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-line bg-pale/60 p-3">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-muted">
            {sideLabel} · {item.kindLabel}
          </span>
          <Badge status={item.status}>{item.status}</Badge>
        </div>
        <b className="mt-1.5 block break-words text-xs font-bold text-ink">
          {/demo/i.test(item.kindLabel || item.table || '') ? (
            <EntityHover kind="demo" name={item.name} demoId={item.record?.id} data={data} onOpen={onOpenQuickView}>
              {item.name}
            </EntityHover>
          ) : (
            <EntityHover kind="student" name={item.name} studentId={item.record?.studentId || item.record?.student} data={data} onOpen={onOpenQuickView}>
              {item.name}
            </EntityHover>
          )}
        </b>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted">
          <span>{item.date ? prettyDate(item.date) : `Every ${item.weekday}`}</span>
          <span>·</span>
          <TimeTag t={item.time} compact />
          {item.end && (
            <>
              <span>–</span>
              <TimeTag t={item.end} compact />
            </>
          )}
        </div>
      </div>

      {item.record && canFixIssue && (
        <div className="flex items-center justify-end">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setModal({ type: 'record', table: item.table, record: item.record })}
          >
            <Pencil size={12} /> Edit {item.kindLabel}
          </Button>
        </div>
      )}
    </div>
  );

  const renderPlanDaysIssue = (item) => (
    <div key={item.id} className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-gold/15 text-gold">
            <CalendarClock size={14} />
          </span>
          <b className="font-display text-sm font-bold text-ink">
            <EntityHover
              kind={item.table === 'demos' ? 'demo' : 'student'}
              name={item.name}
              studentId={item.table === 'students' ? item.record?.id : undefined}
              demoId={item.table === 'demos' ? item.record?.id : undefined}
              data={data}
              onOpen={onOpenQuickView}
            >
              {item.name}
            </EntityHover>
          </b>
          <Badge status="Pending">Plan vs Class Days</Badge>
          <span className="rounded-md border border-line bg-pale px-2 py-0.5 text-[11px] font-semibold text-muted">
            {item.table === 'demos' ? 'Demo' : 'Student'}
          </span>
        </div>
        <span className="text-xs text-muted">
          {item.teacher ? `Teacher: ${item.teacher}` : 'No teacher assigned'}
        </span>
      </div>

      <div className="rounded-xl border border-gold/30 bg-[#fbf7ec] px-3 py-2 text-xs leading-relaxed text-[#755d34]">
        The plan is <b>{item.plan}</b> ({item.planDays} days a week) but only{' '}
        <b>{item.scheduledDays}</b> class day{item.scheduledDays === 1 ? '' : 's'} selected
        {item.days ? ` (${item.days})` : ''} - <b>{item.missingDays} day{item.missingDays === 1 ? '' : 's'} missing</b>.
        Add the missing days or change the plan.
      </div>

      {canFixIssue && item.record && (
        <div className="flex justify-end">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setModal({ type: 'record', table: item.table, record: item.record })}
          >
            <Pencil size={12} /> Edit {item.table === 'demos' ? 'Demo' : 'Student'}
          </Button>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="SCHEDULE CONFLICTS"
        title="Issues"
        sub="Existing teacher timing overlaps across regular classes and demos, plus plans whose day count doesn't match the selected class days. New conflicting bookings are blocked automatically."
        primaryAction={
          <Button
            variant="soft"
            onClick={() =>
              askPrompt(
                'Review all current teacher schedule conflicts in Issues and suggest the best way to resolve each overlap.'
              )
            }
          >
            <Sparkles size={14} /> Ask Assistant
          </Button>
        }
      />

      {/* Active Rule Banner */}
      <div className="flex items-start gap-2.5 rounded-xl border border-brand/20 bg-mint/50 px-4 py-3 text-xs text-ink">
        <ShieldAlert size={16} className="mt-0.5 shrink-0 text-brand" />
        <div className="min-w-0 flex-1 leading-relaxed">
          <b className="font-bold text-brand">Active Scheduling Rule:</b> Teachers cannot be double-booked
          across regular classes, demos, or coverup classes on any overlapping day and time, and every
          booking reserves a minimum <b>1-hour window</b> for error &amp; time management. Coverup classes
          require a completely free 1-hour window. Exceptions: (1) for a <b>demo</b>, mark an absent regular
          student <b>Absent</b> or <b>Excused</b> first; (2) for <b>siblings or relatives studying together</b>,
          record their relation + notes and confirm before sharing one teacher at the exact same time (separate-study
          siblings need separate teachers or 1-hour windows). Teachers with saved <b>weekly working hours</b> can only be
          booked inside those hours for that weekday — existing bookings outside them appear here under{' '}
          <b>Outside Teacher Hours</b> for you to review and fix.
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <StatCard
          label="Total Conflicts"
          value={counts.total}
          delta={counts.total ? 'Existing overlaps to review' : 'All schedules clear'}
          icon={AlertTriangle}
          tint={counts.total ? 'rose' : 'mint'}
          onClick={() => setTypeFilter('all')}
        />
        <StatCard
          label="Regular vs Regular"
          value={counts.regularRegular}
          delta="Overlapping regular classes"
          icon={CalendarClock}
          tint="gold"
          onClick={() => setTypeFilter('regular-regular')}
        />
        <StatCard
          label="Demo vs Regular"
          value={counts.demoRegular}
          delta="Can free via Absent / Excused"
          icon={UserCheck}
          tint="blue"
          onClick={() => setTypeFilter('demo-regular')}
        />
        <StatCard
          label="Demo vs Demo"
          value={counts.demoDemo}
          delta="Same teacher at same demo hour"
          icon={Video}
          tint="rose"
          onClick={() => setTypeFilter('demo-demo')}
        />
        <StatCard
          label="Outside Teacher Hours"
          value={counts.outsideHours}
          delta="Booked outside saved weekly hours"
          icon={CalendarClock}
          tint="gold"
          onClick={() => setTypeFilter('outside-hours')}
        />
        <StatCard
          label="Plan vs Days"
          value={counts.planDays}
          delta="Plan asks for more days than selected"
          icon={CalendarClock}
          tint={counts.planDays ? 'gold' : 'mint'}
          onClick={() => setTypeFilter('plan-days')}
        />
      </div>

      {/* Filters & List */}
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
          <div className="inline-flex flex-wrap rounded-lg border border-line bg-pale p-0.5">
            {TYPE_TABS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTypeFilter(key)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  typeFilter === key ? 'bg-white text-brand shadow-xs' : 'text-muted hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-line bg-pale p-0.5">
              {[
                ['all', 'All Dates'],
                ['upcoming', 'Upcoming / Active'],
                ['past', 'Past'],
              ].map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setTimeFilter(k)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                    timeFilter === k ? 'bg-white text-brand shadow-2xs' : 'text-muted hover:text-ink'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <select
              value={teacherFilter}
              onChange={(e) => setTeacherFilter(e.target.value)}
              className="h-8 rounded-lg border border-line bg-white px-2.5 text-xs font-medium text-ink outline-0"
            >
              {teacherNames.map((t) => (
                <option key={t} value={t}>
                  {t === 'All' ? 'All teachers' : t}
                </option>
              ))}
            </select>

            <div className="order-last ml-auto flex h-8 items-center gap-2 rounded-lg border border-line bg-pale px-2.5 max-sm:ml-0 max-sm:w-full">
              <Search size={13} className="text-muted" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search teacher or student…"
                className="w-36 border-0 bg-transparent text-xs text-ink outline-0 placeholder:text-muted sm:w-44"
              />
            </div>
            {hasFilters && (
              <Button size="sm" variant="secondary" onClick={clearFilters}>
                <X size={13} /> Clear filters
              </Button>
            )}
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title={allRows.length === 0 ? 'No issues found' : 'No matching issues'}
            sub={
              allRows.length === 0
                ? 'Every teacher has clean, non-overlapping timings and every plan matches its selected class days.'
                : 'Try clearing a filter or search term to view other recorded issues.'
            }
          />
        ) : (
          <div className="divide-y divide-line">
            {filtered.map((conflict) =>
              conflict.type === 'plan-days' ? (
                renderPlanDaysIssue(conflict)
              ) : (
              <div key={conflict.id} className="space-y-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-danger/10 text-danger">
                      <AlertTriangle size={14} />
                    </span>
                    <b className="font-display text-sm font-bold text-ink">
                      <EntityHover kind="teacher" name={conflict.teacher} data={data} onOpen={onOpenQuickView}>
                        {conflict.teacher}
                      </EntityHover>
                    </b>
                    <Badge status="conflict">{conflict.typeLabel}</Badge>
                    {conflict.isBufferConflict && (
                      <Badge status="Pending">Within 1-hr gap</Badge>
                    )}
                    <span className="rounded-md border border-line bg-pale px-2 py-0.5 text-[11px] font-semibold text-muted">
                      {conflict.isUpcoming ? 'Upcoming / Active' : 'Past'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                    <span>
                      {conflict.date ? `${conflict.weekday}, ${prettyDate(conflict.date)}` : `Every ${conflict.weekday}`}
                    </span>
                    <span>·</span>
                    <TimeTag t={conflict.time} compact />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {renderBookingSide(conflict.itemA, 'Booking 1')}
                  {renderBookingSide(conflict.itemB, 'Booking 2')}
                </div>

                {conflict.type === 'outside-hours' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gold/30 bg-[#fbf7ec] px-3 py-2 text-xs text-[#755d34]">
                    <span>
                      {conflict.hoursViolation ||
                        `${conflict.itemA.name} is booked outside ${conflict.teacher}’s working hours for ${conflict.weekday}s.`}
                      {conflict.teacherHoursLabel && (
                        <>
                          {' '}
                          Saved hours: <b>{conflict.teacherHoursLabel}</b> PKT.
                        </>
                      )}{' '}
                      Move this booking inside the teacher’s hours, or update the teacher’s weekly hours if they changed.
                    </span>
                    {canFixIssue && conflict.itemA.record && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setModal({ type: 'record', table: conflict.itemA.table, record: conflict.itemA.record })}
                      >
                        <Pencil size={12} /> Edit Booking
                      </Button>
                    )}
                  </div>
                )}

                {conflict.canFreeByAbsence && conflict.absenceTarget && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gold/30 bg-[#fbf7ec] px-3 py-2 text-xs text-[#755d34]">
                    <span>
                      Is <b>{conflict.absenceTarget.name}</b> not taking class on{' '}
                      <b>{prettyDate(conflict.date)}</b>? Mark their attendance to free this time for the demo:
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      {canFixIssue && (
                        <>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => onMarkAttendance(conflict.absenceTarget, 'studentMark', 'Absent')}
                          >
                            Mark Absent
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => onMarkAttendance(conflict.absenceTarget, 'studentMark', 'Excused')}
                          >
                            Mark Excused
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
              )
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
