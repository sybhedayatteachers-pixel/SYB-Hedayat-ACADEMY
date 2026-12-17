import React from 'react';
import { CalendarDays, CheckSquare, GraduationCap, Repeat2, Video } from 'lucide-react';

// One visual language for every calendar/session item type across the app:
// Regular Class (teal), Demo (gold), Coverup (violet) and Event (brand green).
// Keep this file as the single source of colours, icons and labels.
export const KIND_META = {
  class: {
    label: 'Regular Class',
    icon: GraduationCap,
    dot: 'bg-brand-2',
    tag: 'border-brand-2/25 bg-[#edf2f2] text-brand-2',
    tile: 'bg-[#edf2f2] text-brand-2',
    accent: 'border-l-brand-2',
    bar: 'bg-brand-2',
  },
  demo: {
    label: 'Demo',
    icon: Video,
    dot: 'bg-gold',
    tag: 'border-gold/30 bg-[#f7f1e5] text-gold',
    tile: 'bg-[#f7f1e5] text-gold',
    accent: 'border-l-gold',
    bar: 'bg-gold',
  },
  coverup: {
    label: 'Coverup',
    icon: Repeat2,
    dot: 'bg-[#7a4fa3]',
    tag: 'border-[#7a4fa3]/25 bg-[#f4ecfa] text-[#7a4fa3]',
    tile: 'bg-[#f4ecfa] text-[#7a4fa3]',
    accent: 'border-l-[#7a4fa3]',
    bar: 'bg-[#7a4fa3]',
  },
  event: {
    label: 'Event',
    icon: CalendarDays,
    dot: 'bg-brand',
    tag: 'border-brand/25 bg-mint text-brand',
    tile: 'bg-mint text-brand',
    accent: 'border-l-brand',
    bar: 'bg-brand',
  },
  task: {
    label: 'Task',
    icon: CheckSquare,
    dot: 'bg-muted',
    tag: 'border-line bg-pale text-muted',
    tile: 'bg-pale text-muted',
    accent: 'border-l-muted',
    bar: 'bg-muted',
  },
};

export function itemKind(it) {
  if (it?.kind && KIND_META[it.kind]) return it.kind;
  const raw = String(it?.kind || it?.type || it?.category || it?.agendaType || '').toLowerCase();
  if (raw.includes('coverup')) return 'coverup';
  if (raw.includes('demo')) return 'demo';
  if (raw.includes('task')) return 'task';
  if (raw.includes('class') || raw.includes('session')) return 'class';
  if (raw.includes('event') || raw.includes('meeting')) return 'event';
  if (it?.layer === 'demos') return 'demo';
  if (it?.layer === 'tasks') return 'task';
  if (it?.layer === 'classes') return 'class';
  if (it?.layer === 'events') return 'event';
  return 'event';
}

export function kindMeta(it) {
  return KIND_META[itemKind(it)] || KIND_META.event;
}

export function itemColorClasses(item) {
  const kind = itemKind(item);
  if (kind === 'coverup') return 'border-[#7a4fa3]/25 bg-[#f4ecfa] text-[#7a4fa3]';
  if (kind === 'demo') return 'border-gold/30 bg-[#f7f1e5] text-gold';
  if (kind === 'class') return 'border-brand-2/25 bg-[#edf2f2] text-brand-2';
  if (kind === 'task') return 'border-line bg-pale text-muted';
  return 'border-brand/25 bg-mint/80 text-brand';
}

export function KindTag({ item, label, className = '' }) {
  const meta = kindMeta(item);
  return (
    <span
      className={`inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${meta.tag} ${className}`}
    >
      <span className={`size-1.5 shrink-0 rounded-full ${meta.dot}`} />
      <span className="break-words">{label || item?.badgeLabel || meta.label}</span>
    </span>
  );
}

export function KindIconTile({ item, size = 'md', className = '' }) {
  const meta = kindMeta(item);
  const Icon = meta.icon;
  const sizes = { sm: 'size-7', md: 'size-8', lg: 'size-9' };
  return (
    <span className={`grid shrink-0 place-items-center rounded-lg ${sizes[size] || sizes.md} ${meta.tile} ${className}`}>
      <Icon size={size === 'sm' ? 13 : size === 'lg' ? 16 : 14} />
    </span>
  );
}
