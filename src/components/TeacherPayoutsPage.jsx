import React, { useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  Ban,
  BookOpen,
  CalendarCheck,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Wallet,
  Pencil,
  Printer,
  Search,
  ShieldCheck,
  Sparkles,
  Video,
  X,
} from 'lucide-react';
import { normalize, todayISO } from '../lib/constants.js';
import { sortItems, toggleSortState } from '../lib/sorting.js';
import { getTeacherPayoutReport, sessionStudentName } from '../lib/syncEngine.js';
import { printPayoutSlip } from '../lib/printDocs.js';
import { Badge, Button, Card, EmptyState, PageHeader, SortControl, SortableTh, StatCard } from './ui.jsx';
import { KindTag } from './KindTag.jsx';
import { EntityHover } from './EntityHover.jsx';
import { classSalarySessions, enrichSalaryRow, rowSalaryAmount, rowSalarySessions, teacherSalaryRate } from './salaryRates.jsx';

// Salary rule (user-confirmed): pay per 30-minute session at each
// teacher's own rate (default Rs 300/session; Fatima Ubaid and Humaira
// Iqbal Rs 400/session — see salaryRates.jsx). A 60-minute class is
// 2 sessions. Demos, absent, excused and not-conducted classes unpaid.
const money = (n) => `Rs ${Number(n || 0).toLocaleString('en-PK')}`;
const salaryOf = (row) => rowSalaryAmount(row);
const sessionsOf = (row) => rowSalarySessions(row);
const rateOf = (row) => teacherSalaryRate(row);
const dayName = (iso) => {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { weekday: 'short' });
};
const sessionDuration = (s) => {
  const d = Number(s?.duration);
  return Number.isFinite(d) && d > 0 ? d : 30;
};
// Why a marked class is NOT payable — shown verbatim in the detail so the
// calendar and the salary sheet can never disagree silently.
const unpaidReason = (s) => {
  if (s?.teacherMark === 'Absent') return 'Teacher Absent — class not conducted';
  if (s?.teacherMark === 'Excused') return 'Teacher Excused — class not conducted';
  if (s?.studentMark === 'Absent') return 'Student Absent — class not conducted';
  if (s?.studentMark === 'Excused') return 'Student Excused — class not conducted';
  if (s?.studentMark === 'Present' && s?.teacherMark === 'Present' && s?.conducted === false)
    return 'Both Present but marked Not Conducted';
  return 'Not conducted';
};
// Per-student subtotals for the salary detail/slip: every student the
// teacher taught in the period, with classes, sessions and amount.
const studentTotalsOf = (row) => {
  const map = new Map();
  for (const s of row?.conductedList || []) {
    const name = sessionStudentName(s);
    const cur = map.get(name) || { name, classes: 0, sessions: 0 };
    cur.classes += 1;
    cur.sessions += classSalarySessions(s);
    map.set(name, cur);
  }
  return [...map.values()]
    .map((x) => ({ ...x, amount: x.sessions * rateOf(row) }))
    .sort((a, b) => b.sessions - a.sessions || a.name.localeCompare(b.name));
};
// Salary detail is date-wise, oldest first, so a teacher can check it
// day by day against their own record.
const chronological = (list) =>
  [...(list || [])].sort(
    (a, b) => (a.date || '').localeCompare(b.date || '') || (a.time || '').localeCompare(b.time || '')
  );
// Compact one-line forms (screen detail, copy slip): "21 Dec Mon ·
// Malika Arif · 9:00 PM · 60m · 2 sess · Rs 600" — all info, one line.
const shortDate = (iso) => {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime())
    ? iso || ''
    : `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${dayName(iso)}`;
};
const fmtTime = (time) => {
  const m = String(time || '').match(/^(\d{1,2}):(\d{2})/);
  if (!m) return time || '';
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h >= 12 ? 'PM' : 'AM'}`;
};
const unpaidShort = (s) => {
  if (s?.teacherMark === 'Absent') return 'Teacher Absent';
  if (s?.teacherMark === 'Excused') return 'Teacher Excused';
  if (s?.studentMark === 'Absent') return 'Student Absent';
  if (s?.studentMark === 'Excused') return 'Student Excused';
  if (s?.studentMark === 'Present' && s?.teacherMark === 'Present' && s?.conducted === false)
    return 'Both Present, Not Conducted';
  return 'Not Conducted';
};
const groupByReason = (list) => {
  const map = new Map();
  for (const s of list || []) {
    const key = unpaidShort(s);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(s);
  }
  return [...map.entries()];
};

const PAYOUT_SORTS = [
  { key: 'salary', label: 'Salary Amount', type: 'number', defaultDir: 'desc', getValue: (r) => salaryOf(r) },
  { key: 'payableClasses', label: 'Conducted (Payable)', type: 'number', defaultDir: 'desc', getValue: (r) => r.payableClasses },
  { key: 'demosConducted', label: 'Demos (Unpaid)', type: 'number', defaultDir: 'desc', getValue: (r) => r.demosConducted },
  { key: 'punctualityRate', label: 'Punctuality %', type: 'number', defaultDir: 'desc', getValue: (r) => r.punctualityRate ?? -1 },
  { key: 'notConductedMarked', label: 'Not Conducted', type: 'number', defaultDir: 'desc', getValue: (r) => r.notConductedMarked },
  { key: 'name', label: 'Teacher', type: 'text', getValue: (r) => r.name },
];

export function TeacherPayoutsPage({ data, go, setModal, onExportReport, onOpenQuickView, askPrompt }) {
  const currentMonth = todayISO().slice(0, 7);
  const latestDataMonth = useMemo(() => {
    const months = (data?.sessions || [])
      .map((s) => (s.date || '').slice(0, 7))
      .filter((m) => /^\d{4}-\d{2}$/.test(m) && m <= currentMonth)
      .sort();
    return months.length ? months[months.length - 1] : currentMonth;
  }, [data, currentMonth]);
  const [periodMode, setPeriodMode] = useState('month');
  const [month, setMonth] = useState(null);
  const activeMonthValue = month || latestDataMonth;
  const [showZero, setShowZero] = useState(false);
  const [statusFilter, setStatusFilter] = useState('All');
  const [query, setQuery] = useState('');
  const [expandedId, setExpandedId] = useState(null);
  const [sort, setSort] = useState({ key: 'payableClasses', dir: 'desc' });

  const activeMonth = periodMode === 'month' ? activeMonthValue : '';
  const periodLabel = periodMode === 'month' ? activeMonthValue : 'all-time';
  const periodTitle =
    periodMode === 'month'
      ? new Date(`${activeMonthValue}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
      : 'All Time';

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

  const engagedRows = filteredRows.filter((r) => r.payableClasses > 0);
  const zeroRows = filteredRows.filter((r) => r.payableClasses === 0);
  const visibleRows = showZero ? filteredRows : engagedRows;
  const totalSessions = report.rows.reduce((sum, r) => sum + sessionsOf(r), 0);
  const totalSalary = report.rows.reduce((sum, r) => sum + salaryOf(r), 0);
  const engagedCount = report.rows.filter((r) => r.payableClasses > 0).length;

  const copySalarySummary = async () => {
    const lines = [
      `SYB Hedayat — Teachers Salaries (${periodTitle})`,
      `Rate: per 30-minute session at each teacher's own rate (default ${money(300)}/session; Fatima Ubaid & Humaira Iqbal ${money(400)}/session) · 60-min class = 2 sessions · Demos / Absent / Excused / Not Conducted: unpaid`,
      '',
      ...engagedRows.map(
        (r) =>
          `${r.name}: ${r.payableClasses} classes (${sessionsOf(r)} sessions) x ${money(rateOf(r))}/session = ${money(salaryOf(r))}` +
          (studentTotalsOf(r).length
            ? ` (${studentTotalsOf(r).map((x) => `${x.name} ${x.classes} classes/${x.sessions} sessions`).join(', ')})`
            : '')
      ),
      '',
      `Total: ${report.totals.payableClasses} conducted/payable classes (${totalSessions} sessions) · ${money(totalSalary)} · ${engagedCount} engaged teachers`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
    } catch {
      /* clipboard unavailable; print/export remain */
    }
  };

  // Complete per-teacher salary slip as plain text, ready to send to the
  // teacher (e.g. WhatsApp): every conducted class date-wise with the
  // student, per-student subtotals, then sessions x rate = total salary,
  // and the unpaid classes with reasons.
  const copyTeacherSlip = async (row) => {
    const conducted = chronological(row.conductedList);
    const notConducted = chronological(row.notConductedList);
    const demos = chronological(row.demosList);
    const lines = [
      `SYB Hedayat — Salary Slip · ${row.name} · ${periodTitle}`,
      `Rate ${money(rateOf(row))}/30-min session (60m = 2 sessions) · ${conducted.length} classes · ${sessionsOf(row)} sessions · Total ${money(salaryOf(row))}`,
      `Students: ${studentTotalsOf(row).map((x) => `${x.name} ${x.classes} cls/${x.sessions} sess ${money(x.amount)}`).join(' · ')}`,
      '',
      `Conducted (payable) ${conducted.length}/${conducted.length}:`,
      ...conducted.map(
        (s) =>
          `${shortDate(s.date)} · ${sessionStudentName(s)} · ${fmtTime(s.time)} · ${s.type === 'Coverup' ? 'Cov' : 'Reg'} ${sessionDuration(s)}m · ${classSalarySessions(s)} sess · ${money(classSalarySessions(s) * rateOf(row))}`
      ),
      '',
      `Total: ${sessionsOf(row)} sessions x ${money(rateOf(row))} = ${money(salaryOf(row))}`,
    ];
    if (notConducted.length) {
      lines.push('', `Not conducted (unpaid) ${notConducted.length}:`);
      for (const [reason, list] of groupByReason(notConducted))
        lines.push(
          `${reason} (${list.length}): ${list.map((s) => `${shortDate(s.date)} ${sessionStudentName(s)} ${fmtTime(s.time)}`).join(' · ')}`
        );
    }
    if (demos.length)
      lines.push(
        '',
        `Demos (unpaid) ${demos.length}: ${demos.map((d) => `${shortDate(d.date)} ${d.name} ${fmtTime(d.time)} ${d.status}`).join(' · ')}`
      );
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
    } catch {
      /* clipboard unavailable; print/export remain */
    }
  };

  const printTeacherSlip = (row) =>
    printPayoutSlip(enrichSalaryRow(row), { periodLabel: periodTitle });

  const hasPayoutFilters = Boolean(periodMode !== 'month' || activeMonthValue !== latestDataMonth || statusFilter !== 'All' || query.trim());
  const clearPayoutFilters = () => {
    setPeriodMode('month');
    setMonth(null);
    setShowZero(false);
    setStatusFilter('All');
    setQuery('');
  };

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

  const renderBreakdown = (row) => {
    const conducted = chronological(row.conductedList);
    const notConducted = chronological(row.notConductedList);
    const demos = chronological(row.demosList);
    const editBtn = (table, record, label) => (
      <button
        type="button"
        onClick={() => setModal({ type: 'record', table, record })}
        aria-label={label}
        className="shrink-0 rounded p-1 text-muted hover:text-brand"
      >
        <Pencil size={11} />
      </button>
    );
    const studentBtn = (s) =>
      go ? (
        <button
          type="button"
          onClick={() => openStudent(s)}
          className="font-semibold text-ink underline-offset-2 hover:text-brand hover:underline"
        >
          {sessionStudentName(s)}
        </button>
      ) : (
        <b className="font-semibold text-ink">{sessionStudentName(s)}</b>
      );
    return (
      <div className="bg-pale/50 p-2">
        {/* One-line header: total formula + slip actions */}
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 rounded-lg border border-brand/20 bg-white px-2 py-1">
          <b className="min-w-0 text-[11px] font-bold leading-tight text-brand">
            {row.name} · {periodTitle} · {row.payableClasses} classes · {sessionsOf(row)} sessions x {money(rateOf(row))} = {money(salaryOf(row))}
          </b>
          <span className="flex shrink-0 items-center gap-1.5">
            <Button size="sm" variant="secondary" onClick={() => copyTeacherSlip(row)}>
              <Copy size={12} /> Copy Slip
            </Button>
            <Button size="sm" variant="secondary" onClick={() => printTeacherSlip(row)}>
              <Printer size={12} /> Print Slip
            </Button>
          </span>
        </div>
        {/* Student subtotals as compact inline chips */}
        {studentTotalsOf(row).length > 0 && (
          <div className="mb-1.5 flex flex-wrap gap-1 text-[11px] leading-tight">
            {studentTotalsOf(row).map((x) => (
              <span key={x.name} className="rounded-full bg-mint/60 px-2 py-0.5 text-ink">
                <b className="font-semibold">{x.name}</b> {x.classes} cls · {x.sessions} sess · {money(x.amount)}
              </span>
            ))}
          </div>
        )}
        <div className="grid grid-cols-1 gap-1.5 lg:grid-cols-5">
          {/* Conducted — dense one line per class */}
          <div className="rounded-lg border border-line bg-white px-2 py-1.5 lg:col-span-3">
            <div className="flex items-center justify-between gap-2">
              <b className="text-[11px] font-bold text-brand">
                Conducted · Showing {conducted.length} of {row.payableClasses}
              </b>
              <Badge status="Conducted">Payable</Badge>
            </div>
            {conducted.length === 0 ? (
              <p className="py-1 text-[11px] text-muted">No conducted classes in this period.</p>
            ) : (
              <div className="max-h-[26rem] divide-y divide-line/70 overflow-y-auto overscroll-contain">
                {conducted.map((s) => (
                  <div key={s.id} className="flex items-center gap-1 py-[3px] text-[11px] leading-tight">
                    <span className="min-w-0 flex-1 break-words">
                      <span className="whitespace-nowrap font-medium text-muted">{shortDate(s.date)}</span>
                      {' · '}
                      {studentBtn(s)}
                      <span className="text-muted">
                        {' · '}{fmtTime(s.time)} · {s.type === 'Coverup' ? 'Cov' : 'Reg'} · {sessionDuration(s)}m · {classSalarySessions(s)} sess
                      </span>
                    </span>
                    <b className="shrink-0 font-semibold text-brand">{money(classSalarySessions(s) * rateOf(row))}</b>
                    {editBtn('sessions', s, 'Edit class')}
                  </div>
                ))}
              </div>
            )}
            <div className="border-t border-line pt-1 text-[11px] font-bold leading-tight text-brand">
              Total: {row.payableClasses} classes · {sessionsOf(row)} sessions x {money(rateOf(row))} = {money(salaryOf(row))}
            </div>
          </div>
          {/* Unpaid — stacked compact lists, grouped reasons */}
          <div className="flex flex-col gap-1.5 lg:col-span-2">
            <div className="rounded-lg border border-line bg-white px-2 py-1.5">
              <div className="flex items-center justify-between gap-2">
                <b className="text-[11px] font-bold text-ink">
                  Not Conducted · Showing {notConducted.length} of {row.notConductedMarked}
                </b>
                <Badge status="Unpaid">Unpaid</Badge>
              </div>
              {notConducted.length === 0 ? (
                <p className="py-1 text-[11px] text-muted">None in this period.</p>
              ) : (
                <div className="max-h-52 overflow-y-auto overscroll-contain">
                  {groupByReason(notConducted).map(([reason, list]) => (
                    <div key={reason} className="py-[3px] text-[11px] leading-snug">
                      <b className="font-semibold text-gold">{reason} ({list.length}):</b>{' '}
                      {list.map((s, i) => (
                        <span key={s.id}>
                          {i > 0 && ' · '}
                          <span className="whitespace-nowrap text-muted">{shortDate(s.date)}</span> {studentBtn(s)}{' '}
                          <span className="text-muted">{fmtTime(s.time)} {s.type === 'Coverup' ? 'Cov' : 'Reg'} {sessionDuration(s)}m</span>
                          {editBtn('sessions', s, 'Edit class')}
                        </span>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="rounded-lg border border-line bg-white px-2 py-1.5">
              <div className="flex items-center justify-between gap-2">
                <b className="text-[11px] font-bold text-ink">
                  Demos · Showing {demos.length} of {row.demosConducted}
                </b>
                <KindTag item={{ kind: 'demo' }} label="Unpaid" />
              </div>
              {demos.length === 0 ? (
                <p className="py-1 text-[11px] text-muted">No completed demos in this period.</p>
              ) : (
                <div className="max-h-52 overflow-y-auto overscroll-contain py-[3px] text-[11px] leading-snug">
                  {demos.map((d, i) => (
                    <span key={d.id}>
                      {i > 0 && ' · '}
                      <span className="whitespace-nowrap text-muted">{shortDate(d.date)}</span>{' '}
                      {go ? (
                        <button
                          type="button"
                          onClick={() => openDemo(d)}
                          className="font-semibold text-ink underline-offset-2 hover:text-brand hover:underline"
                        >
                          {d.name}
                        </button>
                      ) : (
                        <b className="font-semibold text-ink">{d.name}</b>
                      )}{' '}
                      <span className="text-muted">{fmtTime(d.time)} {d.status}</span>
                      {editBtn('demos', d, 'Edit demo')}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="SYB HEDAYAT · STAFF & SETTINGS"
        title="Teachers Salaries"
        sub={`Salary is paid per 30-minute session at each teacher's own rate (default ${money(300)}/session; Fatima Ubaid and Humaira Iqbal ${money(400)}/session). Every payable and non-payable class is listed date-wise per teacher, with the reason, so the salary sheet always matches attendance.`}
        primaryAction={
          <>
            <Button variant="soft" onClick={() => askPrompt(`Summarize teacher salaries per 30-minute session at each teacher's own rate (default Rs 300/session, Fatima Ubaid and Humaira Iqbal Rs 400/session; 60-minute class = 2 sessions), conducted classes, unpaid demos, and punctuality for ${activeMonth || 'all time'}.`)}><Sparkles size={14} /> Ask Assistant</Button>
            <Button variant="primary" onClick={() => onExportReport(filteredRows, periodLabel)} disabled={filteredRows.length === 0}><ArrowDownToLine size={14} /> Export Salary Sheet</Button>
          </>
        }
        action={
          <>
            <Button variant="secondary" onClick={copySalarySummary} disabled={engagedRows.length === 0}>
              <Copy size={14} /> Copy Summary
            </Button>
            <Button
              variant="secondary"
              disabled={filteredRows.length === 0}
              onClick={() => {
                const target =
                  filteredRows.find((r) => r.id === expandedId) || filteredRows[0];
                if (target) printTeacherSlip(target);
              }}
              title="Print salary slip (expanded teacher, or first in the list; open a teacher's Details to print theirs)"
            >
              <Printer size={14} /> Print Slip
            </Button>
          </>
        }
      />

      {/* Active Policy Banner */}
      <div className="flex items-start gap-2.5 rounded-xl border border-brand/20 bg-mint/50 px-4 py-3 text-xs text-ink">
        <ShieldCheck size={16} className="mt-0.5 shrink-0 text-brand" />
        <div className="min-w-0 flex-1 leading-relaxed">
          <b className="font-bold text-brand">Salary Rule — per 30-minute session at each teacher's own rate</b> (default {money(300)}/session; Fatima Ubaid and Humaira Iqbal {money(400)}/session; a 60-minute class counts as 2 sessions): Teachers are paid only for{' '}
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
          label="Total Salary Payable"
          value={money(totalSalary)}
          delta={`${report.totals.payableClasses} classes · ${totalSessions} sessions at each teacher's rate`}
          icon={Wallet}
          tint="mint"
        />
        <StatCard
          label="Engaged Teachers"
          value={engagedCount}
          delta={`${report.rows.length} teachers on roster · ${report.totals.demosConducted} demos unpaid`}
          icon={Video}
          tint="blue"
        />
      </div>

      <Card className="overflow-hidden">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 align-middle">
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
                value={activeMonthValue}
                onChange={(e) => setMonth(e.target.value || latestDataMonth)}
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
            {zeroRows.length > 0 && (
              <Button size="sm" variant="secondary" onClick={() => setShowZero((v) => !v)}>
                {showZero ? 'Hide' : 'Show'} zero-payable teachers ({zeroRows.length})
              </Button>
            )}
            <div className="order-last ml-auto flex h-8 items-center gap-2 rounded-lg border border-line bg-pale px-2.5 max-sm:ml-0 max-sm:w-full">
              <Search size={13} className="text-muted" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search teacher…"
                className="w-36 border-0 bg-transparent text-xs text-ink outline-0 placeholder:text-muted sm:w-44"
              />
            </div>
            <SortControl options={PAYOUT_SORTS} sort={sort} onChange={setSort} />
            {hasPayoutFilters && (
              <Button size="sm" variant="secondary" onClick={clearPayoutFilters}>
                <X size={13} /> Clear filters
              </Button>
            )}
          </div>
        </div>

        {visibleRows.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="No payable classes in this period"
            sub="Adjust the month or search, or show zero-payable teachers to see the full roster."
          />
        ) : (
          <>
            {/* Keep payout details in cards until all report columns fit comfortably. */}
            <div className="divide-y divide-line xl:hidden">
              {visibleRows.map((row) => {
                const isOpen = expandedId === row.id;
                return (
                  <div key={row.id} className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        {go ? (
                          <span className="block break-words text-sm font-bold text-ink" onClick={(e) => e.stopPropagation()}>
                            <EntityHover kind="teacher" name={row.name} teacherId={row.teacherObj?.id || row.id} data={data} onOpen={onOpenQuickView || (() => openTeacher(row))}>
                              {row.name}
                            </EntityHover>
                          </span>
                        ) : (
                          <b className="block break-words text-sm font-bold text-ink">{row.name}</b>
                        )}
                        {row.teacherObj?.subjects ? (
                          <div className="mt-0.5 break-words text-[11px] text-muted">{row.teacherObj.subjects}</div>
                        ) : null}
                        <div className="mt-1 text-xs font-bold text-brand">
                          {row.payableClasses} classes ({sessionsOf(row)} sessions) x {money(rateOf(row))}/session = {money(salaryOf(row))}
                        </div>
                        {studentTotalsOf(row).length > 0 && (
                          <div className="mt-0.5 break-words text-[11px] text-muted">
                            {studentTotalsOf(row).map((x) => `${x.name} (${x.classes} classes/${x.sessions} sessions)`).join(' · ')}
                          </div>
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

            {/* Wide desktop table — explicit column widths keep every report field visible. */}
            <div className="hidden overflow-hidden xl:block">
              <table className="w-full table-fixed border-collapse text-left text-xs">
                <colgroup>
                  <col className="w-[20%]" />
                  <col className="w-[9%]" />
                  <col className="w-[15%]" />
                  <col className="w-[13%]" />
                  <col className="w-[12%]" />
                  <col className="w-[14%]" />
                  <col className="w-[17%]" />
                </colgroup>
                <thead>
                  <tr className="border-b border-brand/15 bg-mint/55 text-[11px] font-bold uppercase tracking-wider text-brand/90">
                    <SortableTh label="Teacher" sortKey="name" sort={sort} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                    <th className="px-4 py-3 align-middle">Status</th>
                    <SortableTh label="Conducted (Payable)" sortKey="payableClasses" defaultDir="desc" sort={sort} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                    <SortableTh label="Not Conducted" sortKey="notConductedMarked" defaultDir="desc" sort={sort} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                    <SortableTh label="Demos (Unpaid)" sortKey="demosConducted" defaultDir="desc" sort={sort} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                    <SortableTh label="Punctuality (Attendance)" sortKey="punctualityRate" defaultDir="desc" sort={sort} onSort={handleHeaderSort} className="px-4 py-3 align-middle" />
                    <th className="px-4 py-3 text-right align-middle">Breakdown</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {visibleRows.map((row) => {
                    const isOpen = expandedId === row.id;
                    return (
                      <React.Fragment key={row.id}>
                        <tr className="hover:bg-pale/50">
                          <td className="max-w-0 px-4 py-3 align-middle">
                            {go ? (
                              <span className="block min-w-0 break-words font-semibold text-ink" onClick={(e) => e.stopPropagation()}>
                                <EntityHover kind="teacher" name={row.name} teacherId={row.teacherObj?.id || row.id} data={data} onOpen={onOpenQuickView || (() => openTeacher(row))}>
                                  {row.name}
                                </EntityHover>
                              </span>
                            ) : (
                              <b className="block break-words font-semibold text-ink">{row.name}</b>
                            )}
                            {row.teacherObj?.subjects ? (
                              <div className="mt-0.5 break-words text-[10px] text-muted">{row.teacherObj.subjects}</div>
                            ) : null}
                            {row.teacherObj?.id && (
                              <div className="break-all text-[10px] text-muted">{row.teacherObj.id}</div>
                            )}
                          </td>
                          <td className="px-4 py-3 align-middle">
                            <Badge status={row.status}>{row.status}</Badge>
                          </td>
                          <td className="px-4 py-3 align-middle">
                            <div className="flex flex-wrap items-center gap-x-2">
                              <b className="font-display text-base font-bold text-brand">
                                {row.payableClasses}
                              </b>
                              <span className="break-words text-[11px] text-muted">
                                ({row.conductedRegular} reg · {row.conductedCoverup} cov)
                              </span>
                            </div>
                            <div className="text-[11px] font-bold text-brand">{sessionsOf(row)} sessions x {money(rateOf(row))} = {money(salaryOf(row))}</div>
                            {studentTotalsOf(row).length > 0 && (
                              <div className="break-words text-[10px] text-muted">
                                {studentTotalsOf(row).map((x) => `${x.name} (${x.classes} classes/${x.sessions} sessions)`).join(' · ')}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 align-middle">
                            <b className="font-semibold text-ink">{row.notConductedMarked}</b>
                            {row.teacherPresentButNotConducted > 0 && (
                              <div className="break-words text-[10px] text-gold">
                                {row.teacherPresentButNotConducted} teacher present only
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 align-middle">
                            <div className="flex flex-wrap items-center gap-x-2">
                              <b className="font-semibold text-ink">{row.demosConducted}</b>
                              {row.demosScheduled > 0 && (
                                <span className="break-words text-[11px] text-muted">
                                  ({row.demosScheduled} scheduled)
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 align-middle">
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
                          <td className="px-4 py-3 text-right align-middle">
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
