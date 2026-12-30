import React from 'react';
import { Lock } from 'lucide-react';
import { MARKS, isDue } from './helpers.js';

const COLUMN = {
  studentMark: {
    label: 'Student attendance',
    dot: 'bg-brand',
    ring: 'ring-brand/15',
  },
  teacherMark: {
    label: 'Teacher attendance',
    dot: 'bg-indigo-500',
    ring: 'ring-indigo-200/80',
  },
};

const VALUE_TONE = {
  Present: 'border-brand/30 bg-mint/70 text-brand',
  Absent: 'border-danger/30 bg-danger/5 text-danger',
  Excused: 'border-gold/30 bg-[#fdf4e4] text-gold',
};

const BUTTON_TONE = {
  Present: {
    active: 'border-brand/50 bg-mint text-brand',
    idle: 'border-brand/20 bg-white text-brand/60 hover:border-brand/50 hover:bg-mint/60 hover:text-brand',
  },
  Absent: {
    active: 'border-danger/50 bg-danger/10 text-danger',
    idle: 'border-danger/20 bg-white text-danger/60 hover:border-danger/50 hover:bg-danger/5 hover:text-danger',
  },
  Excused: {
    active: 'border-gold/50 bg-[#fdf4e4] text-gold',
    idle: 'border-gold/25 bg-white text-gold/70 hover:border-gold/50 hover:bg-[#fdf4e4] hover:text-gold',
  },
};

/**
 * The single attendance control used everywhere (day, overdue, coverups and
 * the student calendar).
 *
 * - Editable: a three-way Present / Absent / Excused segmented control.
 * - Locked (confirmed), not started, or no permission: a static pill with the
 *   current value instead, explaining why it cannot be changed.
 *
 * Module-level on purpose: defining it inside a parent render would remount it
 * on every render and drop focus/state while typing elsewhere.
 */
export function MarkButtons({
  session,
  field = 'studentMark',
  canMark = false,
  locked = false,
  notDue,
  paused = false,
  pausedMessage = '',
  onChange,
}) {
  const column = COLUMN[field] || COLUMN.studentMark;
  const value = session?.[field] || '';
  const notStarted = notDue === undefined ? !isDue(session) : Boolean(notDue);
  const isPaused = Boolean(paused) && !locked;
  const pauseTitle =
    pausedMessage ||
    'Monthly classes for this fee cycle are complete. Attendance is paused until the fee payment is recorded as Paid.';

  if (!canMark || locked || notStarted || isPaused) {
    return (
      <span
        title={
          locked
            ? 'Attendance is confirmed and locked. Reopen the confirmation to edit it.'
            : notStarted
              ? 'This class has not started yet.'
              : isPaused
                ? pauseTitle
                : undefined
        }
        aria-label={`${column.label}: ${value || 'Pending'}${
          locked ? ' (confirmed, locked)' : isPaused ? ' (paused for fee payment)' : ''
        }`}
        className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold ${
          isPaused
            ? 'border-gold/40 bg-[#fdf4e4] text-gold'
            : VALUE_TONE[value] || 'border-line bg-pale text-muted'
        }`}
      >
        {(locked || notStarted || isPaused) && <Lock size={11} />}
        <i aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ${column.dot}`} />
        {isPaused ? `${value || 'Pending'} · Paused` : value || 'Pending'}
      </span>
    );
  }

  return (
    <div
      role="group"
      aria-label={column.label}
      className={`inline-flex items-center gap-1 rounded-xl p-0.5 ring-1 ${column.ring}`}
    >
      <i aria-hidden="true" className={`ml-1 size-1.5 shrink-0 rounded-full ${column.dot}`} />
      {MARKS.map((mark) => {
        const active = value === mark;
        const tone = BUTTON_TONE[mark];
        return (
          <button
            key={mark}
            type="button"
            title={mark}
            aria-label={`Mark ${field === 'teacherMark' ? 'teacher' : 'student'} ${mark}`}
            aria-pressed={active}
            onClick={() => onChange?.(field, mark)}
            className={`h-8 w-8 rounded-lg border text-xs font-bold transition ${
              active ? tone.active : tone.idle
            }`}
          >
            {mark[0]}
          </button>
        );
      })}
    </div>
  );
}
