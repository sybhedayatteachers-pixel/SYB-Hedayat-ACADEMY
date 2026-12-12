import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Check, Copy, Undo2, X } from 'lucide-react';
import { gmtClock, pktClock, statusBadgeClass } from '../lib/constants.js';

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  children,
  ...props
}) {
  const variants = {
    primary: 'border border-brand bg-brand text-white shadow-xs hover:bg-brand-2',
    secondary: 'border border-line bg-white text-ink hover:border-brand/30 hover:bg-pale',
    soft: 'border border-brand/15 bg-mint text-brand hover:bg-mint/80',
    ghost: 'border border-transparent bg-transparent text-muted hover:bg-pale hover:text-ink',
    danger: 'border border-danger/25 bg-danger/10 text-danger hover:bg-danger/15',
  };
  const sizes = {
    sm: 'h-8 px-2.5 text-xs rounded-lg gap-1.5',
    md: 'h-9 px-3.5 text-xs rounded-lg gap-1.5',
    lg: 'h-10 px-4 text-sm rounded-xl gap-2',
  };
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center whitespace-nowrap font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${
        variants[variant] || variants.secondary
      } ${sizes[size] || sizes.md} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function Badge({ status, children, className = '' }) {
  const label = children ?? status ?? '—';
  return (
    <span
      className={`inline-flex max-w-max items-center whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClass(
        status || label
      )} ${className}`}
    >
      {label}
    </span>
  );
}

export function Card({ className = '', children }) {
  return (
    <section
      className={`rounded-xl border border-line bg-white shadow-[0_2px_12px_rgba(23,77,63,0.04)] ${className}`}
    >
      {children}
    </section>
  );
}

export function CardHeader({ title, sub, action, className = '' }) {
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3.5 sm:px-5 ${className}`}
    >
      <div className="min-w-0">
        <h2 className="font-display text-sm font-bold tracking-tight text-ink">{title}</h2>
        {sub && <p className="mt-0.5 text-xs text-muted">{sub}</p>}
      </div>
      {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
    </div>
  );
}

export function PageHeader({ eyebrow, title, sub, action }) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:mb-6 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && (
          <div className="text-[11px] font-bold uppercase tracking-widest text-muted">
            {eyebrow}
          </div>
        )}
        <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-ink sm:text-[26px]">
          {title}
        </h1>
        {sub && <p className="mt-1 text-xs leading-relaxed text-muted sm:text-[13px]">{sub}</p>}
      </div>
      {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
    </div>
  );
}

export function StatCard({ label, value, delta, icon: Icon, tint = 'mint', onClick }) {
  const tints = {
    mint: 'bg-mint text-brand',
    gold: 'bg-[#f8f1e6] text-gold',
    blue: 'bg-[#edf2f2] text-brand-2',
    rose: 'bg-danger/10 text-danger',
  };
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`flex flex-col rounded-xl border border-line bg-white p-3.5 text-left shadow-[0_2px_10px_rgba(23,77,63,0.04)] transition sm:p-4 ${
        onClick ? 'hover:border-brand/30 hover:shadow-sm' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted">{label}</span>
        {Icon && (
          <div className={`grid size-8 shrink-0 place-items-center rounded-lg ${tints[tint] || tints.mint}`}>
            <Icon size={17} />
          </div>
        )}
      </div>
      <b className="mt-2 font-display text-2xl font-extrabold leading-none tracking-tight text-ink sm:text-[28px]">
        {value}
      </b>
      <small className="mt-1.5 block truncate text-[11px] text-muted">{delta}</small>
    </Tag>
  );
}

export function TimeTag({ t, empty = '—', compact = false }) {
  const p = pktClock(t);
  if (!p) return <span className="text-muted">{empty}</span>;
  const g = gmtClock(t);
  return (
    <span className="inline-flex flex-col leading-tight">
      <span className="whitespace-nowrap font-medium text-ink">
        {p} <em className="text-[10px] not-italic text-muted">PKT</em>
      </span>
      {!compact && (
        <small className="whitespace-nowrap text-[10px] text-muted">
          {g.label} GMT{g.prevDay ? ' · prev day' : ''}
        </small>
      )}
    </span>
  );
}

export function EmptyState({ icon: Icon, title, sub, action }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      {Icon && (
        <div className="mb-3 grid size-11 place-items-center rounded-xl border border-line bg-pale text-muted">
          <Icon size={20} />
        </div>
      )}
      <b className="font-display text-sm font-bold text-ink">{title}</b>
      {sub && <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted">{sub}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

let bodyLockCount = 0;
let savedScrollY = 0;
let savedHtmlStyles = { overflow: '', overscrollBehavior: '' };
let savedBodyStyles = {
  overflow: '',
  position: '',
  top: '',
  left: '',
  right: '',
  width: '',
  overscrollBehavior: '',
};
let openModalCount = 0;

/**
 * Reference-counted mobile-safe body scroll lock. Locks both html and body with
 * fixed positioning so iOS/Android touch scrolling inside drawers or sidebars
 * never bleeds through to the page behind, restoring exact scroll position.
 */
export function useBodyScrollLock(active = true) {
  useEffect(() => {
    if (!active || typeof document === 'undefined' || typeof window === 'undefined') return undefined;
    const docEl = document.documentElement;
    const body = document.body;
    if (bodyLockCount === 0) {
      savedScrollY = window.scrollY || window.pageYOffset || 0;
      savedHtmlStyles = {
        overflow: docEl.style.overflow,
        overscrollBehavior: docEl.style.overscrollBehavior,
      };
      savedBodyStyles = {
        overflow: body.style.overflow,
        position: body.style.position,
        top: body.style.top,
        left: body.style.left,
        right: body.style.right,
        width: body.style.width,
        overscrollBehavior: body.style.overscrollBehavior,
      };
      docEl.style.overflow = 'hidden';
      docEl.style.overscrollBehavior = 'none';
      body.style.overflow = 'hidden';
      body.style.position = 'fixed';
      body.style.top = `-${savedScrollY}px`;
      body.style.left = '0';
      body.style.right = '0';
      body.style.width = '100%';
      body.style.overscrollBehavior = 'none';
    }
    bodyLockCount += 1;
    return () => {
      bodyLockCount = Math.max(0, bodyLockCount - 1);
      if (bodyLockCount === 0) {
        docEl.style.overflow = savedHtmlStyles.overflow;
        docEl.style.overscrollBehavior = savedHtmlStyles.overscrollBehavior;
        body.style.overflow = savedBodyStyles.overflow;
        body.style.position = savedBodyStyles.position;
        body.style.top = savedBodyStyles.top;
        body.style.left = savedBodyStyles.left;
        body.style.right = savedBodyStyles.right;
        body.style.width = savedBodyStyles.width;
        body.style.overscrollBehavior = savedBodyStyles.overscrollBehavior;
        window.scrollTo(0, savedScrollY);
      }
    };
  }, [active]);
}

export function ModalShell({ eyebrow, title, sub, onClose, maxWidth = 'max-w-[580px]', children, footer }) {
  useBodyScrollLock(true);

  useEffect(() => {
    openModalCount += 1;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      openModalCount = Math.max(0, openModalCount - 1);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex touch-none items-end justify-center overflow-hidden bg-ink/35 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onMouseDown={onClose}
    >
      <div
        className={`flex max-h-[92dvh] w-full ${maxWidth} flex-col overflow-hidden rounded-t-2xl border border-line bg-white shadow-2xl sm:max-h-[calc(100dvh-2rem)] sm:rounded-2xl`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5 sm:py-4">
          <div className="min-w-0">
            {eyebrow && (
              <span className="text-[10px] font-bold uppercase tracking-widest text-muted">
                {eyebrow}
              </span>
            )}
            <h2 className="mt-0.5 font-display text-lg font-bold tracking-tight text-ink">
              {title}
            </h2>
            {sub && <p className="mt-0.5 text-xs text-muted">{sub}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid size-8 shrink-0 place-items-center rounded-lg border-0 bg-transparent text-muted transition hover:bg-pale hover:text-ink"
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>
        <div className="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">{children}</div>
        {footer && (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line bg-pale/50 px-4 py-3 sm:px-5 sm:py-3.5">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Full-height viewport-bounded slide-over drawer. When `lockOnlyBelowXl` is
 * true, body scroll lock and Escape handling stay inactive at >= xl so a
 * desktop sticky side panel never blocks main page scrolling.
 */
export function SlideOverDrawer({
  open = true,
  onClose,
  breakpointClass = '',
  lockOnlyBelowXl = false,
  widthClass = 'max-w-[380px]',
  zIndexClass = 'z-40',
  children,
}) {
  const [isBelowXl, setIsBelowXl] = useState(() =>
    typeof window === 'undefined' ? true : !window.matchMedia('(min-width: 1280px)').matches
  );

  useEffect(() => {
    if (!lockOnlyBelowXl || typeof window === 'undefined') return undefined;
    const mq = window.matchMedia('(min-width: 1280px)');
    const update = () => setIsBelowXl(!mq.matches);
    update();
    if (mq.addEventListener) mq.addEventListener('change', update);
    else mq.addListener(update);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', update);
      else mq.removeListener(update);
    };
  }, [lockOnlyBelowXl]);

  const isOverlayActive = open && (!lockOnlyBelowXl || isBelowXl);
  useBodyScrollLock(isOverlayActive);

  useEffect(() => {
    if (!isOverlayActive) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && openModalCount === 0) onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOverlayActive, onClose]);

  if (!open) return null;

  return (
    <div
      className={`fixed inset-0 ${zIndexClass} flex touch-none justify-end overflow-hidden bg-ink/35 backdrop-blur-[1px] ${breakpointClass}`}
      onMouseDown={onClose}
    >
      <div
        className={`flex h-full max-h-[100dvh] w-full ${widthClass} flex-col overflow-hidden bg-white shadow-2xl`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}

export function CopyChip({ value, label, className = '' }) {
  const [copied, setCopied] = useState(false);
  const text = String(value || '').trim();
  if (!text) return <span className="text-muted">—</span>;
  const copy = (e) => {
    e.stopPropagation();
    navigator.clipboard?.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };
  return (
    <span className={`inline-flex max-w-full items-center gap-1.5 ${className}`}>
      <span className="truncate tabular-nums">{label || text}</span>
      <button
        type="button"
        onClick={copy}
        title={`Copy ${text}`}
        aria-label={`Copy ${text}`}
        className={`grid size-5 shrink-0 place-items-center rounded border transition ${
          copied
            ? 'border-brand/30 bg-mint text-brand'
            : 'border-transparent text-muted hover:border-line hover:bg-pale hover:text-brand'
        }`}
      >
        {copied ? <Check size={11} /> : <Copy size={11} />}
      </button>
    </span>
  );
}

export function SortControl({ options = [], sort, onChange, compact = false, className = '' }) {
  if (!options.length) return null;
  const activeDir = sort?.dir === 'desc' ? 'desc' : 'asc';
  const dirLabel =
    activeDir === 'asc'
      ? 'Sorted ascending — click to reverse'
      : 'Sorted descending — click to reverse';

  return (
    <div
      className={`inline-flex items-center overflow-hidden rounded-lg border border-line bg-white text-ink ${
        compact ? 'h-7' : 'h-8'
      } ${className}`}
    >
      <ArrowUpDown
        size={compact ? 12 : 13}
        className="ml-2 shrink-0 text-muted"
        aria-hidden="true"
      />
      <select
        aria-label="Sort by"
        value={sort?.key || ''}
        onChange={(e) => {
          const nextKey = e.target.value;
          const opt = options.find((o) => o.key === nextKey);
          onChange?.({ key: nextKey, dir: opt?.defaultDir || 'asc' });
        }}
        className={`h-full cursor-pointer border-0 bg-transparent pl-1.5 pr-2 font-medium text-ink outline-0 ${
          compact ? 'text-[11px]' : 'text-xs'
        }`}
      >
        {options.map((opt) => (
          <option key={opt.key} value={opt.key}>
            {opt.label}
          </option>
        ))}
      </select>
      <button
        type="button"
        title={dirLabel}
        aria-label={dirLabel}
        onClick={() =>
          onChange?.({
            key: sort?.key || options[0]?.key || '',
            dir: activeDir === 'asc' ? 'desc' : 'asc',
          })
        }
        className={`grid h-full shrink-0 place-items-center border-l border-line text-brand transition hover:bg-mint/60 ${
          compact ? 'w-6' : 'w-7'
        }`}
      >
        {activeDir === 'asc' ? (
          <ArrowUp size={compact ? 12 : 13} />
        ) : (
          <ArrowDown size={compact ? 12 : 13} />
        )}
      </button>
    </div>
  );
}

export function SortableTh({
  label,
  sortKey,
  sort,
  onSort,
  defaultDir = 'asc',
  align = 'left',
  className = '',
}) {
  const active = sort?.key === sortKey;
  const ariaSort = active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none';

  return (
    <th aria-sort={ariaSort} className={`whitespace-nowrap ${className}`}>
      <button
        type="button"
        onClick={() => onSort?.(sortKey, defaultDir)}
        className={`group inline-flex items-center gap-1 uppercase tracking-wider transition hover:text-brand ${
          active ? 'text-brand' : ''
        } ${align === 'right' ? 'justify-end' : ''}`}
      >
        <span>{label}</span>
        {active ? (
          sort.dir === 'asc' ? (
            <ArrowUp size={12} className="shrink-0 text-brand" />
          ) : (
            <ArrowDown size={12} className="shrink-0 text-brand" />
          )
        ) : (
          <ArrowUpDown size={11} className="shrink-0 opacity-40 transition group-hover:opacity-80" />
        )}
      </button>
    </th>
  );
}

export function Toast({ message, onUndo, undoLabel = 'Undo', onDismiss }) {
  if (!message) return null;
  return (
    <div className="fixed bottom-[4.5rem] left-1/2 z-[80] flex max-w-[calc(100vw-24px)] -translate-x-1/2 items-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-xs font-medium text-white shadow-lg lg:bottom-5">
      <Check size={15} className="shrink-0 text-mint" />
      <span className="truncate">{message}</span>
      {onUndo && (
        <button
          type="button"
          onClick={onUndo}
          className="ml-1 inline-flex shrink-0 items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-white/25"
        >
          <Undo2 size={12} />
          {undoLabel}
        </button>
      )}
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="grid size-5 shrink-0 place-items-center rounded text-white/75 transition hover:bg-white/15 hover:text-white"
          aria-label="Dismiss notification"
        >
          <X size={12} />
        </button>
      )}
    </div>
  );
}
