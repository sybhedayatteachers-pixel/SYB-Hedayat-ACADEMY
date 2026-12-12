import React, { useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  Ban,
  BookOpen,
  CalendarCheck,
  ChevronDown,
  ChevronRight,
  Clock,
  Pencil,
  Search,
  ShieldCheck,
  Sparkles,
  Video,
} from 'lucide-react';
import { normalize, prettyDate, todayISO } from '../lib/constants.js';
import { sortItems, toggleSortState } from '../lib/sorting.js';
import { getTeacherPayoutReport, sessionStudentName } from '../lib/syncEngine.js';
import { Badge, Button, Card, EmptyState, PageHeader, SortControl, SortableTh, StatCard, TimeTag } from './ui.jsx';

const PAYOUT_SORTS = [
  { key: 'payableClasses', label: 'Conducted (Payable)', type: 'number', defaultDir: 'desc', getValue: (r) => r.payableClasses },
  { key: 'demosConducted', label: 'Demos (Unpaid)', type: 'number', defaultDir: 'desc', getValue: (r) => r.demosConducted },
  { key: 'punctualityRate', label: 'Punctuality %', type: 'number', defaultDir: 'desc', getValue: (r) => r.punctualityRate ?? -1 },
  { key: 'notConductedMarked', label: 'Not Conducted', type: 'number', defaultDir: 'desc', getValue: (r) => r.notConductedMarked },
  { key: 'name', label: 'Teacher', type: 'text', getValue: (r) => r.name },
];

export function TeacherPayoutsPage({ data, go, setModal, onExportReport, askPrompt }) {
  const currentMonth = todayISO().slice(0, 7);
  const [periodMode, setPeriodMode] = useState('month');
  const [month, setMonth] = useState(currentMonth);
  const [statusFilter, setStatusFilter] = useState('All');
  const [query, setQuery] = useState('');
  const [expandedId, setExpandedId] = useState(null);
  const [sort, setSort] = useState({ key: 'payableClasses', dir: 'desc' });

  const activeMonth = periodMode === 'month' ? month : '';
  const periodLabel = periodMode === 'month' ? month : 'all-time';

  const report = useMemo(
    () => getTeacherPayoutReport(data, { month: activeMonth }),
    [data, activeMonth]
  );

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortItems(
      report.rows
        .filter((r) => statusFilter === 'All' || r.status === statusFilter)
        .filter(
          (r) =>
            !q ||
            [r.name, r.teacherObj?.id, r.teacherObj?.subjects].some((v) =>
              String(v || '').toLowerCase().includes(q)
            )
        ),
      sort,
      PAYOUT_SORTS
    );
  }, [report.rows, statusFilter, query, sort]);

  const handleHeaderSort = (key, defaultDir = 'asc') =>
    setSort((prev) => toggleSortState(prev, key, defaultDir));

  const openTeacher = (row) => {
    if (!go) return;
    const q = normalize(row?.name);
    const matched = row?.teacherObj || (data?.teachers || []).find((t) => normalize(t.name) === q);
    go('Teachers', matched ? { selected: matched } : {});
  };

  const openStudent = (session) => {
    if (!go || !session) return;
    const name = sessionStudentName(session);
    const q = normalize(name);
    const matched = (data?.students || []).find(
      (s) => (session.student && s.id === session.student) || (q && normalize(s.name) === q)
    );
    go('Students', matched ? { selected: matched } : {});
  };

  const openDemo = (demo) => {
    if (!go || !demo) return;
    go('Demos', { selected: demo });
  };

  const renderBreakdown = (row) => (
    <div className="grid grid-cols-1 gap-4 bg-pale/50 p-4 lg:grid-cols-3">
      {/* 1. Conducted Payable Classes */}
      <div className="rounded-xl border border-line bg-white p-3">
        <div className="mb-2 flex items-center justify-between">
          <b className="text-xs font-bold text-brand">
            Conducted Classes ({row.payableClasses})
          </b>
          <Badge status="Conducted">Payable</Badge>
        </div>
        {row.conductedList.length === 0 ? (
          <p className="text-[11px] text-muted">No conducted classes in this period.</p>
        ) : (
          <div className="max-h-60 divide-y divide-line overflow-y-auto overscroll-contain">
            {row.conductedList.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <b className="truncate font-semibold text-ink">
                      {go ? (
                        <button
                          type="button"
                          onClick={() => openStudent(s)}
                          className="text-left underline-offset-2 hover:text-brand hover:underline"
                        >
                          {sessionStudentName(s)}
                        </button>
                      ) : (
                        sessionStudentName(s)
                      )}
                    </b>
                    {s.type === 'Coverup' && <Badge status="Coverup Class">Coverup</Badge>}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                    <span>{prettyDate(s.date)}</span>
                    <span>·</span>
                    <TimeTag t={s.time} compact />
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setModal({ type: 'record', table: 'sessions', record: s })}
                  aria-label="Edit class"
                >
                  <Pencil size={12} />
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 2. Non-Conducted Classes (Unpaid) */}
      <div className="rounded-xl border border-line bg-white p-3">
        <div className="mb-2 flex items-center justify-between">
          <b className="text-xs font-bold text-ink">
            Not Conducted ({row.notConductedMarked})
          </b>
          <Badge status="Unpaid">Not Payable</Badge>
        </div>
        {row.notConductedList.length === 0 ? (
          <p className="text-[11px] text-muted">No non-conducted marked classes in this period.</p>
        ) : (
          <div className="max-h-60 divide-y divide-line overflow-y-auto overscroll-contain">
            {row.notConductedList.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                <div className="min-w-0">
                  <b className="block truncate font-semibold text-ink">
                    {go ? (
                      <button
                        type="button"
                        onClick={() => openStudent(s)}
                        className="text-left underline-offset-2 hover:text-brand hover:underline"
                      >
                        {sessionStudentName(s)}
                      </button>
                    ) : (
                      sessionStudentName(s)
                    )}
                  </b>
                  <div className="mt-0.5 text-[11px] text-muted">
                    {prettyDate(s.date)} · Student: {s.studentMark || 'Pending'} · Teacher:{' '}
                    {s.teacherMark || 'Pending'}
                    {s.studentMark === 'Present' && s.teacherMark === 'Present' && s.conducted === false
                      ? ' · Marked not conducted'
                      : ''}
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setModal({ type: 'record', table: 'sessions', record: s })}
                  aria-label="Edit class"
                >
                  <Pencil size={12} />
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. Demos Taken (Unpaid) */}
      <div className="rounded-xl border border-line bg-white p-3">
        <div className="mb-2 flex items-center justify-between">
          <b className="text-xs font-bold text-ink">
            Demos Taken ({row.demosConducted})
          </b>
          <Badge status="Demo Class">Unpaid</Badge>
        </div>
        {row.demosList.length === 0 ? (
          <p className="text-[11px] text-muted">No completed demos in this period.</p>
        ) : (
          <div className="max-h-60 divide-y divide-line overflow-y-auto overscroll-contain">
            {row.demosList.map((d) => (
              <div key={d.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <b className="truncate font-semibold text-ink">
                      {go ? (
                        <button
                          type="button"
                          onClick={() => openDemo(d)}
                          className="text-left underline-offset-2 hover:text-brand hover:underline"
                        >
                          {d.name}
                        </button>
                      ) : (
                        d.name
                      )}
                    </b>
                    <Badge status={d.status}>{d.status}</Badge>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                    <span>{prettyDate(d.date)}</span>
                    {d.time && (
                      <>
                        <span>·</span>
                        <TimeTag t={d.time} compact />
                      </>
                    )}
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setModal({ type: 'record', table: 'demos', record: d })}
                  aria-label="Edit demo"
                >
                  <Pencil size={12} />
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="PAYOUTS & PUNCTUALITY"
        title="Teacher Payouts"
        sub="Pay is based strictly on conducted regular & coverup classes. Demos are tracked as unpaid, and teacher attendance tracks punctuality."
        action={
          <>
            <Button
              variant="secondary"
              onClick={() => onExportReport(filteredRows, periodLabel)}
              disabled={filteredRows.length === 0}
            >
              <ArrowDownToLine size={14} /> Export Payout Sheet
            </Button>
            <Button
              variant="soft"
              onClick={() =>
                askPrompt(
                  `Summarize teacher payouts, conducted classes, unpaid demos, and punctuality for ${
                    activeMonth || 'all time'
                  }.`
                )
              }
            >
              <Sparkles size={14} /> Ask Assistant
            </Button>
          </>
        }
      />

      {/* Active Policy Banner */}
      <div className="flex items-start gap-2.5 rounded-xl border border-brand/20 bg-mint/50 px-4 py-3 text-xs text-ink">
        <ShieldCheck size={16} className="mt-0.5 shrink-0 text-brand" />
        <div className="min-w-0 flex-1 leading-relaxed">
          <b className="font-bold text-brand">Payout &amp; Tracking Rule:</b> Teachers are paid only for{' '}
          <b>conducted regular and coverup classes</b> (both student and teacher present, class conducted).
          Teacher attendance alone does not count as payable, <b>demos are tracked as unpaid</b>, and
          teacher attendance is used to measure punctuality and progress.
        </div>
      </div>

      {/* Summary Stat Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Conducted Classes (Payable)"
          value={report.totals.payableClasses}
          delta={`${report.totals.conductedRegular} regular · ${report.totals.conductedCoverup} coverup`}
          icon={CalendarCheck}
          tint="mint"
        />
        <StatCard
          label="Not Conducted (Unpaid)"
          value={report.totals.notConductedMarked}
          delta={`${report.totals.teacherPresentButNotConducted} teacher present, class not conducted`}
          icon={Ban}
          tint="gold"
        />
        <StatCard
          label="Demos Taken (Unpaid)"
          value={report.totals.demosConducted}
          delta={`${report.totals.demosScheduled} upcoming scheduled`}
          icon={Video}
          tint="blue"
        />
        <StatCard
          label="Teacher Punctuality"
          value={report.totals.avgPunctualityRate != null ? `${report.totals.avgPunctualityRate}%` : '—'}
          delta={`${report.totals.teacherPresent} Present · ${report.totals.teacherAbsent} Absent · ${report.totals.teacherExcused} Excused`}
          icon={Clock}
          tint={report.totals.avgPunctualityRate != null && report.totals.avgPunctualityRate < 85 ? 'rose' : 'mint'}
        />
      </div>

      <Card className="overflow-hidden">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-line bg-pale p-0.5">
              <button
                type="button"
                onClick={() => setPeriodMode('month')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  periodMode === 'month' ? 'bg-white text-brand shadow-xs' : 'text-muted hover:text-ink'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setPeriodMode('all')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  periodMode === 'all' ? 'bg-white text-brand shadow-xs' : 'text-muted hover:text-ink'
                }`}
              >
                All Time
              </button>
            </div>

            {periodMode === 'month' && (
              <input
                type="month"
                value={month}
                onChange={(e) => setMonth(e.target.value || currentMonth)}
                className="h-8 rounded-lg border border-line bg-white px-2.5 text-xs font-medium text-ink outline-0"
              />
            )}

            <div className="inline-flex rounded-lg border border-line bg-pale p-0.5">
              {['All', 'Active', 'Inactive'].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                    statusFilter === st ? 'bg-white text-brand shadow-2xs' : 'text-muted hover:text-ink'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex h-8 items-center gap-2 rounded-lg border border-line bg-pale px-2.5">
              <Search size={13} className="text-muted" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search teacher…"
                className="w-36 border-0 bg-transparent text-xs text-ink outline-0 placeholder:text-muted sm:w-44"
              />
            </div>
            <SortControl options={PAYOUT_SORTS} sort={sort} onChange={setSort} />
          </div>
        </div>

        {filteredRows.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="No matching teachers"
            sub="Adjust your search or status filter to view teacher payouts and punctuality."
          />
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="divide-y divide-line md:hidden">
              {filteredRows.map((row) => {
                const isOpen = expandedId === row.id;
                return (
                  <div key={row.id} className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        {go ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openTeacher(row);
                            }}
                            className="text-left text-sm font-bold text-ink underline-offset-2 hover:text-brand hover:underline"
                          >
                            {row.name}
                          </button>
                        ) : (
                          <b className="text-sm font-bold text-ink">{row.name}</b>
                        )}
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <Badge status={row.status}>{row.status}</Badge>
                          {row.punctualityRate != null && (
                            <Badge status={row.punctualityRate >= 85 ? 'Present' : 'Pending'}>
                              {row.punctualityRate}% punctual
                            </Badge>
                          )}
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setExpandedId(isOpen ? null : row.id)}
                      >
                        {isOpen ? 'Hide' : 'Details'}
                      </Button>
                    </div>

                    <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-lg border border-line bg-mint/40 py-2">
                        <b className="block font-display text-sm text-brand">{row.payableClasses}</b>
                        <span className="text-[10px] text-muted">Payable</span>
                      </div>
                      <div className="rounded-lg border border-line bg-pale py-2">
                        <b className="block font-display text-sm text-ink">{row.demosConducted}</b>
                        <span className="text-[10px] text-muted">Demos (Unpaid)</span>
                      </div>
                      <div className="rounded-lg border border-line bg-pale py-2">
                        <b className="block font-display text-sm text-gold">{row.notConductedMarked}</b>
                        <span className="text-[10px] text-muted">Not Conducted</span>
                      </div>
                    </div>

                    {isOpen && <div className="mt-3">{renderBreakdown(row)}</div>}
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-brand/15 bg-mint/55 text-[11px] font-bold uppercase tracking-wider text-brand/90">
                    <SortableTh label="Teacher" sortKey="name" sort={sort} onSort={handleHeaderSort} className="px-4 py-3" />
                    <th className="px-4 py-3">Status</th>
                    <SortableTh label="Conducted (Payable)" sortKey="payableClasses" defaultDir="desc" sort={sort} onSort={handleHeaderSort} className="px-4 py-3" />
                    <SortableTh label="Not Conducted" sortKey="notConductedMarked" defaultDir="desc" sort={sort} onSort={handleHeaderSort} className="px-4 py-3" />
                    <SortableTh label="Demos (Unpaid)" sortKey="demosConducted" defaultDir="desc" sort={sort} onSort={handleHeaderSort} className="px-4 py-3" />
                    <SortableTh label="Punctuality (Attendance)" sortKey="punctualityRate" defaultDir="desc" sort={sort} onSort={handleHeaderSort} className="px-4 py-3" />
                    <th className="px-4 py-3 text-right">Breakdown</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {filteredRows.map((row) => {
                    const isOpen = expandedId === row.id;
                    return (
                      <React.Fragment key={row.id}>
                        <tr className="hover:bg-pale/50">
                          <td className="px-4 py-3">
                            {go ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openTeacher(row);
                                }}
                                className="text-left font-semibold text-ink underline-offset-2 hover:text-brand hover:underline"
                              >
                                {row.name}
                              </button>
                            ) : (
                              <b className="font-semibold text-ink">{row.name}</b>
                            )}
                            {row.teacherObj?.id && (
                              <div className="text-[10px] text-muted">{row.teacherObj.id}</div>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <Badge status={row.status}>{row.status}</Badge>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <b className="font-display text-base font-bold text-brand">
                                {row.payableClasses}
                              </b>
                              <span className="text-[11px] text-muted">
                                ({row.conductedRegular} reg · {row.conductedCoverup} cov)
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <b className="font-semibold text-ink">{row.notConductedMarked}</b>
                            {row.teacherPresentButNotConducted > 0 && (
                              <div className="text-[10px] text-gold">
                                {row.teacherPresentButNotConducted} teacher present only
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <b className="font-semibold text-ink">{row.demosConducted}</b>
                              {row.demosScheduled > 0 && (
                                <span className="text-[11px] text-muted">
                                  ({row.demosScheduled} scheduled)
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge
                                status={
                                  row.punctualityRate == null
                                    ? 'Neutral'
                                    : row.punctualityRate >= 85
                                      ? 'Present'
                                      : 'Pending'
                                }
                              >
                                {row.punctualityRate != null ? `${row.punctualityRate}%` : 'No marks'}
                              </Badge>
                              <span className="text-[11px] text-muted">
                                {row.teacherPresent}P · {row.teacherAbsent}A · {row.teacherExcused}E
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => setExpandedId(isOpen ? null : row.id)}
                            >
                              {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                              {isOpen ? 'Hide' : 'Details'}
                            </Button>
                          </td>
                        </tr>
                        {isOpen && (
                          <tr>
                            <td colSpan={7} className="border-t border-line p-0">
                              {renderBreakdown(row)}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
