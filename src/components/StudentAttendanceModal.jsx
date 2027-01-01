import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  ExternalLink,
  GraduationCap,
  RefreshCw,
} from 'lucide-react';
import { normalize, prettyDate, todayISO } from '../lib/constants.js';
import {
  checkTeacherAvailability,
  getStudentAttendanceCalendar,
  getStudentQuotaStatus,
  getStudentSummary,
  isCoverupEligible,
  coverupReasonFor,
  isSessionConducted,
  isSessionDue,
} from '../lib/syncEngine.js';
import { Badge, Button, ModalShell, TimeTag } from './ui.jsx';
import { MarkButtons } from '../attendance/MarkButtons.jsx';
import { KindTag } from './KindTag.jsx';
import { usePermissions } from '../lib/permissions.js';

const WEEKDAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const inputCls =
  'h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink outline-0 transition focus:border-brand focus:ring-2 focus:ring-brand/15';
const labelCls = 'mb-1 block text-[11px] font-semibold text-muted';

const CELL_STYLES = {
  present: 'border-brand/35 bg-mint/75 text-brand hover:border-brand',
  absent: 'border-danger/35 bg-danger/10 text-danger hover:border-danger',
  excused: 'border-gold/35 bg-[#f7f1e5] text-gold hover:border-gold',
  // Class did not happen (teacher absent/excused or marked not conducted):
  // violet, distinct from Present green / Absent red / Excused gold.
  'not-conducted': 'border-[#8b7bb8]/45 bg-[#efeafd] text-[#5b4a8a] hover:border-[#8b7bb8]',
  'teacher-absent': 'border-[#8b7bb8]/45 bg-[#efeafd] text-[#5b4a8a] hover:border-[#8b7bb8]',
  'teacher-excused': 'border-[#8b7bb8]/45 bg-[#efeafd] text-[#5b4a8a] hover:border-[#8b7bb8]',
  'coverup-done': 'border-brand-2/40 bg-[#edf2f2] text-brand-2 hover:border-brand-2',
  'coverup-scheduled': 'border-brand-2/35 border-dashed bg-[#edf2f2]/80 text-brand-2 hover:border-brand-2',
  'coverup-missed': 'border-danger/35 bg-danger/10 text-danger hover:border-danger',
  unmarked: 'border-gold/45 border-dashed bg-white text-gold hover:border-gold',
  scheduled: 'border-line bg-white text-ink hover:border-brand/40 hover:bg-pale/50',
  disabled: 'cursor-pointer border-line/50 bg-pale/55 text-muted/40 hover:border-brand/30 hover:bg-pale',
};


const CELL_TAG = {
  present: 'Present',
  absent: 'Absent',
  excused: 'Excused',
  'not-conducted': 'Not Conducted',
  'teacher-absent': 'Teacher Absent',
  'teacher-excused': 'Teacher Excused',
  'coverup-done': 'Coverup ✓',
  'coverup-scheduled': 'Coverup',
  'coverup-missed': 'CU Missed',
  unmarked: 'Unmarked',
  scheduled: 'Class',
  disabled: '',
};

function parseYearMonth(dateStr) {
  const m = String(dateStr || todayISO()).match(/^(\d{4})-(\d{2})/);
  if (!m) {
    const [y, mo] = todayISO().split('-').map(Number);
    return { year: y, monthIndex: mo - 1 };
  }
  return { year: Number(m[1]), monthIndex: Number(m[2]) - 1 };
}

export function StudentAttendanceModal({
  student,
  data,
  go,
  initialDate = '',
  initialCoverupForDate = '',
  onMark,
  onToggleConducted,
  onToggleReviewed,
  onScheduleCoverup,
  onEditSession,
  onClose,
}) {
  const { canEdit, can } = usePermissions();
  const canAttendance = can ? can('attendance') : canEdit;
  const today = todayISO();
  const seedDate = initialCoverupForDate || initialDate || today;
  const [viewMonth, setViewMonth] = useState(() => parseYearMonth(seedDate));
  const [selectedDate, setSelectedDate] = useState(seedDate);

  const [coverupOpen, setCoverupOpen] = useState(Boolean(initialCoverupForDate));
  const [coverupForm, setCoverupForm] = useState({
    makeupForDate: initialCoverupForDate || '',
    makeupForSessionId: '',
    date: today,
    time: '',
    teacher: student?.teacher || '',
    notes: initialCoverupForDate ? `Coverup for missed class on ${initialCoverupForDate}` : '',
  });
  const [coverupError, setCoverupError] = useState('');

  const calendar = useMemo(
    () => getStudentAttendanceCalendar(student, data, viewMonth.year, viewMonth.monthIndex),
    [student, data, viewMonth.year, viewMonth.monthIndex]
  );
  const overallSummary = useMemo(() => getStudentSummary(student, data), [student, data]);
  const quotaStatus = useMemo(
    () => getStudentQuotaStatus(data, student, today),
    [data, student, today]
  );
  const quotaBlockFor = (sess) => {
    if (!quotaStatus?.paused || !sess) return '';
    if (sess.type === 'Demo' || isSessionConducted(sess)) return '';
    return quotaStatus.message;
  };

  const teacherList = useMemo(() => {
    const set = new Set(
      (data?.teachers || [])
        .filter((t) => !t.status || t.status === 'Active')
        .map((t) => t.name)
        .filter(Boolean)
    );
    if (student?.teacher) set.add(student.teacher);
    return Array.from(set).sort();
  }, [data?.teachers, student?.teacher]);

  // Keep selectedDate pointed at an active day inside the viewed month when jumping months
  useEffect(() => {
    const existing = calendar.days.find((d) => d.date === selectedDate && d.isActive);
    if (existing) return;
    const todayActive = calendar.days.find((d) => d.isToday && d.isActive);
    if (todayActive) {
      setSelectedDate(todayActive.date);
      return;
    }
    const pastOrAny =
      [...calendar.days].reverse().find((d) => d.isActive && d.date <= today) ||
      calendar.days.find((d) => d.isActive);
    setSelectedDate(pastOrAny ? pastOrAny.date : '');
  }, [calendar.year, calendar.monthIndex]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pre-fill missedSessionId if initialCoverupForDate was passed
  useEffect(() => {
    if (!initialCoverupForDate) return;
    const match = calendar.coverupLedger.missedItems.find(
      (x) => x.session.date === initialCoverupForDate
    );
    setCoverupForm((prev) => ({
      ...prev,
      makeupForDate: initialCoverupForDate,
      makeupForSessionId: match?.session?.id || prev.makeupForSessionId || '',
      teacher: match?.session?.teacher || student?.teacher || prev.teacher || '',
    }));
  }, [initialCoverupForDate, student?.teacher, calendar.coverupLedger.missedItems]);

  const activeDay = useMemo(
    () => calendar.days.find((d) => d.date === selectedDate) || null,
    [calendar.days, selectedDate]
  );

  const shiftMonth = (delta) => {
    setViewMonth(({ year, monthIndex }) => {
      const next = new Date(year, monthIndex + delta, 1, 12, 0, 0);
      return { year: next.getFullYear(), monthIndex: next.getMonth() };
    });
  };

  const jumpToDate = (dateStr) => {
    if (!dateStr) return;
    setViewMonth(parseYearMonth(dateStr));
    setSelectedDate(dateStr);
  };

  // `defaultDate` lets the calendar start the coverup on the selected day,
  // including a non-class day (a coverup may be arranged on any date).
  const openCoverupForMissed = (missedSession, defaultDate = '') => {
    setCoverupError('');
    setCoverupForm({
      makeupForDate: missedSession?.date || '',
      makeupForSessionId: missedSession?.id || '',
      date: defaultDate || today,
      time: '',
      teacher: missedSession?.teacher || student?.teacher || '',
      notes: missedSession?.date ? `Coverup for missed class on ${missedSession.date}` : '',
    });
    setCoverupOpen(true);
  };

  const coverupAvailability = useMemo(() => {
    if (!coverupOpen || !coverupForm.teacher || !coverupForm.date || !coverupForm.time) return null;
    return checkTeacherAvailability(
      data,
      coverupForm.teacher,
      coverupForm.date,
      coverupForm.time,
      '',
      '',
      { bookingKind: 'coverup' }
    );
  }, [data, coverupOpen, coverupForm.teacher, coverupForm.date, coverupForm.time]);

  const submitCoverup = (e) => {
    e.preventDefault();
    setCoverupError('');
    if (!onScheduleCoverup) return;
    const res = onScheduleCoverup({
      studentId: student.id,
      studentName: student.name,
      teacher: coverupForm.teacher,
      date: coverupForm.date,
      time: coverupForm.time,
      makeupForDate: coverupForm.makeupForDate,
      makeupForSessionId: coverupForm.makeupForSessionId,
      notes: coverupForm.notes,
    });
    if (res && !res.ok) {
      setCoverupError(res.error || 'Could not schedule coverup class.');
      return;
    }
    setCoverupOpen(false);
    jumpToDate(coverupForm.date);
  };

  const missedNeedingCoverup = calendar.coverupLedger.missedItems.filter(
    (x) => x.status === 'Needs Coverup'
  );

  return (
    <ModalShell
      eyebrow="STUDENT ATTENDANCE & COVERUP CALENDAR"
      title={student.name}
      sub="Every day can be selected: class days show attendance, and a coverup can be arranged on any date, including off-days."
      maxWidth="max-w-[960px]"
      onClose={onClose}
    >
      <div className="space-y-4">
        {/* Student Profile Summary Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-pale/60 px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
              <GraduationCap size={14} className="text-brand" />
              {student.course || 'Course'}
            </span>
            <span className="text-muted">
              Regular teacher:{' '}
              {student.teacher && go ? (
                <button
                  type="button"
                  onClick={() => {
                    const q = normalize(student.teacher);
                    const matched = (data?.teachers || []).find((t) => normalize(t.name) === q);
                    go('Teachers', matched ? { selected: matched } : {});
                    onClose?.();
                  }}
                  className="font-bold text-brand underline-offset-2 hover:underline"
                >
                  {student.teacher}
                </button>
              ) : (
                <b className="text-ink">{student.teacher || 'Unassigned'}</b>
              )}
            </span>
            <span className="text-muted">
              Class days:{' '}
              <b className="text-ink">
                {calendar.scheduledWeekdays.length
                  ? calendar.scheduledWeekdays.map((d) => d.slice(0, 3)).join(' · ')
                  : 'None assigned'}
              </b>
            </span>
            {student.time && (
              <span className="inline-flex items-center gap-1 text-muted">
                Time: <TimeTag t={student.time} compact />
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {go && student?.id && (
              <button
                type="button"
                onClick={() => {
                  go('Students', { selected: student });
                  onClose?.();
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-2.5 py-1 text-[11px] font-semibold text-brand transition hover:border-brand/30 hover:bg-mint/40"
              >
                Open Student Profile <ExternalLink size={11} />
              </button>
            )}
            {overallSummary?.attendanceRate != null && (
              <Badge status={overallSummary.attendanceRate >= 80 ? 'Present' : 'Pending'}>
                {overallSummary.attendanceRate}% overall attendance
              </Badge>
            )}
            {calendar.coverupLedger.needsCoverupCount > 0 && (
              <Badge status="Urgent">
                {calendar.coverupLedger.needsCoverupCount} missed needing coverup
              </Badge>
            )}
            {quotaStatus?.paused && (
              <Badge status="Pending">
                Attendance paused · fee unpaid ({quotaStatus.completed}/{quotaStatus.monthlyQuota})
              </Badge>
            )}
          </div>
        </div>

        {quotaStatus?.paused && (
          <div className="rounded-xl border border-gold/35 bg-[#fbf7ec] px-4 py-3 text-xs text-[#614a25]">
            <b>Attendance paused for fee payment:</b> {quotaStatus.message} Update the student's fee
            payment (status Paid and current payment date) to start the next fee cycle and resume
            attendance.
          </div>
        )}

        {/* Month Switcher & Monthly Stats */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-line bg-pale/60 p-1">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="grid size-8 place-items-center rounded-lg text-muted transition hover:bg-white hover:text-ink"
              aria-label="Previous month"
            >
              <ChevronLeft size={16} />
            </button>
            <b className="min-w-0 flex-1 px-1 text-center font-display text-sm font-bold text-ink sm:min-w-[140px] sm:flex-none">
              {calendar.monthLabel}
            </b>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="grid size-8 place-items-center rounded-lg text-muted transition hover:bg-white hover:text-ink"
              aria-label="Next month"
            >
              <ChevronRight size={16} />
            </button>
            <button
              type="button"
              onClick={() => jumpToDate(today)}
              className="ml-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-brand shadow-2xs transition hover:bg-mint/40"
            >
              Today
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
            <span className="rounded-lg border border-brand/20 bg-mint/60 px-2.5 py-1 text-brand">
              {calendar.summary.present} Present
            </span>
            <span className="rounded-lg border border-danger/20 bg-danger/10 px-2.5 py-1 text-danger">
              {calendar.summary.absent} Absent
            </span>
            <span className="rounded-lg border border-gold/25 bg-[#f7f1e5] px-2.5 py-1 text-gold">
              {calendar.summary.excused} Excused
            </span>
            {(calendar.summary.notConducted || 0) > 0 && (
              <span className="rounded-lg border border-[#8b7bb8]/30 bg-[#efeafd] px-2.5 py-1 text-[#5b4a8a]">
                {calendar.summary.notConducted} Not Conducted
              </span>
            )}
            <span className="rounded-lg border border-brand-2/20 bg-[#edf2f2] px-2.5 py-1 text-brand-2">
              {calendar.summary.coverups} Coverup
            </span>
            <span className="rounded-lg border border-line bg-pale px-2.5 py-1 text-muted">
              {calendar.summary.pending} Pending
            </span>
          </div>
        </div>

        {/* Calendar Grid + Day Detail Panel */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.15fr_1fr]">
          {/* Monthly Calendar */}
          <div className="space-y-3 rounded-xl border border-line bg-white p-2.5 sm:p-3.5">
            <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold uppercase tracking-wider text-muted sm:gap-1.5">
              {WEEKDAY_HEADERS.map((wd) => {
                const isClassDay = calendar.scheduledWeekdays.some(
                  (d) => d.slice(0, 3).toLowerCase() === wd.toLowerCase()
                );
                return (
                  <div
                    key={wd}
                    className={`py-1 ${isClassDay ? 'text-brand' : 'text-muted/60'}`}
                  >
                    {wd}
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
              {Array.from({ length: calendar.leadingBlanks }).map((_, i) => (
                <div key={`blank-${i}`} className="min-h-[52px] rounded-lg bg-pale/25 sm:min-h-[60px]" />
              ))}

              {calendar.days.map((day) => {
                const selected = day.date === selectedDate;
                return (
                  <button
                    key={day.date}
                    type="button"
                    onClick={() => setSelectedDate(day.date)}
                    title={
                      day.isActive
                        ? `${prettyDate(day.date)} — ${CELL_TAG[day.state] || 'Class'}`
                        : `${prettyDate(day.date)} — Off day (no class scheduled); you can still arrange a coverup`
                    }
                    className={`relative flex min-h-[52px] flex-col justify-between rounded-lg border p-1 text-left transition sm:min-h-[60px] sm:p-1.5 ${
                      CELL_STYLES[day.state] || CELL_STYLES.disabled
                    } ${selected ? 'ring-2 ring-brand ring-offset-1' : ''}`}
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <span
                        className={`font-display text-xs font-bold leading-none ${
                          day.isToday ? 'underline decoration-gold decoration-2 underline-offset-2' : ''
                        }`}
                      >
                        {day.dayNum}
                      </span>
                      {day.isToday && (
                        <span className="size-1.5 rounded-full bg-gold" aria-label="Today" />
                      )}
                    </div>

                    {day.isActive ? (
                      <div className="space-y-0.5">
                        <span className="block break-words text-[10px] font-semibold leading-tight">
                          {CELL_TAG[day.state]}
                        </span>
                        {day.hasCoverup && !day.state.startsWith('coverup') && (
                          <span className="block break-words rounded bg-[#edf2f2] px-1 py-0.5 text-[9px] font-bold text-brand-2">
                            + Coverup
                          </span>
                        )}
                        {day.coveredBy && (
                          <span className="block break-words rounded bg-white/80 px-1 py-0.5 text-[9px] font-bold text-brand-2">
                            Covered
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="block text-[9px] font-medium text-muted/45">Off</span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Calendar Legend */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-line pt-2.5 text-[10px] font-medium text-muted">
              <span className="inline-flex items-center gap-1">
                <i className="size-2.5 rounded-xs border border-brand/40 bg-mint" /> Present
              </span>
              <span className="inline-flex items-center gap-1">
                <i className="size-2.5 rounded-xs border border-danger/40 bg-danger/15" /> Absent
              </span>
              <span className="inline-flex items-center gap-1">
                <i className="size-2.5 rounded-xs border border-gold/40 bg-[#f7f1e5]" /> Excused
              </span>
              <span className="inline-flex items-center gap-1">
                <i className="size-2.5 rounded-xs border border-[#8b7bb8]/50 bg-[#efeafd]" /> Not Conducted
              </span>
              <span className="inline-flex items-center gap-1">
                <i className="size-2.5 rounded-xs border border-brand-2/40 bg-[#edf2f2]" /> Coverup
              </span>
              <span className="inline-flex items-center gap-1">
                <i className="size-2.5 rounded-xs border border-line bg-white" /> Scheduled
              </span>
              <span className="inline-flex items-center gap-1">
                <i className="size-2.5 rounded-xs border border-line/50 bg-pale/60" /> Off day (coverup allowed)
              </span>
            </div>
          </div>

          {/* Right Panel: Selected Day Details + Synced Coverups */}
          <div className="space-y-3">
            {/* Day Details Card */}
            <div className="rounded-xl border border-line bg-white p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted">
                    SELECTED DAY
                  </span>
                  <b className="mt-0.5 block font-display text-sm font-bold text-ink">
                    {activeDay ? `${activeDay.weekday}, ${prettyDate(activeDay.date)}` : 'Select a day'}
                  </b>
                </div>
                {onScheduleCoverup && canAttendance && (
                  <Button
                    size="sm"
                    variant="soft"
                    onClick={() => openCoverupForMissed(null, selectedDate)}
                  >
                    <CalendarPlus size={13} /> + Coverup
                  </Button>
                )}
              </div>

              {!activeDay || activeDay.sessions.length === 0 ? (
                <div className="py-6 text-center text-xs text-muted">
                  {activeDay && !activeDay.isActive
                    ? 'No regular class on this off-day. Use + Coverup to arrange a coverup class on this date.'
                    : 'No regular or coverup classes on this date. Use + Coverup to arrange one.'}
                </div>
              ) : (
                <div className="mt-3 space-y-3">
                  {activeDay.sessions.map((sess) => {
                    const isCoverup = sess.type === 'Coverup';
                    const conducted = isSessionConducted(sess);
                    const linkedMissed = isCoverup
                      ? calendar.coverupLedger.missedByCoverupId[sess.id] || null
                      : null;
                    const coveredBy = !isCoverup ? activeDay.coveredBy : null;
                    // Any Not Conducted regular class (past/today) can be
                    // rescheduled as a coverup — student/teacher absent or
                    // excused, present but not conducted, or unmarked.
                    const isMissed = isCoverupEligible(sess);

                    return (
                      <div
                        key={sess.id}
                        className="space-y-2.5 rounded-xl border border-line bg-pale/45 p-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <KindTag
                                item={{
                                  kind: isCoverup ? 'coverup' : sess.type === 'Demo' ? 'demo' : 'class',
                                  badgeLabel: isCoverup ? 'Coverup Class' : sess.type === 'Demo' ? 'Demo Class' : 'Regular Class',
                                }}
                              />
                              <Badge
                                status={
                                  conducted
                                    ? 'Conducted'
                                    : (sess.studentMark === 'Present' && (isSessionDue(sess) || ['Absent', 'Excused'].includes(sess.teacherMark))) ||
                                        (!sess.studentMark &&
                                          ['Absent', 'Excused'].includes(sess.teacherMark))
                                      ? 'Pending'
                                      : sess.studentMark ||
                                        (sess.template ? 'Scheduled' : sess.status)
                                }
                              >
                                {conducted
                                  ? 'Class Happened'
                                  : (sess.studentMark === 'Present' && (isSessionDue(sess) || ['Absent', 'Excused'].includes(sess.teacherMark))) ||
                                      (!sess.studentMark &&
                                        ['Absent', 'Excused'].includes(sess.teacherMark))
                                    ? 'Not Conducted'
                                    : sess.studentMark ||
                                      (sess.template ? 'Scheduled' : sess.status || 'Pending')}
                              </Badge>
                            </div>
                            <div className="pt-1 text-xs text-ink">
                              Teacher:{' '}
                              <b className="font-bold text-brand">
                                {sess.teacher || student.teacher || 'Unassigned'}
                              </b>
                            </div>
                          </div>

                          <div className="text-right">
                            <TimeTag t={sess.time} />
                          </div>
                        </div>

                        {sess.notes && (
                          <p className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-[11px] text-muted">
                            {sess.notes}
                          </p>
                        )}

                        {/* Coverup Linkage Notice */}
                        {isCoverup && (sess.makeupForDate || linkedMissed) && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand-2/25 bg-[#edf2f2] px-2.5 py-2 text-[11px] text-brand-2">
                            <span>
                              Covers missed class on{' '}
                              <b>{prettyDate(sess.makeupForDate || linkedMissed?.date)}</b>
                            </span>
                            {(sess.makeupForDate || linkedMissed?.date) && (
                              <button
                                type="button"
                                onClick={() => jumpToDate(sess.makeupForDate || linkedMissed?.date)}
                                className="font-bold underline underline-offset-2"
                              >
                                View missed day
                              </button>
                            )}
                          </div>
                        )}

                        {isMissed && coveredBy && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand/25 bg-mint/70 px-2.5 py-2 text-[11px] text-brand">
                            <span>
                              <RefreshCw size={11} className="mr-1 inline" />
                              Coverup {isSessionConducted(coveredBy) ? 'completed' : 'scheduled'} on{' '}
                              <b>{prettyDate(coveredBy.date)}</b> ({coveredBy.teacher || 'Teacher'})
                            </span>
                            <button
                              type="button"
                              onClick={() => jumpToDate(coveredBy.date)}
                              className="font-bold underline underline-offset-2"
                            >
                              Jump to coverup
                            </button>
                          </div>
                        )}

                        {isMissed && !coveredBy && onScheduleCoverup && canAttendance && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gold/30 bg-[#fbf7ec] px-2.5 py-2 text-[11px] text-gold">
                            <span>
                              This class was not conducted ({coverupReasonFor(sess)}) and has no
                              coverup scheduled yet.
                            </span>
                            <Button
                              size="sm"
                              variant="soft"
                              onClick={() => openCoverupForMissed(sess)}
                            >
                              <CalendarPlus size={12} /> Schedule Coverup
                            </Button>
                          </div>
                        )}

                        {/* Inline Quick Attendance Controls */}
                        {onMark && canAttendance && (
                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[11px] font-semibold text-muted">Student:</span>
                              <MarkButtons session={sess} field="studentMark" canMark={canAttendance} onChange={(field, value) => onMark(sess, field, value)} locked={Boolean(sess.reviewed)} notDue={!isSessionDue(sess)} paused={Boolean(quotaBlockFor(sess))} pausedMessage={quotaBlockFor(sess)} />
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span className="text-[11px] font-semibold text-muted">Teacher:</span>
                              <MarkButtons session={sess} field="teacherMark" canMark={canAttendance} onChange={(field, value) => onMark(sess, field, value)} locked={Boolean(sess.reviewed)} notDue={!isSessionDue(sess)} paused={Boolean(quotaBlockFor(sess))} pausedMessage={quotaBlockFor(sess)} />
                            </div>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          {onToggleConducted && (
                            <button
                              type="button"
                              onClick={() => onToggleConducted(sess)}
                              disabled={Boolean(sess.reviewed) || Boolean(sess.template) || !isSessionDue(sess) || Boolean(quotaBlockFor(sess))}
                              title={
                                sess.reviewed
                                  ? 'Reopen the confirmation to change this.'
                                  : sess.template || !isSessionDue(sess)
                                    ? 'Mark attendance after the class starts (templates must be marked first).'
                                    : quotaBlockFor(sess) || undefined
                              }
                              className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                                conducted
                                  ? 'border-brand/40 bg-mint text-brand'
                                  : 'border-line bg-white text-muted hover:text-ink'
                              }`}
                            >
                              <Check size={12} />
                              {conducted ? 'Conducted (Payable)' : 'Mark Conducted'}
                            </button>
                          )}
                          {onToggleReviewed && canAttendance && !sess.template && (
                            <button
                              type="button"
                              onClick={() => onToggleReviewed(sess)}
                              disabled={
                                !sess.reviewed &&
                                (!isSessionDue(sess) ||
                                  !sess.studentMark ||
                                  (sess.type !== 'Demo' && !sess.teacherMark) ||
                                  Boolean(quotaBlockFor(sess)))
                              }
                              title={
                                sess.reviewed
                                  ? undefined
                                  : quotaBlockFor(sess) ||
                                    'Mark both attendance marks first (the class must have started).'
                              }
                              className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                                sess.reviewed
                                  ? 'border-gold/40 bg-[#fdf4e4] text-gold'
                                  : 'border-line bg-white text-muted hover:text-ink'
                              }`}
                            >
                              {sess.reviewed ? <RefreshCw size={11} /> : <Check size={11} />}
                              {sess.reviewed ? 'Reopen confirmation' : 'Confirm attendance'}
                            </button>
                          )}
                          {!sess.template && onEditSession && canAttendance && (
                            <button
                              type="button"
                              onClick={() => onEditSession(sess)}
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-line bg-white px-2 text-[11px] font-semibold text-ink transition hover:border-brand/30"
                            >
                              <Edit3 size={11} /> Edit details
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Inline Coverup Scheduler Form */}
            {coverupOpen && canAttendance && (
              <form
                onSubmit={submitCoverup}
                className="space-y-3 rounded-xl border border-brand/25 bg-mint/35 p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <b className="font-display text-xs font-bold text-brand">
                    Schedule Synced Coverup Class
                  </b>
                  <button
                    type="button"
                    onClick={() => {
                      setCoverupOpen(false);
                      setCoverupError('');
                    }}
                    className="text-[11px] font-semibold text-muted hover:text-ink"
                  >
                    Close
                  </button>
                </div>

                {(coverupError || (coverupAvailability && !coverupAvailability.available)) && (
                  <div className="flex items-start gap-2 rounded-lg border border-danger/25 bg-danger/10 px-2.5 py-2 text-[11px] font-medium text-danger">
                    <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                    <span>{coverupError || coverupAvailability?.label}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className={labelCls}>Missed Class Date</label>
                    <input
                      type="date"
                      value={coverupForm.makeupForDate}
                      onChange={(e) =>
                        setCoverupForm((p) => ({ ...p, makeupForDate: e.target.value }))
                      }
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Coverup Date *</label>
                    <input
                      type="date"
                      required
                      value={coverupForm.date}
                      onChange={(e) => {
                        setCoverupError('');
                        setCoverupForm((p) => ({ ...p, date: e.target.value }));
                      }}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Start Time (PKT) *</label>
                    <input
                      type="time"
                      required
                      value={coverupForm.time}
                      onChange={(e) => {
                        setCoverupError('');
                        setCoverupForm((p) => ({ ...p, time: e.target.value }));
                      }}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Teacher *</label>
                    <select
                      required
                      value={coverupForm.teacher}
                      onChange={(e) => {
                        setCoverupError('');
                        setCoverupForm((p) => ({ ...p, teacher: e.target.value }));
                      }}
                      className={inputCls}
                    >
                      <option value="">Select teacher</option>
                      {teacherList.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className={labelCls}>Notes</label>
                  <input
                    type="text"
                    value={coverupForm.notes}
                    onChange={(e) => setCoverupForm((p) => ({ ...p, notes: e.target.value }))}
                    placeholder="Reason or topic covered"
                    className={inputCls}
                  />
                </div>

                {coverupAvailability && coverupAvailability.available && (
                  <div className="flex items-center gap-1.5 rounded-lg border border-brand/25 bg-white px-2.5 py-1.5 text-[11px] font-medium text-brand">
                    <Clock size={12} /> {coverupAvailability.label}
                  </div>
                )}

                <div className="flex justify-end gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setCoverupOpen(false);
                      setCoverupError('');
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    type="submit"
                    disabled={coverupAvailability && !coverupAvailability.available}
                  >
                    <CalendarPlus size={13} /> Save Coverup Class
                  </Button>
                </div>
              </form>
            )}

            {/* Missed & Coverup Ledger Summary */}
            {(calendar.coverupLedger.missedItems.length > 0 ||
              calendar.coverupLedger.coverupSessions.length > 0) && (
              <div className="rounded-xl border border-line bg-pale/45 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <b className="text-xs font-bold text-ink">
                    Missed Classes &amp; Coverups ({calendar.coverupLedger.coverupSessions.length} coverup
                    {calendar.coverupLedger.coverupSessions.length === 1 ? '' : 's'})
                  </b>
                  {missedNeedingCoverup.length > 0 && (
                    <span className="text-[11px] font-semibold text-gold">
                      {missedNeedingCoverup.length} pending
                    </span>
                  )}
                </div>

                <div className="mt-2 max-h-40 space-y-1.5 overflow-y-auto overscroll-contain pr-1">
                  {calendar.coverupLedger.missedItems.map(({ session: m, coverup, status }) => (
                    <div
                      key={m.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-white px-2.5 py-1.5 text-[11px]"
                    >
                      <div>
                        <button
                          type="button"
                          onClick={() => jumpToDate(m.date)}
                          className="font-semibold text-ink hover:text-brand hover:underline"
                        >
                          {prettyDate(m.date)} ({coverupReasonFor(m)})
                        </button>
                        <span className="ml-1.5 text-muted">· {m.teacher || 'Unassigned'}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {coverup ? (
                          <button
                            type="button"
                            onClick={() => jumpToDate(coverup.date)}
                            className="rounded-md bg-[#edf2f2] px-2 py-0.5 text-[10px] font-bold text-brand-2 hover:underline"
                          >
                            {status}: {prettyDate(coverup.date)}
                          </button>
                        ) : (
                          onScheduleCoverup && (
                            <button
                              type="button"
                              onClick={() => openCoverupForMissed(m)}
                              className="rounded-md border border-gold/30 bg-[#fbf7ec] px-2 py-0.5 text-[10px] font-bold text-gold hover:bg-gold/10"
                            >
                              + Coverup
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  ))}
                  {calendar.coverupLedger.coverupSessions
                    .filter((c) => !c.makeupForDate)
                    .map((c) => (
                      <div
                        key={c.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-line bg-white px-2.5 py-1.5 text-[11px]"
                      >
                        <button
                          type="button"
                          onClick={() => jumpToDate(c.date)}
                          className="font-semibold text-brand-2 hover:underline"
                        >
                          Coverup: {prettyDate(c.date)}
                        </button>
                        <span className="text-muted">
                          {c.teacher || 'Unassigned'} · {isSessionConducted(c) ? 'Conducted' : 'Scheduled'}
                        </span>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </ModalShell>
  );
}
