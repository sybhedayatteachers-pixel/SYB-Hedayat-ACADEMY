import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, GraduationCap, UserRound, Video } from 'lucide-react';
import { feePlanCheckText, moneySummaryParts, normalize, pktClock, prettyDate, todayISO } from '../lib/constants.js';
import { formatWeeklyHours, getStudentSummary, getTeacherWeeklyHours } from '../lib/syncEngine.js';
import { usePermissions } from '../lib/permissions.js';
import { Badge } from './ui.jsx';
import { buildQuickCopyText } from '../lib/quickCopyHub.js';
import { buildRecordDetailsMessage, copyTextToClipboard } from '../lib/shareMessages.js';

/**
 * Hover quick-preview + click-to-open modal behaviour for people records
 * (students, demos, teachers). Hovering a name shows a small floating card
 * with the key facts (age, course, teacher, timing, payment…) so the full
 * detail modal does not need to be opened for a quick glance. Clicking the
 * name opens the full detail modal through `onOpen` (falls back to plain
 * text / native title when no handler or match is available).
 *
 * Usage:
 *   <EntityHover kind="student" name={name} studentId={id} data={data} onOpen={...}>
 *     {name}
 *   </EntityHover>
 * `data` is the full academy dataset; the record is resolved live by
 * id/name so previews always show current values.
 */

const KIND_META = {
  student: { label: 'Student', icon: GraduationCap },
  demo: { label: 'Demo', icon: Video },
  teacher: { label: 'Teacher', icon: UserRound },
};

function findByIdOrName(list, idOrName) {
  if (!idOrName || !Array.isArray(list)) return null;
  const byId = list.find((r) => r && r.id === idOrName);
  if (byId) return byId;
  const q = normalize(idOrName);
  if (!q) return null;
  return list.find((r) => r && normalize(r.name || r.person || r.studentName) === q) || null;
}

export function resolveEntity(data, kind, idOrName) {
  if (!data || !kind) return null;
  if (kind === 'student') return findByIdOrName(data.students, idOrName);
  if (kind === 'demo') return findByIdOrName(data.demos, idOrName);
  if (kind === 'teacher') return findByIdOrName(data.teachers, idOrName);
  return null;
}

function ageText(rec) {
  if (!rec) return '';
  const raw = String(rec.age ?? '').trim();
  if (!raw) return '';
  return /year|yr|old/i.test(raw) ? raw : `${raw} years old`;
}

function timeText(t) {
  const p = pktClock(t);
  return p ? `${p} PKT` : '';
}

/** Short fact rows shown in the hover preview card. */
export function entityPreviewRows(kind, rec, data, { hideCommercial = false } = {}) {
  if (!rec) return [];
  const rows = [];
  const push = (label, value) => {
    const v = String(value ?? '').trim();
    if (v && v !== '—') rows.push({ label, value: v });
  };

  if (kind === 'teacher') {
    push('Subjects', rec.subjects);
    push('Languages', rec.languages);
    push('Age', ageText(rec));
    const hoursLabel = formatWeeklyHours(getTeacherWeeklyHours(rec));
    push('Working hours', hoursLabel);
    push('Contact', rec.whatsapp || rec.contact);
    push('Email', rec.email);
    push('Zoom', rec.zoom);
    const students = (data?.students || []).filter(
      (s) => normalize(s.teacher) === normalize(rec.name) && s.status === 'Enrolled'
    );
    const slots = (data?.slots || []).filter(
      (sl) => normalize(sl.teacher) === normalize(rec.name) && ['Active', 'Review'].includes(sl.status)
    );
    if (students.length || slots.length) {
      push('Students', `${students.length} enrolled · ${slots.length} weekly classes`);
      if (!hideCommercial && students.length) {
        push('Assigned students', students.map((student) => `${student.name}${student.course ? ` (${student.course})` : ''}`).join(', '));
      }
      if (slots.length) {
        push('Weekly classes', slots.map((slot) => `${String(slot.weekday || '').slice(0, 3)} ${timeText(slot.time)} — ${slot.studentName || 'Student'}`).join('; '));
      }
    }
    return rows;
  }

  // student / demo share most fields
  push('Age', ageText(rec));
  // Read-only viewers never see course or payment/fee details in previews.
  if (!hideCommercial) push('Course', rec.course);
  push('Teacher', rec.teacher || rec.backup1);
  if (kind === 'demo') {
    push('Teacher 2', rec.backup2);
    push('Preference', rec.teacherPreference);
    push(
      'Demo',
      [rec.date ? prettyDate(rec.date) : '', timeText(rec.time)].filter(Boolean).join(' · ')
    );
  } else if (!hideCommercial) {
    push('Plan', [rec.plan, rec.days].filter(Boolean).join(' · '));
    push('Class time', timeText(rec.time));
    push('Joined', rec.joined ? prettyDate(rec.joined) : '');
  }
  if (kind === 'student') {
    const summary = getStudentSummary(rec, data);
    if (summary?.markedTotal) push('Attendance', `${summary.present} present · ${summary.absent} absent · ${summary.excused} excused`);
    if (summary?.pendingCount) push('Pending classes', summary.pendingCount);
  }
  push('Phone', rec.whatsapp || rec.contact);
  push('Email', rec.email);
  if (kind === 'student') push('Zoom', rec.zoom);
  if (!hideCommercial) {
    const money = moneySummaryParts(rec).join(' · ');
    push('Payment', rec.payment ? [rec.payment, money].filter(Boolean).join(' · ') : money);
    push('Plan check', feePlanCheckText(rec));
  }
  return rows;
}

export function EntityHover({
  kind,
  name,
  studentId,
  teacherId,
  demoId,
  data,
  onOpen,
  className = '',
  children,
  as = 'span',
  extraRows = [],
  copyTextOverride = '',
}) {
  const lookupKey = studentId || teacherId || demoId || name;
  const record = resolveEntity(data, kind, lookupKey);
  const displayName = String(name || record?.name || record?.person || '').trim();

  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0, flip: false });
  const anchorRef = useRef(null);
  const timerRef = useRef(null);
  const closeTimerRef = useRef(null);
  const { can, canEdit } = usePermissions();
  const canStudents = can ? can('students') : canEdit;
  const canFinanceHover = can ? can('finance') : canEdit;
  const hideCommercial = !canStudents || !canFinanceHover || !canEdit;

  const clearTimers = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    timerRef.current = null;
    closeTimerRef.current = null;
  };

  const place = useCallback(() => {
    const el = anchorRef.current;
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    const cardW = Math.min(360, window.innerWidth - 24);
    let left = rect.left;
    if (left + cardW > window.innerWidth - 12) left = Math.max(12, window.innerWidth - cardW - 12);
    const flip = rect.bottom + 330 > window.innerHeight;
    setPos({ top: flip ? rect.top : rect.bottom, left, flip });
  }, []);

  const scheduleOpen = () => {
    clearTimers();
    closeTimerRef.current = null;
    timerRef.current = setTimeout(() => {
      place();
      setOpen(true);
    }, 450);
  };

  const scheduleClose = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    closeTimerRef.current = setTimeout(() => setOpen(false), 180);
  };

  const cancelClose = () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = null;
  };

  useEffect(() => {
    if (!open) return undefined;
    const reposition = () => place();
    const hide = () => setOpen(false);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', reposition);
    return () => {
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', reposition);
    };
  }, [open, place]);

  useEffect(() => clearTimers, []);

  const Tag = as === 'button' ? 'button' : 'span';
  const meta = KIND_META[kind] || KIND_META.student;
  const Icon = meta.icon;
  const rows = [...entityPreviewRows(kind, record, data, { hideCommercial }), ...(Array.isArray(extraRows) ? extraRows.filter((row) => row?.value) : [])];
  const status = record?.status || (kind === 'demo' ? 'Scheduled' : '');
  const canOpen = Boolean(onOpen && record);
  const isTouchOnly = typeof window !== 'undefined' && window.matchMedia?.('(hover: none)').matches;

  const handleClick = (e) => {
    if (!canOpen) return;
    e.stopPropagation();
    clearTimers();
    setOpen(false);
    onOpen(record);
  };

  const handleCopy = async (e) => {
    e.stopPropagation();
    if (!record) return;
    const copyText = copyTextOverride || (kind === 'teacher'
      ? buildQuickCopyText(data, record.name, 'full', todayISO(), canStudents)
      : buildRecordDetailsMessage(record, {
          title: `${meta.label} — ${displayName}`,
          includeFields: Object.keys(record).filter((key) => {
            if (key === 'course') return canStudents;
            if (['plan', 'days', 'payment', 'paymentAmount', 'paymentDate', 'fee'].includes(key)) return !hideCommercial;
            return true;
          }),
        }));
    const ok = await copyTextToClipboard(copyText);
    setCopied(ok);
    window.setTimeout(() => setCopied(false), 1600);
  };

  if (!displayName) return null;
  if (!record && !canOpen) {
    return (
      <span className={`inline ${className}`} title={displayName}>
        {children ?? displayName}
      </span>
    );
  }

  return (
    <>
      <Tag
        ref={anchorRef}
        type={Tag === 'button' ? 'button' : undefined}
        className={`inline max-w-full ${canOpen ? 'cursor-pointer text-brand underline-offset-2 transition hover:text-brand-2 hover:underline' : ''} ${className}`}
        title={record ? undefined : displayName}
        aria-label={canOpen ? `Open ${meta.label.toLowerCase()} details for ${displayName}` : displayName}
        onMouseEnter={record && !isTouchOnly ? scheduleOpen : undefined}
        onMouseLeave={record && !isTouchOnly ? scheduleClose : undefined}
        onFocus={record ? scheduleOpen : undefined}
        onBlur={scheduleClose}
        onClick={canOpen ? handleClick : undefined}
      >
        {children ?? displayName}
      </Tag>
      {open &&
        record &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed z-[90] w-[360px] max-w-[calc(100vw-24px)] rounded-xl border border-line bg-white p-3 shadow-2xl"
            style={
              pos.flip
                ? { left: pos.left, bottom: `calc(100dvh - ${pos.top}px + 8px)` }
                : { left: pos.left, top: `${pos.top + 8}px` }
            }
            onMouseEnter={cancelClose}
            onMouseLeave={scheduleClose}
            role="dialog"
            aria-label={`${meta.label} quick details for ${displayName}`}
          >
            <div className="flex items-start gap-2.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-mint text-brand">
                <Icon size={16} />
              </span>
              <span className="min-w-0 flex-1">
                <b className="block break-words font-display text-sm font-bold text-ink">{displayName}</b>
                <span className="block text-[11px] text-muted">{meta.label}</span>
              </span>
              {status && (
                <Badge status={status} className="shrink-0 px-1.5 py-0 text-[10px]">
                  {status}
                </Badge>
              )}
            </div>
            {rows.length > 0 ? (
              <div className="mt-2.5 grid max-h-64 grid-cols-2 gap-x-4 gap-y-1.5 overflow-y-auto border-t border-line pt-2.5">
                {rows.map((r) => (
                  <div key={r.label} className="min-w-0 text-xs">
                    <span className="shrink-0 text-muted">{r.label}</span>
                    <span className="block min-w-0 break-words font-semibold text-ink">
                      {r.value}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-2.5 border-t border-line pt-2.5 text-xs text-muted">No extra details saved yet.</p>
            )}
            {canOpen && (
              <div className="mt-2.5 flex items-center justify-between gap-3 border-t border-line pt-2">
                <span className="text-[11px] font-medium text-muted">Click name for full details</span>
                <button type="button" onClick={handleCopy} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-pale px-2.5 text-xs font-semibold text-brand hover:bg-mint">
                  {copied ? <Check size={13} /> : <Copy size={13} />}
                  {copied ? 'Copied' : 'Copy details'}
                </button>
              </div>
            )}
            <span className="pointer-events-none absolute -left-px -right-px top-0 h-0.5 rounded-full bg-brand/70" />
          </div>,
          document.body
        )}
    </>
  );
}
