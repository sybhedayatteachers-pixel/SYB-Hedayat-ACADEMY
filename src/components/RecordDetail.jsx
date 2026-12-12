import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CalendarPlus,
  Check,
  CheckSquare,
  Copy,
  ExternalLink,
  GraduationCap,
  MessageCircle,
  PhoneCall,
  Plus,
  Sparkles,
  Trash2,
  UserCheck,
  Video,
  Wallet,
  X,
} from 'lucide-react';
import { TABLES, buildPaymentShareText, fmtFee, normalize, prettyDate, todayISO, whatsappHref } from '../lib/constants.js';
import { buildDemoShareContent } from '../lib/demoShare.js';
import { copyFormattedContent } from '../lib/richCopy.js';
import {
  checkTeacherAvailability,
  getStudentMissingEnrollmentFields,
  getStudentSummary,
  getTeacherSummary,
  isPaymentConfirmed,
} from '../lib/syncEngine.js';
import { Badge, Button, CopyChip, SlideOverDrawer, TimeTag } from './ui.jsx';
import { usePermissions, canRemoveMember } from '../lib/permissions.js';

export function RecordDetail({
  table,
  row,
  data,
  go,
  setModal,
  onDelete,
  onRemoveMember,
  onEnrollFromDemo,
  onConvertLeadToDemo,
  onQuickSessionMark,
  onMoveToFollowUp,
  onConfirmPaymentAndEnroll,
  onOpenStudentCalendar,
  askPrompt,
  onClose,
}) {
  const { canEdit, canManageStaff, can, canEditTable, member } = usePermissions();
  const canModifyThisRecord = table === 'users' ? canManageStaff : (canEditTable ? canEditTable(table) : canEdit);
  const canDeleteThisRecord = table === 'users' ? canManageStaff : (can ? can('deleteRecords') : canEdit);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copiedPayment, setCopiedPayment] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [copiedDemoInfo, setCopiedDemoInfo] = useState(false);
  const bodyScrollRef = useRef(null);

  const studentSummary = useMemo(
    () => (table === 'students' ? getStudentSummary(row, data) : null),
    [table, row, data]
  );
  const teacherSummary = useMemo(
    () => (table === 'teachers' ? getTeacherSummary(row, data) : null),
    [table, row, data]
  );
  const demoAvail = useMemo(
    () =>
      table === 'demos' && row?.teacher && row?.date && row?.time
        ? checkTeacherAvailability(data, row.teacher, row.date, row.time, row.end, row.id, {
            bookingKind: 'demo',
            excludeTable: 'demos',
            candidateRecord: row,
          })
        : null,
    [table, row, data]
  );
  const linkedTasks = useMemo(() => {
    const rNorm = normalize(row?.name || row?.person || row?.id);
    return (data?.tasks || []).filter(
      (t) =>
        t.status !== 'Done' &&
        ((row?.id && t.linkedId === row.id) || (rNorm && normalize(t.linkedName).includes(rNorm)))
    );
  }, [data?.tasks, row]);

  const studentChecklist = useMemo(
    () => (table === 'students' && row?.status === 'Enrolled' ? getStudentMissingEnrollmentFields(row, data) : null),
    [table, row, data]
  );

  useEffect(() => {
    setConfirmDelete(false);
    if (bodyScrollRef.current) bodyScrollRef.current.scrollTop = 0;
  }, [row?.id, table]);

  if (!row) return null;
  const cfg = TABLES[table];
  const displayName = row.name || row.person || row.studentName || row.id;

  const findTeacher = (name) => {
    const q = normalize(name);
    return q ? (data?.teachers || []).find((t) => normalize(t.name) === q) : null;
  };
  const findStudent = (nameOrId) => {
    const q = normalize(nameOrId);
    if (!q) return null;
    return (data?.students || []).find((s) => normalize(s.id) === q || normalize(s.name) === q) || null;
  };
  const findDemo = (nameOrId) => {
    const q = normalize(nameOrId);
    if (!q) return null;
    return (data?.demos || []).find((d) => normalize(d.id) === q || normalize(d.name) === q) || null;
  };
  const openTeacher = (name) => {
    if (!name || !go) return;
    const matched = findTeacher(name);
    go('Teachers', matched ? { selected: matched } : {});
  };
  const openStudent = (nameOrId) => {
    if (!nameOrId || !go) return;
    const matched = findStudent(nameOrId);
    go('Students', matched ? { selected: matched } : {});
  };
  const openZoom = (zoomId) => {
    if (!zoomId || !go) return;
    const q = normalize(zoomId);
    const matched = (data?.zoom || []).find((z) => normalize(z.id) === q || normalize(z.meeting) === q);
    go('Zoom Accounts', matched ? { selected: matched } : {});
  };
  const openRelatedPerson = (name) => {
    if (!name || !go) return;
    const st = findStudent(name);
    if (st) return go('Students', { selected: st });
    const dm = findDemo(name);
    go('Demos', dm ? { selected: dm } : {});
  };
  const openTask = (task) => {
    if (!task || !go) return;
    go('Tasks', { selected: task });
  };
  const matchedDemoStudent = table === 'demos' ? findStudent(row.name) : null;

  const content = (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-white">
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between border-b border-line px-4 py-3">
        <span className="text-[11px] font-bold uppercase tracking-widest text-muted">
          Details
        </span>
        <button
          type="button"
          onClick={onClose}
          className="grid size-8 place-items-center rounded-lg border-0 bg-transparent text-muted transition hover:bg-pale hover:text-ink"
          aria-label="Close details"
        >
          <X size={17} />
        </button>
      </div>

      {/* Scrollable Body */}
      <div
        ref={bodyScrollRef}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 pb-8"
      >
        {/* Identity */}
        <div className="text-center">
          <div className="mx-auto mb-3 grid size-12 place-items-center rounded-full bg-mint text-lg font-bold text-brand">
            {String(displayName || '?')[0]?.toUpperCase()}
          </div>
          <h2 className="font-display text-base font-bold text-ink">{displayName}</h2>
          <span className="mt-0.5 block text-xs text-muted">
            {row.id} · {cfg.singular}
          </span>
          <div className="mt-3 space-y-2">
            <div className="flex justify-center">
              <Badge status={row.status || 'Active'}>{row.status || 'Active'}</Badge>
            </div>

            {table === 'students' && row.status === 'Follow-up' && onConfirmPaymentAndEnroll && canEdit && (
              <Button
                size="sm"
                variant="primary"
                className="w-full"
                onClick={() =>
                  setModal({
                    type: 'record',
                    table: 'students',
                    record: { ...row, status: 'Enrolled', payment: 'Paid', paymentDate: todayISO() },
                  })
                }
              >
                <UserCheck size={13} /> Confirm Payment &amp; Enroll
              </Button>
            )}

            {table === 'students' && onOpenStudentCalendar && (
              <Button
                size="sm"
                variant="soft"
                className="w-full"
                onClick={() => onOpenStudentCalendar(row)}
              >
                <CalendarDays size={13} /> Attendance Calendar
              </Button>
            )}

            {(canModifyThisRecord || askPrompt) && (
              <div className={`grid gap-1.5 ${canModifyThisRecord && askPrompt ? 'grid-cols-2' : 'grid-cols-1'}`}>
                {canModifyThisRecord && (
                  <Button
                    size="sm"
                    variant="secondary"
                    className="w-full"
                    onClick={() => setModal({ type: 'record', table, record: row })}
                  >
                    Edit
                  </Button>
                )}
                {askPrompt && (
                  <Button
                    size="sm"
                    variant="soft"
                    className="w-full"
                    onClick={() =>
                      askPrompt(`Review ${cfg.singular} "${displayName}" (${row.id}) for fee status, attendance, schedule, and pending follow-ups.`)
                    }
                  >
                    <Sparkles size={13} /> Ask Assistant
                  </Button>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-1.5">
              {['students', 'demos', 'leads'].includes(table) && (
                <Button
                  size="sm"
                  variant="secondary"
                  className="w-full"
                  onClick={async () => {
                    const text = buildPaymentShareText({
                      studentName: row.name,
                      plan: row.plan,
                      fee: row.fee,
                      includePlans: true,
                      includeAccount: true,
                    });
                    try {
                      await navigator.clipboard.writeText(text);
                      setCopiedPayment(true);
                      setTimeout(() => setCopiedPayment(false), 1800);
                    } catch {
                      // Ignore clipboard block
                    }
                  }}
                >
                  {copiedPayment ? <Check size={13} /> : <Copy size={13} />}
                  {copiedPayment ? 'Copied Pay' : 'Payment Info'}
                </Button>
              )}
              {row.email && ['students', 'demos', 'leads', 'intake'].includes(table) && (
                <Button
                  size="sm"
                  variant="secondary"
                  className="w-full"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(String(row.email));
                      setCopiedEmail(true);
                      setTimeout(() => setCopiedEmail(false), 1800);
                    } catch {
                      // Ignore clipboard block
                    }
                  }}
                >
                  {copiedEmail ? <Check size={13} /> : <Copy size={13} />}
                  {copiedEmail ? 'Copied Email' : 'Copy Email'}
                </Button>
              )}
              {table === 'demos' && (
                <Button
                  size="sm"
                  variant="secondary"
                  className="w-full"
                  title="Copy complete demo details formatted for WhatsApp or any app"
                  onClick={async () => {
                    const ok = await copyFormattedContent(buildDemoShareContent(row));
                    if (ok) {
                      setCopiedDemoInfo(true);
                      setTimeout(() => setCopiedDemoInfo(false), 1800);
                    }
                  }}
                >
                  {copiedDemoInfo ? <Check size={13} /> : <Copy size={13} />}
                  {copiedDemoInfo ? 'Copied Demo' : 'Demo Info'}
                </Button>
              )}
              {table === 'students' && row.status === 'Enrolled' && !isPaymentConfirmed(row.payment) && onMoveToFollowUp && canEdit && (
                <Button
                  size="sm"
                  variant="soft"
                  className="w-full"
                  onClick={() => onMoveToFollowUp({ studentId: row.id, name: row.name })}
                >
                  <PhoneCall size={13} /> Follow-up
                </Button>
              )}
              {table === 'teachers' && go && (
                <Button
                  size="sm"
                  variant="secondary"
                  className="w-full"
                  onClick={() => go('Teacher Payouts')}
                >
                  <Wallet size={13} /> View Payouts
                </Button>
              )}
              {askPrompt && ['students', 'demos', 'leads', 'teachers'].includes(table) && (
                <Button
                  size="sm"
                  variant="secondary"
                  className="w-full"
                  onClick={() =>
                    askPrompt(
                      `Write a polite, clear plain-text WhatsApp message (no links) for ${cfg.singular} "${displayName}" appropriate for their current status (${row.status || 'Active'}).`
                    )
                  }
                >
                  <MessageCircle size={13} /> Draft WhatsApp
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                className="w-full border border-line/80"
                onClick={() =>
                  setModal({
                    type: 'record',
                    table: 'tasks',
                    record: {
                      title: `Follow up: ${displayName}`,
                      category:
                        table === 'demos'
                          ? 'Demo Follow-up'
                          : table === 'students'
                            ? 'Enrollment'
                            : 'Operations',
                      priority: 'High',
                      status: 'To Do',
                      dueDate: todayISO(),
                      assignee: row.teacher || 'Admin',
                      linkedTable: table,
                      linkedId: row.id,
                      linkedName: displayName,
                    },
                  })
                }
              >
                <CheckSquare size={13} /> + Task
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="w-full border border-line/80"
                onClick={() =>
                  setModal({
                    type: 'record',
                    table: 'events',
                    record: {
                      title: `${cfg.singular}: ${displayName}`,
                      category: 'Follow-up',
                      date: row.date || row.followup || todayISO(),
                      time: row.time || '17:00',
                      status: 'Scheduled',
                      teacher: table === 'teachers' ? row.name : row.teacher || '',
                      student: table === 'students' || table === 'demos' ? row.name : '',
                    },
                  })
                }
              >
                <CalendarPlus size={13} /> + Event
              </Button>
            </div>
          </div>
        </div>

        {demoAvail && (
          <div
            className={`mt-4 rounded-xl border px-3 py-2 text-xs font-medium ${
              demoAvail.available
                ? 'border-brand/20 bg-mint/50 text-brand'
                : 'border-danger/30 bg-danger/10 text-danger'
            }`}
          >
            Teacher availability: {demoAvail.label}
          </div>
        )}

        {(table === 'students' || table === 'demos') && (row.relatedTo || row.relationType) && (
          <div className="mt-4 rounded-xl border border-brand-2/20 bg-[#edf2f2] p-3 text-xs text-ink">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <b className="font-bold text-brand-2">
                {row.relationType || 'Family'}
                {row.relatedTo ? (
                  <>
                    {' '}of{' '}
                    {go ? (
                      <button
                        type="button"
                        onClick={() => openRelatedPerson(row.relatedTo)}
                        className="underline decoration-brand-2/50 underline-offset-2 hover:text-brand"
                      >
                        {row.relatedTo}
                      </button>
                    ) : (
                      row.relatedTo
                    )}
                  </>
                ) : (
                  ''
                )}
              </b>
              <Badge status={row.studyTogether && row.sharedConfirmed ? 'Shared' : 'Neutral'}>
                {row.studyTogether && row.sharedConfirmed ? 'Studying Together' : 'Studying Separately'}
              </Badge>
            </div>
            {(row.relationNotes || row.notes) && (
              <p className="mt-1 text-[11px] text-muted">{row.relationNotes || row.notes}</p>
            )}
          </div>
        )}

        {table === 'demos' && row.date && row.date < todayISO() && (!row.status || row.status === 'Scheduled') && (
          <div className="mt-4 rounded-xl border border-gold/30 bg-[#fbf7ec] p-3 text-xs text-gold">
            <b className="block font-bold">Demo status needs update</b>
            <p className="mt-1 text-[11px]">
              This demo date ({prettyDate(row.date)}) has passed and is still marked Scheduled. Update the outcome (Done, Successful, No show, Not joining, or Cancelled).
            </p>
          </div>
        )}

        {table === 'students' && studentChecklist && !studentChecklist.isComplete && (
          <div className="mt-4 rounded-xl border border-gold/30 bg-[#fbf7ec] p-3 text-xs text-gold">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <b className="font-bold">Needs attention (tracked in Tasks)</b>
              {go && (
                <button
                  type="button"
                  onClick={() => go('Tasks')}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold underline underline-offset-2 hover:text-ink"
                >
                  View in Tasks <ExternalLink size={10} />
                </button>
              )}
            </div>
            <ul className="mt-1 list-disc pl-4 text-[11px]">
              {studentChecklist.paymentPending && (
                <li>Confirm payment status (currently {row.payment || 'Pending'})</li>
              )}
              {studentChecklist.partialPayment && (
                <li>
                  Collect remaining fee balance: PKR {studentChecklist.partialPayment.balance} (paid PKR{' '}
                  {studentChecklist.partialPayment.paidNum} of PKR {studentChecklist.partialPayment.feeNum})
                </li>
              )}
              {studentChecklist.missingFields.map((field) => (
                <li key={field}>Record {field.toLowerCase()}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Relational Student View */}
        {table === 'students' && studentSummary && (
          <div className="mt-5 space-y-3 rounded-xl border border-line bg-pale/60 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <b className="text-xs font-bold text-ink">Attendance &amp; Class Schedule</b>
              {studentSummary.attendanceRate !== null && (
                <Badge status={studentSummary.attendanceRate >= 80 ? 'Present' : 'Pending'}>
                  {studentSummary.attendanceRate}% rate
                </Badge>
              )}
            </div>
            {onOpenStudentCalendar ? (
              <button
                type="button"
                onClick={() => onOpenStudentCalendar(row)}
                title="Open student attendance calendar"
                className="grid w-full grid-cols-3 gap-2 text-center transition hover:opacity-90"
              >
                <div className="rounded-lg border border-line bg-white py-2">
                  <b className="block font-display text-sm text-brand">{studentSummary.present}</b>
                  <span className="text-[10px] text-muted">Present</span>
                </div>
                <div className="rounded-lg border border-line bg-white py-2">
                  <b className="block font-display text-sm text-danger">{studentSummary.absent}</b>
                  <span className="text-[10px] text-muted">Absent</span>
                </div>
                <div className="rounded-lg border border-line bg-white py-2">
                  <b className="block font-display text-sm text-gold">{studentSummary.pendingCount}</b>
                  <span className="text-[10px] text-muted">Pending</span>
                </div>
              </button>
            ) : (
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg border border-line bg-white py-2">
                  <b className="block font-display text-sm text-brand">{studentSummary.present}</b>
                  <span className="text-[10px] text-muted">Present</span>
                </div>
                <div className="rounded-lg border border-line bg-white py-2">
                  <b className="block font-display text-sm text-danger">{studentSummary.absent}</b>
                  <span className="text-[10px] text-muted">Absent</span>
                </div>
                <div className="rounded-lg border border-line bg-white py-2">
                  <b className="block font-display text-sm text-gold">{studentSummary.pendingCount}</b>
                  <span className="text-[10px] text-muted">Pending</span>
                </div>
              </div>
            )}
            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <span className="text-[11px] font-semibold text-muted">
                  Weekly Classes ({studentSummary.slots.length})
                </span>
                <div className="flex items-center gap-2.5">
                  {go && (
                    <button
                      type="button"
                      onClick={() => go('Schedule', { scheduleTab: 'Weekly' })}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted hover:text-brand hover:underline"
                    >
                      Full Schedule
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setModal({
                        type: 'record',
                        table: 'slots',
                        record: {
                          studentId: row.id,
                          studentName: row.name,
                          teacher: row.teacher || '',
                          time: row.time || '',
                          status: 'Active',
                          from: todayISO(),
                        },
                      })
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-2 hover:text-brand"
                  >
                    <Plus size={12} /> Add class
                  </button>
                </div>
              </div>
              {studentSummary.slots.length === 0 ? (
                <p className="text-xs text-muted">No weekly classes assigned yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {studentSummary.slots.map((sl) => (
                    <div
                      key={sl.id}
                      className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        {canEdit ? (
                          <button
                            type="button"
                            onClick={() => setModal({ type: 'record', table: 'slots', record: sl })}
                            className="min-w-0 truncate text-left font-semibold text-ink hover:text-brand hover:underline"
                            title="Edit weekly class"
                          >
                            {sl.weekday}
                          </button>
                        ) : (
                          <b className="min-w-0 truncate font-semibold text-ink">{sl.weekday}</b>
                        )}
                        <Badge status={sl.status}>{sl.status}</Badge>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-muted">
                        {sl.teacher && go ? (
                          <button
                            type="button"
                            onClick={() => openTeacher(sl.teacher)}
                            className="min-w-0 truncate text-left text-brand-2 hover:text-brand hover:underline"
                          >
                            {sl.teacher}
                          </button>
                        ) : (
                          <span className="min-w-0 truncate">{sl.teacher || 'No teacher'}</span>
                        )}
                        <TimeTag t={sl.time} compact />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Relational Teacher View */}
        {table === 'teachers' && teacherSummary && (
          <div className="mt-5 space-y-3 rounded-xl border border-line bg-pale/60 p-3.5">
            <b className="block text-xs font-bold text-ink">Teaching Schedule</b>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg border border-line bg-white py-2">
                <b className="block font-display text-sm text-brand">
                  {teacherSummary.students.length}
                </b>
                <span className="text-[10px] text-muted">Students</span>
              </div>
              <div className="rounded-lg border border-line bg-white py-2">
                <b className="block font-display text-sm text-ink">{teacherSummary.slots.length}</b>
                <span className="text-[10px] text-muted">Weekly classes</span>
              </div>
              <div className="rounded-lg border border-line bg-white py-2">
                <b className="block font-display text-sm text-gold">
                  {teacherSummary.todaySessions.length}
                </b>
                <span className="text-[10px] text-muted">Today</span>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg border border-line bg-white py-2">
                <b className="block font-display text-sm text-brand">
                  {teacherSummary.conductedCount}
                </b>
                <span className="text-[10px] text-muted">Conducted (Payable)</span>
              </div>
              <div className="rounded-lg border border-line bg-white py-2">
                <b className="block font-display text-sm text-ink">
                  {teacherSummary.demosConducted}
                </b>
                <span className="text-[10px] text-muted">Demos (Unpaid)</span>
              </div>
              <div className="rounded-lg border border-line bg-white py-2">
                <b className="block font-display text-sm text-brand-2">
                  {teacherSummary.punctualityRate != null ? `${teacherSummary.punctualityRate}%` : '—'}
                </b>
                <span className="text-[10px] text-muted">Punctuality</span>
              </div>
            </div>
            {teacherSummary.students.length > 0 && (
              <div>
                <span className="mb-1.5 block text-[11px] font-semibold text-muted">
                  Assigned Students
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {teacherSummary.students.map((st) =>
                    go ? (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => openStudent(st.id || st.name)}
                        className="rounded-md border border-line bg-white px-2 py-1 text-[11px] font-medium text-brand-2 transition hover:border-brand/30 hover:bg-mint/40 hover:text-brand"
                      >
                        {st.name}
                      </button>
                    ) : (
                      <span
                        key={st.id}
                        className="rounded-md border border-line bg-white px-2 py-1 text-[11px] font-medium text-ink"
                      >
                        {st.name}
                      </span>
                    )
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Session Quick Marks */}
        {table === 'sessions' && onQuickSessionMark && (
          <div className="mt-5 space-y-2.5 rounded-xl border border-line bg-pale/60 p-3.5">
            <b className="block text-xs font-bold text-ink">Quick Attendance</b>
            {[
              ['studentMark', 'Student'],
              ['teacherMark', 'Teacher'],
            ].map(([key, label]) => (
              <div key={key} className="flex items-center justify-between gap-2">
                <span className="text-xs text-muted">{label}</span>
                <select
                  value={row[key] || ''}
                  onChange={(e) => onQuickSessionMark(row, key, e.target.value)}
                  className="h-8 rounded-lg border border-line bg-white px-2.5 text-xs font-medium text-ink outline-0"
                >
                  <option value="">Select mark</option>
                  {['Present', 'Absent', 'Excused'].map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        )}

        {/* Field List */}
        <div className="mt-5 divide-y divide-line">
          {cfg.fields.map(([key, label]) =>
            row[key] !== undefined && row[key] !== '' ? (
              <div key={key} className="py-2.5">
                <span className="block text-[11px] font-medium text-muted">{label}</span>
                <b className="mt-0.5 block break-words text-xs font-semibold text-ink">
                  {key === 'joined' || key === 'date' || key === 'created' || key === 'followup' || key === 'paymentDate' ? (
                    prettyDate(row[key])
                  ) : key === 'time' || key === 'end' ? (
                    <TimeTag t={row[key]} />
                  ) : key === 'fee' ? (
                    fmtFee(row[key])
                  ) : key === 'course' && go ? (
                    <button
                      type="button"
                      onClick={() => go('Courses', { course: row[key] })}
                      className="inline-flex items-center gap-1 text-left text-brand underline-offset-2 hover:underline"
                    >
                      <span>{row[key]}</span>
                      <ExternalLink size={11} className="shrink-0" />
                    </button>
                  ) : ['teacher', 'backup1', 'backup2', 'backup3'].includes(key) && table !== 'teachers' && go ? (
                    <button
                      type="button"
                      onClick={() => openTeacher(row[key])}
                      className="inline-flex items-center gap-1 text-left text-brand underline-offset-2 hover:underline"
                    >
                      <span>{row[key]}</span>
                      <ExternalLink size={11} className="shrink-0" />
                    </button>
                  ) : ['student', 'studentName'].includes(key) && table !== 'students' && go ? (
                    <button
                      type="button"
                      onClick={() => openStudent(row[key])}
                      className="inline-flex items-center gap-1 text-left text-brand underline-offset-2 hover:underline"
                    >
                      <span>{row[key]}</span>
                      <ExternalLink size={11} className="shrink-0" />
                    </button>
                  ) : key === 'relatedTo' && go ? (
                    <button
                      type="button"
                      onClick={() => openRelatedPerson(row[key])}
                      className="inline-flex items-center gap-1 text-left text-brand underline-offset-2 hover:underline"
                    >
                      <span>{row[key]}</span>
                      <ExternalLink size={11} className="shrink-0" />
                    </button>
                  ) : key === 'zoom' && table !== 'zoom' && go ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => openZoom(row[key])}
                        className="inline-flex items-center gap-1 text-left text-brand underline-offset-2 hover:underline"
                      >
                        <span>{row[key]}</span>
                        <ExternalLink size={11} className="shrink-0" />
                      </button>
                      <CopyChip value={row[key]} label="Copy" />
                    </div>
                  ) : ['contact', 'whatsapp'].includes(key) ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <CopyChip value={row[key]} />
                      {whatsappHref(row[key]) && (
                        <a
                          href={whatsappHref(row[key])}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-brand/25 bg-mint/60 px-2 py-0.5 text-[11px] font-semibold text-brand transition hover:bg-mint"
                        >
                          <MessageCircle size={11} /> WhatsApp
                        </a>
                      )}
                    </div>
                  ) : ['email', 'zoom', 'webAccount'].includes(key) ||
                    (table === 'zoom' && ['id', 'meeting'].includes(key)) ? (
                    <CopyChip value={row[key]} />
                  ) : key === 'paymentProof' && /^https?:\/\//i.test(String(row[key])) ? (
                    <a
                      href={row[key]}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-brand underline underline-offset-2"
                    >
                      {row.paymentProofLabel || 'Open payment proof'} <ExternalLink size={12} />
                    </a>
                  ) : typeof row[key] === 'boolean' ? (
                    row[key] ? 'Yes' : 'No'
                  ) : (
                    row[key]
                  )}
                </b>
              </div>
            ) : null
          )}
        </div>

        {linkedTasks.length > 0 && (
          <div className="mt-5 rounded-xl border border-line bg-pale/50 p-3">
            <b className="block text-xs font-bold text-ink">Open linked tasks ({linkedTasks.length})</b>
            <div className="mt-2 space-y-1.5">
              {linkedTasks.map((tk) =>
                go ? (
                  <button
                    key={tk.id}
                    type="button"
                    onClick={() => openTask(tk)}
                    className="flex w-full items-center justify-between gap-2 rounded-lg border border-line bg-white px-2.5 py-1.5 text-left text-[11px] transition hover:border-brand/30 hover:bg-mint/25"
                  >
                    <span className="truncate font-medium text-ink">{tk.title}</span>
                    <Badge status={tk.priority} className="px-1.5 py-0 text-[10px]">{tk.priority}</Badge>
                  </button>
                ) : (
                  <div key={tk.id} className="flex items-center justify-between gap-2 rounded-lg border border-line bg-white px-2.5 py-1.5 text-[11px]">
                    <span className="truncate font-medium text-ink">{tk.title}</span>
                    <Badge status={tk.priority} className="px-1.5 py-0 text-[10px]">{tk.priority}</Badge>
                  </div>
                )
              )}
            </div>
          </div>
        )}

        {/* Demo Backup Sequence + Enroll Action */}
        {table === 'demos' && (
          <div className="mt-5 space-y-3 rounded-xl border border-line bg-pale/60 p-3.5">
            <div>
              <b className="block text-xs font-bold text-ink">Teacher backup sequence</b>
              <p className="mt-0.5 text-[11px] text-muted">
                Contact the next backup only if the previous teacher cannot take the demo.
              </p>
            </div>
            <div className="divide-y divide-line">
              {[1, 2, 3].map((n) => (
                <div key={n} className="flex items-center gap-2.5 py-2">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-mint text-[11px] font-bold text-brand">
                    {n}
                  </span>
                  <div className="min-w-0 flex-1">
                    <b className="block truncate text-xs font-semibold text-ink">
                      {row[`backup${n}`] || `Teacher ${n} not assigned`}
                    </b>
                    <small className="block text-[11px] text-muted">
                      {row[`response${n}`] || 'Awaiting response'}
                    </small>
                  </div>
                  {row[`response${n}`] === 'Confirmed' && (
                    <Check size={15} className="shrink-0 text-brand" />
                  )}
                </div>
              ))}
            </div>
            {row.enrollment !== 'Enrolled' ? (
              <div className="space-y-2">
                {onEnrollFromDemo && (
                  <Button
                    variant="primary"
                    className="w-full"
                    onClick={() => onEnrollFromDemo(row)}
                  >
                    <GraduationCap size={15} /> Enroll Student
                  </Button>
                )}
                {row.enrollment !== 'Follow-up' &&
                  !['Cancelled', 'Not joining'].includes(row.status) &&
                  onMoveToFollowUp && (
                    <Button
                      variant="secondary"
                      className="w-full"
                      onClick={() => onMoveToFollowUp({ demoId: row.id, name: row.name })}
                    >
                      <PhoneCall size={15} /> Move to Follow-ups
                    </Button>
                  )}
                {row.enrollment === 'Follow-up' && go && (
                  <Button
                    variant="secondary"
                    className="w-full"
                    onClick={() => go('Follow-ups')}
                  >
                    <PhoneCall size={15} /> Open Follow-ups
                  </Button>
                )}
                {matchedDemoStudent && go && (
                  <Button
                    variant="soft"
                    className="w-full"
                    onClick={() => go('Students', { selected: matchedDemoStudent })}
                  >
                    <ExternalLink size={14} /> Open Student Profile
                  </Button>
                )}
              </div>
            ) : (
              matchedDemoStudent &&
              go && (
                <Button
                  variant="soft"
                  className="w-full"
                  onClick={() => go('Students', { selected: matchedDemoStudent })}
                >
                  <ExternalLink size={14} /> Open Student Profile
                </Button>
              )
            )}
          </div>
        )}

        {/* Lead -> Book Demo Action */}
        {table === 'leads' && row.status !== 'Converted' && onConvertLeadToDemo && (
          <div className="mt-5">
            <Button
              variant="primary"
              className="w-full"
              onClick={() => onConvertLeadToDemo(row)}
            >
              <Video size={15} /> Book demo from this lead
            </Button>
          </div>
        )}

        {/* Remove staff access (never an admin or higher authority) */}
        {table === 'users' && onRemoveMember && canRemoveMember(member, row) && (
          <div className="mt-6 border-t border-line pt-4">
            <button
              type="button"
              onClick={() => onRemoveMember(row)}
              className="mx-auto flex items-center gap-1.5 text-xs font-semibold text-danger hover:underline"
            >
              <Trash2 size={14} /> Remove access
            </button>
          </div>
        )}

        {/* Delete with Confirmation */}
        {canDeleteThisRecord && (
        <div className="mt-6 border-t border-line pt-4">
          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="mx-auto flex items-center gap-1.5 text-xs font-semibold text-danger hover:underline"
            >
              <Trash2 size={14} /> Delete {cfg.singular}
            </button>
          ) : (
            <div className="rounded-xl border border-danger/25 bg-danger/5 p-3 text-center">
              <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-danger">
                <AlertTriangle size={14} /> Confirm delete?
              </div>
              <p className="mt-1 text-[11px] text-muted">
                {table === 'students'
                  ? 'Removes weekly classes and upcoming unmarked sessions (past attendance stays saved).'
                  : 'This permanently removes this item.'}
              </p>
              <div className="mt-2.5 flex justify-center gap-2">
                <Button size="sm" variant="secondary" onClick={() => setConfirmDelete(false)}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => {
                    setConfirmDelete(false);
                    onDelete(table, row);
                  }}
                >
                  Yes, delete
                </Button>
              </div>
            </div>
          )}
        </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sticky Sidebar Panel */}
      <aside className="sticky top-20 hidden h-[calc(100dvh-156px)] min-h-[320px] flex-col overflow-hidden rounded-xl border border-line bg-white shadow-[0_2px_12px_rgba(23,77,63,0.05)] xl:flex">
        {content}
      </aside>

      {/* Mobile / Tablet Slide-Over Drawer */}
      <SlideOverDrawer open onClose={onClose} breakpointClass="xl:hidden" lockOnlyBelowXl>
        {content}
      </SlideOverDrawer>
    </>
  );
}
