import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CalendarPlus,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  GraduationCap,
  MessageCircle,
  PhoneCall,
  Plus,
  Printer,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  Video,
  Wallet,
} from 'lucide-react';
import { FORM_SECTIONS, TABLES, WEEKDAYS, buildPaymentShareText, fmtMoneyWithPkr, normalize, prettyDate, todayISO, whatsappHref } from '../lib/constants.js';
import { buildDemoShareContent } from '../lib/demoShare.js';
import { buildTeacherInfoText } from '../lib/teacherMessages.js';
import { copyFormattedContent } from '../lib/richCopy.js';
import { buildQuickCopyText } from '../lib/quickCopyHub.js';
import { buildAttendanceDetailsMessage, buildRecordDetailsMessage, copyTextToClipboard } from '../lib/shareMessages.js';
import {
  checkTeacherAvailability,
  formatWeeklyHours,
  getTeacherWeeklyHours,
  getStudentMissingEnrollmentFields,
  getStudentSummary,
  getTeacherStudentsAndClasses,
  getTeacherSummary,
  isPaymentConfirmed,
} from '../lib/syncEngine.js';
import { printFeeReceipt, printPayoutSlip } from '../lib/printDocs.js';
import { Badge, Button, CopyChip, FeePlanCheckCard, FORM_SECTION_TONES, ModalShell, TimeTag } from './ui.jsx';
import { EntityHover } from './EntityHover.jsx';
import { usePermissions, canRemoveMember } from '../lib/permissions.js';

function formatClock(t) {
  const m = String(t || '').match(/^(\d{1,2}):(\d{2})/);
  if (!m) return t || '';
  const h = Number(m[1]) % 24;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return m[2] === '00' ? `${h12} ${suffix}` : `${h12}:${m[2]} ${suffix}`;
}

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
  onCopyRecord,
  recordPosition,
  onNavigateRecord,
}) {
  const { canEdit, canManageStaff, can, canEditTable, member } = usePermissions();
  const canModifyThisRecord = table === 'users' ? canManageStaff : (canEditTable ? canEditTable(table) : canEdit);
  const canDeleteThisRecord = table === 'users' ? canManageStaff : (can ? can('deleteRecords') : canEdit);
  const canFinance = can ? can('finance') : canEdit;
  const canAdmissions = can ? can('admissions') : canEdit;
  const canAttendancePerm = can ? can('attendance') : canEdit;
  const canTeachersPerm = can ? can('teachers') : canEdit;
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copiedPayment, setCopiedPayment] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [copiedDemoInfo, setCopiedDemoInfo] = useState(false);
  const [copiedTeacherInfo, setCopiedTeacherInfo] = useState(false);
  const [copiedAllDetails, setCopiedAllDetails] = useState(false);
  const [teacherDetailTab, setTeacherDetailTab] = useState('students');
  const [teacherStudentQuery, setTeacherStudentQuery] = useState('');
  const [teacherClassDay, setTeacherClassDay] = useState('All');
  const bodyScrollRef = useRef(null);

  const studentSummary = useMemo(
    () => (table === 'students' ? getStudentSummary(row, data) : null),
    [table, row, data]
  );
  const teacherSummary = useMemo(
    () => (table === 'teachers' ? getTeacherSummary(row, data) : null),
    [table, row, data]
  );
  const teacherStudentsAndClasses = useMemo(
    () => (table === 'teachers' ? getTeacherStudentsAndClasses(row, data) : null),
    [table, row, data]
  );
  const teacherStudents = teacherStudentsAndClasses?.students || [];
  const teacherSlots = teacherStudentsAndClasses?.slots || [];
  const teacherDemos = teacherStudentsAndClasses?.demos || [];
  const filteredTeacherStudents = useMemo(() => {
    const q = teacherStudentQuery.trim().toLowerCase();
    if (!q) return teacherStudents;
    return teacherStudents.filter((st) =>
      [st.name, st.course, st.status, st.payment, st.plan].some((v) =>
        String(v || '').toLowerCase().includes(q)
      )
    );
  }, [teacherStudents, teacherStudentQuery]);
  const filteredTeacherSlots = useMemo(
    () => (teacherClassDay === 'All' ? teacherSlots : teacherSlots.filter((sl) => sl.weekday === teacherClassDay)),
    [teacherSlots, teacherClassDay]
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

  // Same section order as the record form, so the detail view reads as
  // labelled groups (contact, payment, schedule…) instead of one long list.
  const fieldGroups = useMemo(() => {
    if (!row) return [];
    const tableCfg = TABLES[table];
    if (!tableCfg) return [];
    const visible = tableCfg.fields.filter(
      ([key]) => !(table === 'teachers' && key === 'id') && row[key] !== undefined && row[key] !== ''
    );
    const byKey = new Map(visible.map((f) => [f[0], f]));
    const used = new Set();
    const out = [];
    for (const def of FORM_SECTIONS[table] || []) {
      const fields = def.fields.map((k) => byKey.get(k)).filter(Boolean);
      fields.forEach((f) => used.add(f[0]));
      if (fields.length) out.push({ ...def, fields });
    }
    const rest = visible.filter((f) => !used.has(f[0]));
    if (rest.length) out.push({ key: 'more', title: 'More details', tone: 'slate', fields: rest });
    return out;
  }, [table, row]);

  useEffect(() => {
    setConfirmDelete(false);
    setTeacherStudentQuery('');
    setTeacherClassDay('All');
    setTeacherDetailTab('students');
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
  const copyAllDetails = async () => {
    let text = '';
    if (table === 'teachers') {
      text = buildQuickCopyText(data, row.name, 'full', todayISO(), can('students'));
    } else if (table === 'sessions') {
      text = buildAttendanceDetailsMessage(row, row.name || findStudent(row.student)?.name || row.student);
    } else {
      const allowedFields = Object.keys(row || {}).filter((key) => {
        if (key === 'course') return can('students');
        if (['plan', 'days', 'payment', 'paymentAmount', 'paymentDate', 'fee', 'currency', 'fxRateToPKR'].includes(key)) return canFinance;
        return true;
      });
      text = buildRecordDetailsMessage(row, { title: `${cfg?.singular || 'Record'} — ${displayName}`, includeFields: allowedFields });
    }
    const copied = await copyTextToClipboard(text);
    setCopiedAllDetails(copied);
    window.setTimeout(() => setCopiedAllDetails(false), 1600);
  };
  const handleCopyAllDetails = async () => {
    if (onCopyRecord) {
      await onCopyRecord();
      setCopiedAllDetails(true);
      window.setTimeout(() => setCopiedAllDetails(false), 1600);
      return;
    }
    await copyAllDetails();
  };

  const content = (
    <div className="flex min-h-0 flex-col">
      {/* Scrollable Body (ModalShell owns the scroll region) */}
      <div ref={bodyScrollRef} className="min-h-0 pb-2">
        {/* Identity */}
        <div className="text-center">
          <div className="mx-auto mb-3 grid size-12 place-items-center rounded-full bg-mint text-lg font-bold text-brand">
            {String(displayName || '?')[0]?.toUpperCase()}
          </div>
          <h2 className="font-display text-base font-bold text-ink">{displayName}</h2>
          <span className="mt-0.5 block text-xs text-muted">
            {table === 'teachers' ? cfg.singular : `${row.id} · ${cfg.singular}`}
          </span>
          <div className="mt-3 space-y-2">
            <div className="flex justify-center">
              <Badge status={row.status || 'Active'}>{row.status || 'Active'}</Badge>
            </div>

            {table === 'students' && row.status === 'Follow-up' && onConfirmPaymentAndEnroll && canFinance && (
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
              {canFinance && ['students', 'demos', 'leads'].includes(table) && (
                <Button
                  size="sm"
                  variant="secondary"
                  className="w-full"
                  onClick={async () => {
                    const text = buildPaymentShareText({
                      studentName: row.name,
                      plan: row.plan,
                      fee: row.fee,
                      currency: row.currency || '',
                      fxRateToPKR: row.fxRateToPKR || '',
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
              {table === 'students' && row.status === 'Enrolled' && !isPaymentConfirmed(row.payment) && onMoveToFollowUp && canAdmissions && (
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
                  Collect remaining fee balance: {fmtMoneyWithPkr(studentChecklist.partialPayment.balance, row)} (paid{' '}
                  {fmtMoneyWithPkr(studentChecklist.partialPayment.paidNum, row)} of{' '}
                  {fmtMoneyWithPkr(studentChecklist.partialPayment.feeNum, row)})
                </li>
              )}
              {studentChecklist.missingFields.map((field) => (
                <li key={field}>Record {field.toLowerCase()}</li>
              ))}
            </ul>
          </div>
        )}

        {canFinance && ['students', 'demos', 'intake'].includes(table) && (
          <FeePlanCheckCard record={row} className="mt-4" />
        )}

        {/* Student progress at a glance (derived live; nothing stored) */}
        {table === 'students' && studentSummary && (
          <div className="mt-5 rounded-xl border border-brand/20 bg-mint/50 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <b className="text-xs font-bold text-ink">Progress Snapshot</b>
              <div className="flex flex-wrap items-center gap-1.5">
                {studentSummary.attendanceRate !== null && (
                  <Badge status={studentSummary.attendanceRate >= 80 ? 'Present' : 'Pending'}>
                    Attendance {studentSummary.attendanceRate}%
                  </Badge>
                )}
                <Badge status={isPaymentConfirmed(row.payment) ? 'Present' : 'Pending'}>
                  Fee: {row.payment || 'Pending'}
                </Badge>
              </div>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
              <div className="rounded-lg border border-line bg-white py-2">
                <b className="block font-display text-sm text-ink">{studentSummary.markedTotal}</b>
                <span className="text-[10px] text-muted">Marked classes</span>
              </div>
              <div className="rounded-lg border border-line bg-white py-2">
                <b className="block font-display text-sm text-brand">{studentSummary.coverupCompletedCount || 0}</b>
                <span className="text-[10px] text-muted">Coverups done</span>
              </div>
              <div className="rounded-lg border border-line bg-white py-2">
                <b className="block font-display text-sm text-gold">{studentSummary.needsCoverupCount || 0}</b>
                <span className="text-[10px] text-muted">Needs coverup</span>
              </div>
              <div className="rounded-lg border border-line bg-white py-2">
                <b className="block font-display text-sm text-ink">{studentSummary.activeSlots?.length ?? studentSummary.slots?.length ?? 0}</b>
                <span className="text-[10px] text-muted">Weekly classes</span>
              </div>
            </div>
            {studentSummary.attendanceRate !== null && (
              <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-white">
                <div
                  className="h-full rounded-full bg-brand transition-all duration-500"
                  style={{ width: `${Math.min(100, studentSummary.attendanceRate)}%` }}
                />
              </div>
            )}
            <p className="mt-2 text-[11px] leading-relaxed text-muted">
              {[
                row.course ? `Course: ${row.course}` : '',
                row.teacher ? `Teacher: ${row.teacher}` : '',
                row.plan ? `Plan: ${row.plan}` : '',
                row.fee ? `Fee: ${fmtMoneyWithPkr(row.fee, row)}` : '',
              ]
                .filter(Boolean)
                .join(' · ') || 'Course, teacher and fee details are in the fields below.'}
            </p>
            {canFinance && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                <Button size="sm" variant="secondary" onClick={() => printFeeReceipt(row, { dateLabel: prettyDate(todayISO()) })}>
                  <Printer size={13} /> Print Fee Receipt
                </Button>
              </div>
            )}
          </div>
        )}
        {table === 'teachers' && canFinance && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                printPayoutSlip(
                  {
                    name: row.name,
                    status: row.status,
                    payableClasses: teacherSummary?.conductedCount ?? '',
                    demosConducted: teacherSummary?.demosConducted ?? '',
                    teacherPresent: teacherSummary?.teacherPresent ?? '',
                    teacherAbsent: teacherSummary?.teacherAbsent ?? '',
                    teacherExcused: teacherSummary?.teacherExcused ?? '',
                    punctualityRate: teacherSummary?.punctualityRate ?? '',
                  },
                  { periodLabel: 'Printed from teacher details' }
                )
              }
            >
              <Printer size={13} /> Print Payout Slip
            </Button>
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
                        {canAttendancePerm ? (
                          <button
                            type="button"
                            onClick={() => setModal({ type: 'record', table: 'slots', record: sl })}
                            className="min-w-0 break-words text-left font-semibold text-ink hover:text-brand hover:underline"
                            title="Edit weekly class"
                          >
                            {sl.weekday}
                          </button>
                        ) : (
                          <b className="min-w-0 break-words font-semibold text-ink">{sl.weekday}</b>
                        )}
                        <Badge status={sl.status}>{sl.status}</Badge>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-muted">
                        {sl.teacher && go ? (
                          <button
                            type="button"
                            onClick={() => openTeacher(sl.teacher)}
                            className="min-w-0 break-words text-left text-brand-2 hover:text-brand hover:underline"
                          >
                            {sl.teacher}
                          </button>
                        ) : (
                          <span className="min-w-0 break-words">{sl.teacher || 'No teacher'}</span>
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
            <div className="rounded-lg border border-line bg-white px-3 py-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <b className="text-[11px] font-bold text-ink">Weekly Working Hours (PKT)</b>
                {teacherSummary.teachingHoursLabel ? (
                  <span className="rounded bg-mint px-1.5 py-0.5 text-[10px] font-bold text-brand">Hours saved</span>
                ) : (
                  <span className="rounded bg-pale px-1.5 py-0.5 text-[10px] font-bold text-muted">Not set — flexible</span>
                )}
              </div>
              {teacherSummary.teachingHoursLabel ? (
                <div className="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2">
                  {WEEKDAYS.map((day) => {
                    const h = teacherSummary.teachingHours?.[day];
                    const label = !(day in (teacherSummary.teachingHours || {}))
                      ? 'Flexible'
                      : h === null
                        ? 'Off'
                        : `${formatClock(h.from)}–${formatClock(h.to)}`;
                    return (
                      <div key={day} className="flex items-center justify-between gap-2 rounded-md border border-line bg-pale/60 px-2 py-1 text-[11px]">
                        <span className="font-semibold text-ink">{day}</span>
                        <span className={h === null ? 'font-bold text-danger' : 'text-muted'}>{label}</span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                  No fixed hours saved yet. Bookings for this teacher are checked only against their existing classes and demos.
                </p>
              )}
              {canTeachersPerm && (
                <button
                  type="button"
                  onClick={() => setModal({ type: 'record', table: 'teachers', record: row })}
                  className="mt-2 text-[11px] font-semibold text-brand-2 hover:text-brand hover:underline"
                >
                  Edit weekly hours
                </button>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg border border-line bg-white py-2">
                <b className="block font-display text-sm text-brand">
                  {teacherStudents.length}
                </b>
                <span className="text-[10px] text-muted">Students</span>
              </div>
              <div className="rounded-lg border border-line bg-white py-2">
                <b className="block font-display text-sm text-ink">{teacherSlots.length}</b>
                <span className="text-[10px] text-muted">Weekly classes</span>
              </div>
              <div className="rounded-lg border border-line bg-white py-2">
                <b className="block font-display text-sm text-gold">
                  {teacherSummary.todaySessions.length}
                </b>
                <span className="text-[10px] text-muted">Today</span>
              </div>
            </div>
            <Button
              size="sm"
              variant="secondary"
              className="w-full"
              onClick={async () => {
                const text = buildTeacherInfoText(data, row.name, { includeCourses: can ? can('students') : canEdit });
                const ok = await copyFormattedContent(text);
                setCopiedTeacherInfo(ok);
                if (ok) setTimeout(() => setCopiedTeacherInfo(false), 1800);
              }}
            >
              {copiedTeacherInfo ? <Check size={13} /> : <Copy size={13} />}
              {copiedTeacherInfo ? 'Copied Teacher Info' : 'Copy Teacher Info & Weekly Classes'}
            </Button>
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
            <div className="grid grid-cols-3 gap-1 rounded-lg border border-line bg-pale p-0.5" role="tablist" aria-label="Teacher students and classes">
              {[
                ['students', `Students (${teacherStudents.length})`],
                ['classes', `Classes (${teacherSlots.length})`],
                ['demos', `Demos (${teacherDemos.length})`],
              ].map(([tabKey, label]) => (
                <button
                  key={tabKey}
                  type="button"
                  role="tab"
                  aria-selected={teacherDetailTab === tabKey}
                  onClick={() => setTeacherDetailTab(tabKey)}
                  className={`rounded-md px-2 py-1.5 text-[11px] font-semibold transition ${teacherDetailTab === tabKey ? 'bg-white text-brand shadow-xs' : 'text-muted hover:text-ink'}`}
                >
                  {label}
                </button>
              ))}
            </div>

            {teacherDetailTab === 'students' && (
              <div className="space-y-2">
                <div className="flex h-8 items-center gap-1.5 rounded-lg border border-line bg-white px-2.5">
                  <Search size={13} className="shrink-0 text-muted" />
                  <input
                    value={teacherStudentQuery}
                    onChange={(e) => setTeacherStudentQuery(e.target.value)}
                    placeholder="Search students…"
                    className="w-full border-0 bg-transparent text-xs text-ink outline-0 placeholder:text-muted"
                  />
                </div>
                {teacherStudents.length === 0 ? (
                  <p className="rounded-lg border border-line bg-white px-3 py-3 text-xs leading-relaxed text-muted">
                    No students assigned to this teacher yet. Students appear here automatically when they are enrolled with this teacher or have weekly classes with them.
                  </p>
                ) : filteredTeacherStudents.length === 0 ? (
                  <p className="rounded-lg border border-line bg-white px-3 py-3 text-xs text-muted">No assigned students match this search.</p>
                ) : (
                  <div className="space-y-1.5">
                    {filteredTeacherStudents.map((st) => {
                      const stSlots = teacherSlots.filter(
                        (sl) => (st.id && sl.studentId === st.id) || normalize(sl.studentName) === normalize(st.name)
                      );
                      const inner = (
                        <>
                          <span className="flex min-w-0 items-center gap-2">
                            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-mint text-[11px] font-bold text-brand">
                              {String(st.name || '?')[0]?.toUpperCase()}
                            </span>
                            <span className="min-w-0">
                              <b className="block break-words text-xs font-semibold text-ink">
                                <EntityHover kind="student" name={st.name} studentId={st.id} data={data} onOpen={openStudent}>
                                  {st.name}
                                </EntityHover>
                              </b>
                              <small className="block break-words text-[11px] text-muted">
                                {[st.course, st.plan, `${stSlots.length} weekly class${stSlots.length === 1 ? '' : 'es'}`].filter(Boolean).join(' · ')}
                              </small>
                            </span>
                          </span>
                          <span className="flex shrink-0 items-center gap-1">
                            {st.payment && <Badge status={st.payment} className="px-1.5 py-0 text-[10px]">{st.payment}</Badge>}
                            {st.status && st.status !== 'Enrolled' && <Badge status={st.status} className="px-1.5 py-0 text-[10px]">{st.status}</Badge>}
                            <ExternalLink size={12} className="text-muted" />
                          </span>
                        </>
                      );
                      return go ? (
                        <button
                          key={st.id || st.name}
                          type="button"
                          onClick={() => openStudent(st.id || st.name)}
                          className="flex w-full items-center justify-between gap-2 rounded-lg border border-line bg-white px-2.5 py-2 text-left transition hover:border-brand/30 hover:bg-mint/25"
                        >
                          {inner}
                        </button>
                      ) : (
                        <div key={st.id || st.name} className="flex items-center justify-between gap-2 rounded-lg border border-line bg-white px-2.5 py-2">
                          {inner}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {teacherDetailTab === 'classes' && (
              <div className="space-y-2" role="tabpanel" aria-label="Teacher weekly classes">
                <select
                  value={teacherClassDay}
                  onChange={(e) => setTeacherClassDay(e.target.value)}
                  className="h-8 w-full rounded-lg border border-line bg-white px-2.5 text-xs font-medium text-ink outline-0 focus:border-brand-2"
                  aria-label="Filter classes by day"
                >
                  <option value="All">All days</option>
                  {WEEKDAYS.map((day) => (
                    <option key={day} value={day}>{day}</option>
                  ))}
                </select>
                {teacherSlots.length === 0 ? (
                  <p className="rounded-lg border border-line bg-white px-3 py-3 text-xs leading-relaxed text-muted">
                    No weekly classes for this teacher yet. Classes appear here automatically from the weekly schedule.
                  </p>
                ) : filteredTeacherSlots.length === 0 ? (
                  <p className="rounded-lg border border-line bg-white px-3 py-3 text-xs text-muted">No classes on this day.</p>
                ) : (
                  <div className="space-y-1.5">
                    {filteredTeacherSlots.map((sl) => (
                      <div key={sl.id} className="rounded-lg border border-line bg-white px-2.5 py-2 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          {go ? (
                            <span className="min-w-0 break-words font-semibold text-ink">
                              <EntityHover kind="student" name={sl.studentDisplayName} studentId={sl.student?.id || sl.studentId} data={data} onOpen={openStudent}>
                                {sl.studentDisplayName}
                              </EntityHover>
                            </span>
                          ) : (
                            <b className="min-w-0 break-words font-semibold text-ink">{sl.studentDisplayName}</b>
                          )}
                          <Badge status={sl.status} className="px-1.5 py-0 text-[10px]">{sl.status || 'Active'}</Badge>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
                          <span className="min-w-0 break-words">
                            {[sl.weekday, sl.student?.course, sl.student?.plan].filter(Boolean).join(' · ')}
                          </span>
                          <TimeTag t={sl.time} compact />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {go && (
                  <button
                    type="button"
                    onClick={() => go('Schedule', { scheduleTab: 'Weekly' })}
                    className="w-full rounded-lg border border-line bg-white px-2.5 py-2 text-center text-[11px] font-semibold text-brand-2 transition hover:border-brand/30 hover:bg-mint/25 hover:text-brand"
                  >
                    Open full weekly schedule
                  </button>
                )}
              </div>
            )}

            {teacherDetailTab === 'demos' && (
              <div className="space-y-1.5" role="tabpanel" aria-label="Teacher upcoming demos">
                {teacherDemos.length === 0 ? (
                  <p className="rounded-lg border border-line bg-white px-3 py-3 text-xs leading-relaxed text-muted">
                    No upcoming demos assigned to this teacher.
                  </p>
                ) : (
                  teacherDemos.map((dm) => (
                    <div key={dm.id} className="rounded-lg border border-line bg-white px-2.5 py-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <b className="min-w-0 break-words font-semibold text-ink">
                          <EntityHover kind="demo" name={dm.name} demoId={dm.id} data={data} onOpen={(rec) => go && go('Demos', { selected: rec })}>
                            {dm.name || 'Demo student'}
                          </EntityHover>
                        </b>
                        <Badge status={dm.status} className="px-1.5 py-0 text-[10px]">{dm.status || 'Scheduled'}</Badge>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-muted">
                        <span>{prettyDate(dm.date)}</span>
                        <TimeTag t={dm.time} compact />
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}

        {/* Session Quick Marks */}
        {table === 'sessions' && onQuickSessionMark && canAttendancePerm && (
          <div className="mt-5 space-y-2.5 rounded-xl border border-line bg-pale/60 p-3.5">
            <b className="block text-xs font-bold text-ink">Quick Attendance</b>
            {row.reviewed && (
              <p className="text-[11px] font-medium text-gold">
                Confirmed attendance is locked. Reopen it from Attendance before changing marks.
              </p>
            )}
            {[
              ['studentMark', 'Student'],
              ['teacherMark', 'Teacher'],
            ].map(([key, label]) => (
              <div key={key} className="flex items-center justify-between gap-2">
                <span className="text-xs text-muted">{label}</span>
                <select
                  value={row[key] || ''}
                  disabled={Boolean(row.reviewed)}
                  onChange={(e) => onQuickSessionMark(row, key, e.target.value)}
                  className="h-8 rounded-lg border border-line bg-white px-2.5 text-xs font-medium text-ink outline-0 disabled:cursor-not-allowed disabled:opacity-60"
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

        {table === 'sessions' && Array.isArray(row.attendanceLog) && row.attendanceLog.length > 0 && (
          <div className="mt-3 rounded-xl border border-line bg-white p-3.5">
            <b className="block text-xs font-bold text-ink">Attendance history</b>
            <div className="mt-1.5 space-y-1">
              {row.attendanceLog
                .slice(-6)
                .reverse()
                .map((entry, idx) => (
                  <p key={`${entry.at}-${idx}`} className="break-words text-[11px] text-muted">
                    <b className="text-ink">{entry.by}</b>
                    {entry.at ? ` · ${new Date(entry.at).toLocaleString()}` : ''} · {entry.changes}
                  </p>
                ))}
            </div>
          </div>
        )}

        {/* Field List — grouped in the same sections as the record form */}
        <div className="mt-5 space-y-3">
          {fieldGroups.map((group) => {
            const tone = FORM_SECTION_TONES[group.tone] || FORM_SECTION_TONES.brand;
            return (
              <div key={group.key} className="overflow-hidden rounded-xl border border-line bg-white">
                <div className={`flex flex-wrap items-center gap-2 border-b border-line px-3 py-2 ${tone.box}`}>
                  <span className={`size-1.5 shrink-0 rounded-full ${tone.title.replace('text-', 'bg-')}`} />
                  <b className={`text-[11px] font-bold uppercase tracking-wide ${tone.title}`}>{group.title}</b>
                  <span className="text-[10px] font-semibold text-muted">{group.fields.length}</span>
                </div>
                <div className="divide-y divide-line px-3">
                  {group.fields.map(([key, label]) => (
                    <div key={key} className="py-2.5">
                      <span className="block text-[11px] font-medium text-muted">{label}</span>
                      <b className="mt-0.5 block break-words text-xs font-semibold text-ink">
                        {key === 'joined' || key === 'date' || key === 'created' || key === 'followup' || key === 'paymentDate' ? (
                          prettyDate(row[key])
                        ) : key === 'time' || key === 'end' ? (
                          <TimeTag t={row[key]} />
                        ) : key === 'fee' || key === 'paymentAmount' ? (
                          fmtMoneyWithPkr(row[key], row)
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
                          <span className="inline-flex items-center gap-1 text-left">
                            <EntityHover kind="teacher" name={row[key]} data={data} onOpen={openTeacher}>
                              {row[key]}
                            </EntityHover>
                            <ExternalLink size={11} className="shrink-0 text-muted" />
                          </span>
                        ) : ['student', 'studentName'].includes(key) && table !== 'students' && go ? (
                          <span className="inline-flex items-center gap-1 text-left">
                            <EntityHover kind="student" name={row[key]} data={data} onOpen={openStudent}>
                              {row[key]}
                            </EntityHover>
                            <ExternalLink size={11} className="shrink-0 text-muted" />
                          </span>
                        ) : key === 'relatedTo' && go ? (
                          <span className="inline-flex items-center gap-1 text-left">
                            <EntityHover kind="student" name={row[key]} data={data} onOpen={openRelatedPerson}>
                              {row[key]}
                            </EntityHover>
                            <ExternalLink size={11} className="shrink-0 text-muted" />
                          </span>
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
                            {row.paymentProofLabel || 'Open payment link'} <ExternalLink size={12} />
                          </a>
                        ) : typeof row[key] === 'boolean' ? (
                          row[key] ? 'Yes' : 'No'
                        ) : (
                          row[key]
                        )}
                      </b>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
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
                    <span className="min-w-0 flex-1 break-words font-medium text-ink">{tk.title}</span>
                    <Badge status={tk.priority} className="shrink-0 px-1.5 py-0 text-[10px]">{tk.priority}</Badge>
                  </button>
                ) : (
                  <div key={tk.id} className="flex items-center justify-between gap-2 rounded-lg border border-line bg-white px-2.5 py-1.5 text-[11px]">
                    <span className="min-w-0 flex-1 break-words font-medium text-ink">{tk.title}</span>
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
                    <b className="block break-words text-xs font-semibold text-ink">
                      {row[`backup${n}`] || `Teacher ${n} not assigned`}
                    </b>
                    <small className="block break-words text-[11px] text-muted">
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
    <ModalShell
      eyebrow="Details"
      title={displayName}
      sub={`${cfg.singular}${row.status ? ` · ${row.status}` : ''}`}
      onClose={onClose}
      maxWidth="max-w-[640px]"
      footer={
        <>
          <Button variant="secondary" onClick={handleCopyAllDetails}>
            {copiedAllDetails ? <Check size={14} /> : <Copy size={14} />} {copiedAllDetails ? 'Copied' : 'Copy all details'}
          </Button>
          {Number.isFinite(recordPosition?.index) && Number.isFinite(recordPosition?.total) && (
            <>
              <span className="mr-auto text-xs font-medium text-muted">
                {recordPosition.index + 1} of {recordPosition.total}
              </span>
              <Button
                variant="secondary"
                onClick={() => onNavigateRecord?.(-1)}
                disabled={!recordPosition.index}
                aria-label="Previous record"
              >
                <ChevronLeft size={14} /> Previous
              </Button>
              <Button
                variant="primary"
                onClick={() => onNavigateRecord?.(1)}
                disabled={recordPosition.index >= recordPosition.total - 1}
                aria-label="Next record"
              >
                Next <ChevronRight size={14} />
              </Button>
            </>
          )}
        </>
      }
    >
      {content}
    </ModalShell>
  );
}
