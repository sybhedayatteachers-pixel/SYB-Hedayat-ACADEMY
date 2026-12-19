import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Download,
  History,
  Pencil,
  RotateCcw,
  Search,
  Sparkles,
  UserRound,
  XCircle,
} from 'lucide-react';
import { fmtTime, normalize, prettyDate, todayISO } from '../lib/constants.js';
import { findAvailableTeachers, getRescheduleBoard } from '../lib/syncEngine.js';
import { usePermissions } from '../lib/permissions.js';
import { EntityHover } from './EntityHover.jsx';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  FormSection,
  ModalShell,
  PageHeader,
  StatCard,
} from './ui.jsx';

const TABS = [
  { id: 'needs', label: 'Needs Coverup', icon: ClipboardList },
  { id: 'scheduled', label: 'Scheduled', icon: CalendarClock },
  { id: 'history', label: 'Track Record', icon: History },
];

const HISTORY_STATUSES = ['All', 'Scheduled', 'Completed', 'Awaiting Attendance', 'Coverup Missed', 'Cancelled'];

function studentKey(record) {
  return record?.student?.id || normalize(record?.student?.name);
}

export function ReschedulePage({
  data,
  go,
  askPrompt,
  onOpenQuickView,
  onScheduleCoverup,
  onUpdateCoverup,
  onCancelCoverup,
  onExportTrackRecord,
}) {
  const { can, canEdit } = usePermissions();
  const canManage = Boolean(canEdit && can('attendance'));

  const [tab, setTab] = useState('needs');
  const [query, setQuery] = useState('');
  const [teacherFilter, setTeacherFilter] = useState('All');
  const [historyStatus, setHistoryStatus] = useState('All');
  const [modal, setModal] = useState(null); // { mode: 'schedule' | 'edit', record }
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [form, setForm] = useState({ missedId: '', teacher: '', date: '', time: '', notes: '' });
  const [formError, setFormError] = useState('');

  const board = useMemo(() => getRescheduleBoard(data), [data]);

  const teacherOptions = useMemo(() => {
    const names = new Set();
    for (const t of data?.teachers || []) {
      if (t?.name && (!t.status || t.status === 'Active')) names.add(t.name);
    }
    for (const r of board.records) {
      if (r.student?.teacher) names.add(r.student.teacher);
      if (r.missedSession?.teacher) names.add(r.missedSession.teacher);
      if (r.coverup?.teacher) names.add(r.coverup.teacher);
    }
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [data?.teachers, board.records]);

  const studentSummary = useMemo(() => {
    const map = new Map();
    for (const r of board.needs) {
      const key = studentKey(r);
      const prev = map.get(key);
      map.set(key, { name: r.student?.name || 'Student', count: (prev?.count || 0) + 1 });
    }
    return [...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [board.needs]);

  const q = normalize(query);
  const matchesQuery = (values) =>
    !q || values.filter(Boolean).some((value) => normalize(value).includes(q));
  const matchesTeacher = (values) =>
    teacherFilter === 'All' || values.filter(Boolean).some((value) => normalize(value) === normalize(teacherFilter));

  const needs = board.needs.filter(
    (r) =>
      matchesTeacher([r.student.teacher, r.missedSession?.teacher]) &&
      matchesQuery([r.student.name, r.missedSession?.date, r.missedSession?.teacher, r.reason])
  );
  const scheduled = board.scheduled.filter(
    (r) =>
      matchesTeacher([r.coverup?.teacher, r.student.teacher]) &&
      matchesQuery([r.student.name, r.coverup?.date, r.coverup?.teacher, r.missedSession?.date])
  );
  const history = board.history.filter(
    (h) =>
      (historyStatus === 'All' || h.status === historyStatus) &&
      matchesTeacher([h.session?.teacher, h.student.teacher]) &&
      matchesQuery([
        h.student.name,
        h.session?.date,
        h.session?.teacher,
        h.makeupForDate,
        h.session?.notes,
        h.status,
      ])
  );

  const hasBoardFilters = Boolean(query.trim() || teacherFilter !== 'All' || (tab === 'history' && historyStatus !== 'All'));
  const clearBoardFilters = () => {
    setQuery('');
    setTeacherFilter('All');
    setHistoryStatus('All');
  };

  const studentNeeds = useMemo(() => {
    if (!modal?.record) return [];
    const key = studentKey(modal.record);
    return board.needs.filter((r) => studentKey(r) === key);
  }, [board.needs, modal]);

  const selectedMissed = useMemo(
    () =>
      studentNeeds.find((r) => r.missedSession?.id === form.missedId) ||
      modal?.record ||
      null,
    [studentNeeds, form.missedId, modal]
  );

  const availableTeachers = useMemo(() => {
    if (!form.date || !form.time || !selectedMissed) return [];
    return findAvailableTeachers(data, {
      date: form.date,
      time: form.time,
      duration: 30,
      bookingKind: 'coverup',
      excludeStudentId: selectedMissed.student?.id || '',
      excludeStudentName: selectedMissed.student?.name || '',
    }).slice(0, 6);
  }, [data, form.date, form.time, selectedMissed]);

  const openSchedule = (record) => {
    if (!canManage) return;
    setModal({ mode: 'schedule', record });
    setForm({
      missedId: record.missedSession?.id || '',
      teacher: record.student?.teacher || record.missedSession?.teacher || '',
      date: todayISO(),
      time: record.missedSession?.time || '',
      notes: '',
    });
    setFormError('');
  };

  const openEdit = (record) => {
    if (!canManage || !record.coverup) return;
    setModal({ mode: 'edit', record });
    setForm({
      missedId: record.missedSession?.id || '',
      teacher: record.coverup.teacher || '',
      date: record.coverup.date || '',
      time: record.coverup.time || '',
      notes: record.coverup.notes || '',
    });
    setFormError('');
  };

  const submitForm = (e) => {
    e.preventDefault();
    if (!canManage) return;
    if (modal?.mode === 'edit') {
      const res = onUpdateCoverup?.({
        coverupId: modal.record.coverup?.id,
        teacher: form.teacher,
        date: form.date,
        time: form.time,
        notes: form.notes,
      });
      if (res?.ok) {
        setModal(null);
        setTab('scheduled');
      } else {
        setFormError(res?.error || 'Could not update this coverup class.');
      }
      return;
    }
    if (!selectedMissed) {
      setFormError('Pick the missed class you want to cover.');
      return;
    }
    const res = onScheduleCoverup?.({
      studentId: selectedMissed.student?.id || '',
      studentName: selectedMissed.student?.name || '',
      teacher: form.teacher,
      date: form.date,
      time: form.time,
      makeupForDate: selectedMissed.missedSession?.date || '',
      makeupForSessionId: selectedMissed.missedSession?.id || '',
      notes: form.notes,
    });
    if (res?.ok) {
      setModal(null);
      setTab('scheduled');
    } else {
      setFormError(res?.error || 'Could not schedule this coverup class.');
    }
  };

  const confirmCancel = () => {
    const res = onCancelCoverup?.(cancelTarget?.coverup, cancelReason);
    if (res?.ok) {
      setCancelTarget(null);
      setCancelReason('');
    }
  };

  const studentName = (record) => (
    <EntityHover
      kind="student"
      name={record.student?.name}
      studentId={record.student?.id}
      data={data}
      onOpen={(rec) => onOpenQuickView?.(rec)}
      as="button"
      className="text-left font-semibold"
    >
      {record.student?.name || 'Student'}
    </EntityHover>
  );

  const countsLine = `${board.counts.needs} to reschedule · ${board.counts.scheduled} scheduled · ${board.counts.completed} completed`;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="ATTENDANCE · RESCHEDULE & COVERUPS"
        title="Reschedule"
        sub="Every regular class that was not conducted stays here until it is covered. Arrange a coverup class, follow it through, and keep the full record of what happened."
        primaryAction={
          askPrompt ? (
            <Button
              variant="soft"
              onClick={() =>
                askPrompt(
                  'Show me every regular class that still needs a coverup, and arrange the coverup classes for the students with a free teacher window.'
                )
              }
            >
              <Sparkles size={14} /> Ask SYB Agent
            </Button>
          ) : null
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Classes to reschedule"
          value={board.counts.needs}
          delta={`${board.counts.students} student${board.counts.students === 1 ? '' : 's'} waiting for a coverup`}
          icon={RotateCcw}
          tint="rose"
          onClick={() => setTab('needs')}
        />
        <StatCard
          label="Coverups scheduled"
          value={board.counts.scheduled}
          delta={
            board.counts.awaitingAttendance
              ? `${board.counts.awaitingAttendance} past coverup${board.counts.awaitingAttendance === 1 ? '' : 's'} need attendance`
              : 'All scheduled coverups are ahead or marked'
          }
          icon={CalendarClock}
          tint="gold"
          onClick={() => setTab('scheduled')}
        />
        <StatCard
          label="Coverups completed"
          value={board.counts.completed}
          delta={`${board.counts.totalCoverups} coverup class${board.counts.totalCoverups === 1 ? '' : 'es'} in the full record`}
          icon={CheckCircle2}
          tint="mint"
          onClick={() => setTab('history')}
        />
        <StatCard
          label="Missed coverups"
          value={board.counts.missedCoverups + board.counts.cancelled}
          delta={`${board.counts.missedCoverups} missed · ${board.counts.cancelled} cancelled (kept in the record)`}
          icon={XCircle}
          tint="blue"
          onClick={() => {
            setHistoryStatus('Coverup Missed');
            setTab('history');
          }}
        />
      </div>

      <Card className="p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1.5">
            {TABS.map((t) => {
              const Icon = t.icon;
              const count =
                t.id === 'needs'
                  ? board.counts.needs
                  : t.id === 'scheduled'
                    ? board.counts.scheduled
                    : board.counts.totalCoverups;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                    tab === t.id
                      ? 'border-brand bg-brand text-white'
                      : 'border-line bg-white text-ink hover:border-brand/30 hover:bg-pale'
                  }`}
                >
                  <Icon size={14} /> {t.label}
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      tab === t.id ? 'bg-white/20 text-white' : 'bg-pale text-muted'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="ml-auto flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <label className="relative min-w-0 flex-1 sm:w-52 sm:flex-none">
              <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search student, teacher, date…"
                className="h-8 w-full rounded-lg border border-line bg-pale/50 pl-8 pr-8 text-xs text-ink outline-0 focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted hover:text-ink"
                  aria-label="Clear search"
                >
                  ×
                </button>
              )}
            </label>
            <select
              value={teacherFilter}
              onChange={(e) => setTeacherFilter(e.target.value)}
              className="h-8 w-36 max-w-full rounded-lg border border-line bg-white px-2 text-xs text-ink outline-0 focus:border-brand-2 focus:ring-2 focus:ring-mint"
              aria-label="Filter by teacher"
            >
              <option value="All">All teachers</option>
              {teacherOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            {hasBoardFilters && (
              <Button size="sm" variant="secondary" onClick={clearBoardFilters}>
                <RotateCcw size={13} /> Clear filters
              </Button>
            )}
          </div>
        </div>
        <p className="mt-2 text-[11px] text-muted">{countsLine}</p>
      </Card>

      {tab === 'needs' && (
        <div className="space-y-3">
          {studentSummary.length > 0 && (
            <Card className="p-3">
              <p className="text-[11px] font-bold uppercase tracking-wide text-muted">
                Students with leftover classes
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {studentSummary.map((s) => (
                  <button
                    key={s.name}
                    type="button"
                    onClick={() => setQuery(query === s.name ? '' : s.name)}
                    className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                      normalize(query) === normalize(s.name)
                        ? 'border-brand bg-mint text-brand'
                        : 'border-line bg-white text-ink hover:border-brand/30 hover:bg-pale'
                    }`}
                  >
                    {s.name} · {s.count} class{s.count === 1 ? '' : 'es'}
                  </button>
                ))}
              </div>
            </Card>
          )}
          {needs.length === 0 ? (
            <Card>
              <EmptyState
                icon={CheckCircle2}
                title="No class is waiting for a coverup"
                sub="Every not-conducted regular class has a coverup scheduled or completed. New missed classes appear here automatically."
              />
            </Card>
          ) : (
            needs.map((record) => (
              <Card key={record.id} className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {studentName(record)}
                      <Badge status="Coverup Needed">Needs Coverup</Badge>
                      {record.latestCoverup && (
                        <Badge status={record.latestCoverup.cancelled ? 'Cancelled' : 'Missed'}>
                          {record.latestCoverup.cancelled ? 'Last coverup cancelled' : 'Last coverup missed'}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1.5 break-words text-xs text-ink">
                      Missed class: <b>{prettyDate(record.missedSession?.date)}</b>
                      {record.missedSession?.time ? ` · ${fmtTime(record.missedSession.time)}` : ''}
                      {record.missedSession?.teacher ? ` · ${record.missedSession.teacher}` : ' · Teacher unassigned'}
                    </p>
                    <p className="mt-1 break-words text-xs text-muted">Reason: {record.reason}</p>
                    {record.latestCoverup && (
                      <p className="mt-1 break-words text-[11px] text-muted">
                        Last attempt: {prettyDate(record.latestCoverup.date)}
                        {record.latestCoverup.time ? ` at ${fmtTime(record.latestCoverup.time)}` : ''}
                        {record.latestCoverup.teacher ? ` with ${record.latestCoverup.teacher}` : ''}
                        {record.latestCoverup.notes ? ` — ${record.latestCoverup.notes}` : ''}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {canManage && (
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => openSchedule(record)}
                        title="Arrange a coverup class"
                      >
                        <CalendarPlus size={14} /> Schedule Coverup
                      </Button>
                    )}
                    <Button
                      size="sm"
                      onClick={() => go?.('Attendance', { date: record.missedSession?.date })}
                    >
                      <Clock3 size={14} /> Attendance
                    </Button>
                  </div>
                </div>
              </Card>
            ))
          )}
        </div>
      )}

      {tab === 'scheduled' && (
        <div className="space-y-3">
          {scheduled.length === 0 ? (
            <Card>
              <EmptyState
                icon={CalendarClock}
                title="No coverup class is scheduled"
                sub="Arrange a coverup from the Needs Coverup tab — it appears here until it is conducted, missed or cancelled."
              />
            </Card>
          ) : (
            scheduled.map((record) => {
              const coverup = record.coverup;
              const isPast = coverup?.date && coverup.date < todayISO();
              return (
                <Card key={record.id} className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {studentName(record)}
                        <Badge status={isPast ? 'Awaiting Attendance' : 'Scheduled'}>
                          {isPast ? 'Awaiting Attendance' : 'Scheduled'}
                        </Badge>
                      </div>
                      <p className="mt-1.5 break-words text-xs text-ink">
                        Coverup: <b>{prettyDate(coverup?.date)}</b>
                        {coverup?.time ? ` · ${fmtTime(coverup.time)}` : ''}
                        {coverup?.teacher ? ` · ${coverup.teacher}` : ''}
                      </p>
                      <p className="mt-1 break-words text-xs text-muted">
                        For missed class: {prettyDate(record.missedSession?.date || coverup?.makeupForDate)}
                        {record.missedSession?.teacher ? ` · ${record.missedSession.teacher}` : ''}
                        {record.missedSession?.time ? ` · ${fmtTime(record.missedSession.time)}` : ''}
                      </p>
                      {coverup?.notes && (
                        <p className="mt-1 break-words text-[11px] text-muted">Notes: {coverup.notes}</p>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        onClick={() => go?.('Attendance', { date: coverup?.date })}
                      >
                        <Clock3 size={14} /> Attendance
                      </Button>
                      {canManage && (
                        <>
                          <Button size="sm" onClick={() => openEdit(record)}>
                            <Pencil size={14} /> Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => {
                              setCancelTarget(record);
                              setCancelReason('');
                            }}
                          >
                            <XCircle size={14} /> Cancel
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                </Card>
              );
            })
          )}
        </div>
      )}

      {tab === 'history' && (
        <Card>
          <CardHeader
            title="Full track record"
            sub="Every coverup class ever arranged, including completed, missed and cancelled ones. Nothing is removed."
            action={
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={historyStatus}
                  onChange={(e) => setHistoryStatus(e.target.value)}
                  className="h-8 w-40 max-w-full rounded-lg border border-line bg-white px-2 text-xs text-ink outline-0 focus:border-brand-2 focus:ring-2 focus:ring-mint"
                  aria-label="Filter track record by status"
                >
                  {HISTORY_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {status === 'All' ? 'All statuses' : status}
                    </option>
                  ))}
                </select>
                {onExportTrackRecord && (
                  <Button size="sm" onClick={() => onExportTrackRecord(history)} disabled={!history.length}>
                    <Download size={13} /> Export
                  </Button>
                )}
              </div>
            }
          />

          {history.length === 0 ? (
            <EmptyState
              icon={History}
              title="No coverup activity yet"
              sub="Once a coverup class is arranged, its full story appears here."
            />
          ) : (
            <>
              <div className="hidden xl:block">
                <table className="w-full table-fixed text-left text-xs">
                  <colgroup>
                    <col style={{ width: '17%' }} />
                    <col style={{ width: '13%' }} />
                    <col style={{ width: '13%' }} />
                    <col style={{ width: '14%' }} />
                    <col style={{ width: '13%' }} />
                    <col style={{ width: '14%' }} />
                    <col style={{ width: '16%' }} />
                  </colgroup>
                  <thead>
                    <tr className="border-b border-line text-[10px] uppercase tracking-wider text-muted">
                      <th className="px-3 py-2 font-bold">Student</th>
                      <th className="px-3 py-2 font-bold">Missed Class</th>
                      <th className="px-3 py-2 font-bold">Reason</th>
                      <th className="px-3 py-2 font-bold">Coverup Class</th>
                      <th className="px-3 py-2 font-bold">Teacher</th>
                      <th className="px-3 py-2 font-bold">Status</th>
                      <th className="px-3 py-2 font-bold">Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((h) => (
                      <tr key={h.id} className="border-b border-line/70 align-middle last:border-0">
                        <td className="px-3 py-2.5 align-middle">
                          <EntityHover
                            kind="student"
                            name={h.student?.name}
                            studentId={h.student?.id}
                            data={data}
                            onOpen={(rec) => onOpenQuickView?.(rec)}
                            as="button"
                            className="text-left font-semibold"
                          />
                        </td>
                        <td className="px-3 py-2.5 align-middle break-words text-muted">
                          {prettyDate(h.makeupForDate)}
                        </td>
                        <td className="px-3 py-2.5 align-middle break-words text-muted">
                          {h.missedSession ? h.missedSession.studentMark || 'Not conducted' : 'Missed class not found'}
                        </td>
                        <td className="px-3 py-2.5 align-middle break-words text-ink">
                          {prettyDate(h.session?.date)}
                          {h.session?.time ? ` · ${h.session.time}` : ''}
                        </td>
                        <td className="px-3 py-2.5 align-middle break-words text-ink">
                          {h.session?.teacher || 'Unassigned'}
                        </td>
                        <td className="px-3 py-2.5 align-middle">
                          <Badge status={h.status}>{h.status}</Badge>
                        </td>
                        <td className="px-3 py-2.5 align-middle break-words text-muted">
                          {h.session?.notes || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="space-y-3 p-3 xl:hidden">
                {history.map((h) => (
                  <div key={h.id} className="rounded-xl border border-line bg-white p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {studentName(h)}
                      <Badge status={h.status}>{h.status}</Badge>
                    </div>
                    <dl className="mt-2 grid grid-cols-1 gap-1.5 text-xs sm:grid-cols-2">
                      <div className="min-w-0">
                        <dt className="text-[10px] font-bold uppercase tracking-wide text-muted">Missed class</dt>
                        <dd className="break-words text-ink">{prettyDate(h.makeupForDate)}</dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-[10px] font-bold uppercase tracking-wide text-muted">Coverup class</dt>
                        <dd className="break-words text-ink">
                          {prettyDate(h.session?.date)}
                          {h.session?.time ? ` · ${h.session.time}` : ''}
                        </dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-[10px] font-bold uppercase tracking-wide text-muted">Teacher</dt>
                        <dd className="break-words text-ink">{h.session?.teacher || 'Unassigned'}</dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-[10px] font-bold uppercase tracking-wide text-muted">Notes</dt>
                        <dd className="break-words text-muted">{h.session?.notes || '—'}</dd>
                      </div>
                    </dl>
                  </div>
                ))}
              </div>
            </>
          )}
        </Card>
      )}

      {modal && (
        <ModalShell
          eyebrow={modal.mode === 'edit' ? 'EDIT COVERUP CLASS' : 'ARRANGE A COVERUP CLASS'}
          title={`${modal.record.student?.name || 'Student'}${modal.mode === 'edit' ? ' · coverup' : ''}`}
          sub={
            modal.mode === 'edit'
              ? 'Change the date, time, teacher or notes. The teacher 1-hour window and no-overlap rules are checked again.'
              : 'The missed class stays linked to this coverup. A free 1-hour teacher window is required.'
          }
          onClose={() => setModal(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setModal(null)}>
                Close
              </Button>
              <Button variant="primary" type="submit" form="reschedule-form">
                {modal.mode === 'edit' ? 'Save Changes' : 'Schedule Coverup'}
              </Button>
            </>
          }
        >
          <form id="reschedule-form" onSubmit={submitForm} className="space-y-3.5">
            {modal.mode === 'schedule' && (
              <FormSection
                title="Missed class"
                desc="The regular class this coverup replaces."
                tone="brand"
                icon={ClipboardList}
              >
                {studentNeeds.length > 1 && (
                  <label className="block text-xs font-semibold text-ink sm:col-span-2">
                    Missed class to cover
                    <select
                      value={form.missedId}
                      onChange={(e) => {
                        const next = studentNeeds.find((r) => r.missedSession?.id === e.target.value);
                        setForm((f) => ({
                          ...f,
                          missedId: e.target.value,
                          time: next?.missedSession?.time || f.time,
                        }));
                      }}
                      className="mt-1.5 h-9 w-full rounded-lg border border-line bg-pale/50 px-3 text-xs text-ink outline-0 focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint"
                    >
                      {studentNeeds.map((r) => (
                        <option key={r.id} value={r.missedSession?.id}>
                          {prettyDate(r.missedSession?.date)} · {r.reason}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {selectedMissed && (
                  <div className="rounded-xl border border-line bg-white/70 p-3 text-xs sm:col-span-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <UserRound size={14} className="text-muted" />
                      <b className="break-words text-ink">{selectedMissed.student?.name}</b>
                      <Badge status="Coverup Needed">{selectedMissed.reason}</Badge>
                    </div>
                    <p className="mt-1 break-words text-muted">
                      Missed {prettyDate(selectedMissed.missedSession?.date)}
                      {selectedMissed.missedSession?.time ? ` · ${fmtTime(selectedMissed.missedSession.time)}` : ''}
                      {selectedMissed.missedSession?.teacher ? ` · ${selectedMissed.missedSession.teacher}` : ''}
                    </p>
                  </div>
                )}
              </FormSection>
            )}

            <FormSection
              title="Coverup timing"
              desc="Teacher, date and time for the makeup class. A free 1-hour window is required."
              tone="violet"
              icon={CalendarClock}
            >
            <label className="block text-xs font-semibold text-ink">
              Teacher
              <select
                value={form.teacher}
                onChange={(e) => setForm((f) => ({ ...f, teacher: e.target.value }))}
                className="mt-1.5 h-9 w-full rounded-lg border border-line bg-pale/50 px-3 text-xs text-ink outline-0 focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint"
              >
                <option value="">Select a teacher</option>
                {teacherOptions.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
                {form.teacher && !teacherOptions.includes(form.teacher) && (
                  <option value={form.teacher}>{form.teacher}</option>
                )}
              </select>
            </label>
            <label className="block text-xs font-semibold text-ink">
              Date
              <input
                type="date"
                value={form.date}
                onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
                className="mt-1.5 h-9 w-full rounded-lg border border-line bg-pale/50 px-3 text-xs text-ink outline-0 focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint"
              />
            </label>
            <label className="block text-xs font-semibold text-ink">
              Start time (PKT)
              <input
                type="time"
                value={form.time}
                onChange={(e) => setForm((f) => ({ ...f, time: e.target.value }))}
                className="mt-1.5 h-9 w-full rounded-lg border border-line bg-pale/50 px-3 text-xs text-ink outline-0 focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint"
              />
            </label>
            <label className="block text-xs font-semibold text-ink">
              Notes (optional)
              <input
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                placeholder="e.g. Student asked for a weekend coverup"
                className="mt-1.5 h-9 w-full rounded-lg border border-line bg-pale/50 px-3 text-xs text-ink outline-0 focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint"
              />
            </label>

            {availableTeachers.length > 0 && (
              <div className="rounded-xl border border-line bg-white/70 p-3 sm:col-span-2">
                <p className="text-[11px] font-bold uppercase tracking-wide text-muted">
                  Available teachers for this time
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {availableTeachers.map((t) => (
                    <button
                      key={t.id || t.name}
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, teacher: t.name }))}
                      className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                        normalize(form.teacher) === normalize(t.name)
                          ? 'border-brand bg-mint text-brand'
                          : t.available
                            ? 'border-line bg-white text-ink hover:border-brand/30 hover:bg-pale'
                            : 'border-line bg-pale text-muted'
                      }`}
                      title={t.label}
                    >
                      {t.name} · {t.available ? 'Available' : t.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            </FormSection>

            {formError && (
              <p
                role="alert"
                className="rounded-xl border border-danger/25 bg-danger/10 px-3.5 py-2.5 text-xs leading-relaxed text-danger"
              >
                {formError}
              </p>
            )}
          </form>
        </ModalShell>
      )}

      {cancelTarget && (
        <ModalShell
          eyebrow="CANCEL COVERUP CLASS"
          title={`${cancelTarget.student?.name || 'Student'} · ${prettyDate(cancelTarget.coverup?.date)}`}
          sub="The missed class reopens as Needs Coverup. The cancelled coverup stays in the track record with your reason."
          onClose={() => setCancelTarget(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setCancelTarget(null)}>
                Keep Coverup
              </Button>
              <Button variant="danger" onClick={confirmCancel} disabled={!canManage}>
                Cancel Coverup
              </Button>
            </>
          }
        >
          <label className="block text-xs font-semibold text-ink">
            Reason (optional)
            <input
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="e.g. Teacher unavailable, student asked to move"
              className="mt-1.5 h-9 w-full rounded-lg border border-line bg-pale/50 px-3 text-xs text-ink outline-0 focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint"
            />
          </label>
        </ModalShell>
      )}
    </div>
  );
}
