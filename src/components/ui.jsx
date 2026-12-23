import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, AlertTriangle, Check, Copy, ExternalLink, Eye, Info, LoaderCircle, Undo2, X } from 'lucide-react';
import {
  gmtClock,
  getFeePlanCheck,
  getPaymentLink,
  fmtMoney,
  fmtMoneyWithPkr,
  parseMoneyAmount,
  pktClock,
  prettyDate,
  statusBadgeClass,
} from '../lib/constants.js';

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
    sm: 'min-h-8 px-2.5 py-1.5 text-xs rounded-lg gap-1.5 leading-snug',
    md: 'min-h-9 px-3.5 py-2 text-xs rounded-lg gap-1.5 leading-snug',
    lg: 'min-h-10 px-4 py-2 text-sm rounded-xl gap-2 leading-snug',
  };
  return (
    <button
      type="button"
      className={`inline-flex max-w-full items-center justify-center whitespace-normal break-words text-center font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-45 ${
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
      className={`inline-flex max-w-full items-center break-words rounded-md px-2 py-0.5 text-left text-[11px] font-semibold leading-snug ${statusBadgeClass(
        status || label
      )} ${className}`}
    >
      {label}
    </span>
  );
}

// ---------------------------------------------------------------------------
// FormSection: a labelled, colour-coded group of fields for every form.
// Each section gets its own accent so a form reads as "payment is amber,
// schedule is violet, contact is sky…" instead of one long unlabelled list.
// ---------------------------------------------------------------------------
export const FORM_SECTION_TONES = {
  brand: {
    box: 'border-brand/20 bg-mint/25',
    title: 'text-brand',
    icon: 'bg-brand text-white',
    count: 'border-brand/20 bg-white/80 text-brand',
  },
  teal: {
    box: 'border-teal-200 bg-teal-50/60',
    title: 'text-teal-800',
    icon: 'bg-teal-600 text-white',
    count: 'border-teal-200 bg-white/80 text-teal-700',
  },
  sky: {
    box: 'border-sky-200 bg-sky-50/60',
    title: 'text-sky-800',
    icon: 'bg-sky-600 text-white',
    count: 'border-sky-200 bg-white/80 text-sky-700',
  },
  indigo: {
    box: 'border-indigo-200 bg-indigo-50/50',
    title: 'text-indigo-800',
    icon: 'bg-indigo-600 text-white',
    count: 'border-indigo-200 bg-white/80 text-indigo-700',
  },
  violet: {
    box: 'border-violet-200 bg-violet-50/50',
    title: 'text-violet-800',
    icon: 'bg-violet-600 text-white',
    count: 'border-violet-200 bg-white/80 text-violet-700',
  },
  amber: {
    box: 'border-amber-300/70 bg-amber-50/60',
    title: 'text-amber-800',
    icon: 'bg-amber-500 text-white',
    count: 'border-amber-300 bg-white/80 text-amber-700',
  },
  rose: {
    box: 'border-rose-200 bg-rose-50/50',
    title: 'text-rose-800',
    icon: 'bg-rose-500 text-white',
    count: 'border-rose-200 bg-white/80 text-rose-700',
  },
  emerald: {
    box: 'border-emerald-200 bg-emerald-50/50',
    title: 'text-emerald-800',
    icon: 'bg-emerald-600 text-white',
    count: 'border-emerald-200 bg-white/80 text-emerald-700',
  },
  slate: {
    box: 'border-slate-200 bg-slate-50/70',
    title: 'text-slate-700',
    icon: 'bg-slate-500 text-white',
    count: 'border-slate-200 bg-white/80 text-slate-600',
  },
};

export function FormSection({ title, desc, tone = 'brand', icon: Icon, count, className = '', children }) {
  const t = FORM_SECTION_TONES[tone] || FORM_SECTION_TONES.brand;
  return (
    <section className={`min-w-0 rounded-xl border ${t.box} p-3.5 ${className}`}>
      <header className="flex flex-wrap items-center gap-2">
        {Icon && (
          <span className={`grid size-7 shrink-0 place-items-center rounded-lg ${t.icon}`}>
            <Icon size={14} />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h3 className={`break-words font-display text-xs font-bold tracking-tight ${t.title}`}>{title}</h3>
          {desc && <p className="mt-0.5 break-words text-[11px] leading-snug text-muted">{desc}</p>}
        </div>
        {count != null && (
          <span className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${t.count}`}>{count}</span>
        )}
      </header>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">{children}</div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Fee-plan check badges
// ---------------------------------------------------------------------------
export const FEE_CHECK_TONES = {
  exact: 'border-brand/20 bg-mint text-brand',
  discount: 'border-amber-300 bg-amber-50 text-amber-800',
  'heavy-discount': 'border-rose-300 bg-rose-50 text-rose-700',
  above: 'border-sky-300 bg-sky-50 text-sky-800',
  foreign: 'border-violet-300 bg-violet-50 text-violet-700',
};

export function FeePlanBadge({ record, showExact = false, className = '', onClick }) {
  const check = getFeePlanCheck(record);
  if (!check) return null;
  // Exact PKR fees stay quiet in lists, but a "2-day fee with 5 class days"
  // case must still be visible because that is a hidden discount, and a
  // foreign fee always shows so its currency stays visible at a glance.
  if (check.status === 'exact' && !showExact && !(check.daysMismatch > 0) && check.currency === 'PKR') {
    return null;
  }
  const title = [
    `Plan: ${record.plan || `${check.planDays} days a week`}`,
    `Standard ${check.standardFeeFormatted} for ${check.compareDays} days a week`,
    `Saved fee: ${fmtMoney(record.fee || record.paymentAmount, record)}`,
    check.status !== 'foreign' ? `Difference: ${check.label}` : check.detail,
    check.scheduledDays
      ? `${check.scheduledDays} class day${check.scheduledDays === 1 ? '' : 's'} set${
          check.scheduledUnits && check.scheduledUnits !== check.scheduledDays
            ? ` (${check.scheduledUnits} classes)`
            : ''
        }`
      : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const badge = (
    <span
      title={title}
      className={`inline-flex max-w-full flex-wrap items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-bold leading-snug ${
        FEE_CHECK_TONES[check.status] || FEE_CHECK_TONES.exact
      } ${className}`}
    >
      <span className="opacity-80">{check.compareDays}d</span>
      <span className="min-w-0 break-words">{check.label}</span>
      {check.currency !== 'PKR' && (
        <span className="rounded bg-white/70 px-1" title={`Fee is in ${check.currency}`}>
          {check.currency}
        </span>
      )}
      {check.daysMismatch > 0 && (
        <span className="rounded bg-white/70 px-1" title={`${check.scheduledUnits} classes are set but the plan is ${check.planDays} days a week`}>
          +{check.daysMismatch}d
        </span>
      )}
    </span>
  );
  // In lists the badge opens the Fee info modal (clicking a row would open the
  // whole record instead, so the badge stops the click from bubbling).
  if (onClick) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClick(record);
        }}
        title={`${title} · Open fee info`}
        aria-label={`Fee info: ${title}`}
        className="inline-flex max-w-full rounded-md text-left transition hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
      >
        {badge}
      </button>
    );
  }
  return badge;
}

export function FeePlanCheckCard({ record, className = '' }) {
  const check = getFeePlanCheck(record);
  if (!check) return null;
  const rows = [
    ['Plan', record.plan || (check.planDays ? `${check.planDays} days a week` : 'Not set')],
    [
      'Standard fee',
      `${check.standardFeeFormatted} for ${check.planLabel}${check.foreignPlan ? ` (${check.currency} plan)` : ''}`,
    ],
    ['Saved fee', fmtMoneyWithPkr(record.fee || record.paymentAmount, record)],
  ];
  if (check.status === 'foreign') {
    rows.push(['Comparison', check.detail]);
  } else {
    rows.push([
      'Difference',
      check.status === 'exact'
        ? 'Matches the standard plan fee'
        : check.status === 'above'
          ? `${check.gapFormatted} above the plan fee`
          : `${check.gapFormatted} below the plan fee (${check.gapPct}% discount)`,
    ]);
  }
  if (check.feePkr != null && check.currency !== 'PKR') {
    rows.push(['PKR equivalent', `${fmtMoney(check.feePkr, 'PKR')} at the saved exchange rate`]);
  }
  if (check.scheduledDays) {
    rows.push([
      'Class days',
      `${check.scheduledDays} day${check.scheduledDays === 1 ? '' : 's'} set${
        check.planDays && check.scheduledDays !== check.planDays ? ` · plan says ${check.planDays}` : ''
      }`,
    ]);
  }
  const tone = FEE_CHECK_TONES[check.status] || FEE_CHECK_TONES.exact;
  return (
    <div className={`rounded-xl border p-3 ${tone} ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <b className="font-display text-xs font-bold">Fee plan check</b>
        <span className="text-[11px] font-bold">{check.label}</span>
      </div>
      <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 text-[11px] sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label} className="flex min-w-0 flex-wrap gap-1">
            <dt className="font-semibold opacity-75">{label}:</dt>
            <dd className="min-w-0 break-words font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      {check.status !== 'exact' && check.status !== 'foreign' && check.gap > 0 && (
        <p className="mt-1.5 text-[11px] font-semibold">
          This student pays less than the standard fee for their plan{check.daysMismatch > 0 ? ' while having more class days scheduled' : ''} — review the agreed discount.
        </p>
      )}
    </div>
  );
}

// Full fee breakdown for one record, opened from the fee-plan badge in lists:
// payment status, agreed fee, paid amount, remaining balance, plan comparison
// and the saved payment screenshot link. Keeping it in a modal means the tiny
// table badge never has to squeeze all of this into one cell.
export function FeeInfoModal({ record, onClose, onOpenRecord, onOpenScreenshot }) {
  if (!record) return null;
  const check = getFeePlanCheck(record);
  const paymentLink = getPaymentLink(record);
  const name =
    record.name || record.studentName || record.title || record.person || record.id || 'Record';
  const feeNum = parseMoneyAmount(record.fee).numeric;
  const paidNum = parseMoneyAmount(record.paymentAmount).numeric;
  const balance =
    feeNum != null && paidNum != null ? Math.round((feeNum - paidNum) * 100) / 100 : null;
  const days = Array.isArray(record.days) ? record.days.join(', ') : record.days;
  const rows = [
    ['Monthly fee', record.fee ? fmtMoneyWithPkr(record.fee, record) : 'Not set'],
    ['Amount paid', record.paymentAmount ? fmtMoneyWithPkr(record.paymentAmount, record) : 'Not recorded'],
    ...(balance != null && balance > 0 ? [['Balance due', fmtMoneyWithPkr(balance, record)]] : []),
    ...(balance != null && balance < 0
      ? [['Overpaid', fmtMoneyWithPkr(Math.abs(balance), record)]]
      : []),
    ['Plan', record.plan || 'Not selected'],
    ['Class days', days || 'Not set'],
    ['Payment date', record.paymentDate ? prettyDate(record.paymentDate) : 'Not recorded'],
    ['Follow-up', record.followup ? prettyDate(record.followup) : 'Not set'],
  ];
  return (
    <ModalShell
      eyebrow="FEES"
      title={`Fee info — ${name}`}
      sub="Saved fee, paid amount and plan comparison for this record."
      onClose={onClose}
      maxWidth="max-w-[480px]"
      footer={
        <>
          {onOpenRecord && (
            <Button variant="secondary" onClick={onOpenRecord}>
              <ExternalLink size={13} /> Open full record
            </Button>
          )}
          <Button variant="primary" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge status={record.payment || 'Pending'}>{record.payment || 'Pending'}</Badge>
          {record.fee ? (
            <b className="min-w-0 break-words text-sm font-bold text-ink">
              {fmtMoneyWithPkr(record.fee, record)}
            </b>
          ) : null}
          {record.plan ? (
            <span className="break-words text-[11px] font-medium text-muted">{record.plan}</span>
          ) : null}
        </div>
        <dl className="grid grid-cols-1 gap-2 rounded-xl border border-line bg-pale/40 p-3 text-xs sm:grid-cols-2">
          {rows.map(([label, value]) => (
            <div key={label} className="flex min-w-0 flex-wrap gap-1">
              <dt className="font-semibold text-muted">{label}:</dt>
              <dd className="min-w-0 break-words font-medium text-ink">{value}</dd>
            </div>
          ))}
        </dl>
        {check && <FeePlanCheckCard record={record} />}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand/20 bg-mint/40 p-3">
          <span className="min-w-0 break-words text-xs font-semibold text-ink">
            Payment screenshot
          </span>
          {paymentLink ? (
            onOpenScreenshot ? (
              <button
                type="button"
                onClick={() => onOpenScreenshot(paymentLink)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-brand/25 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-brand transition hover:bg-brand hover:text-white"
              >
                <Eye size={13} /> View screenshot
              </button>
            ) : (
              <a
                href={paymentLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-brand/25 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-brand transition hover:bg-brand hover:text-white"
              >
                <Eye size={13} /> Open screenshot
              </a>
            )
          ) : (
            <span className="text-[11px] text-muted">No screenshot link saved.</span>
          )}
        </div>
      </div>
    </ModalShell>
  );
}

// Payment screenshots are saved as links (often Google Drive). A Drive file
// link opens a viewer page that cannot be embedded, so it is turned into the
// embeddable /preview URL; every other link is embedded as-is and always keeps
// an "Open original" fallback in case the site refuses to be framed.
export function paymentProofPreviewUrl(url) {
  const raw = String(url || '').trim();
  if (!/^https?:\/\//i.test(raw)) return raw;
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.replace(/^www\./i, '');
    if (host === 'drive.google.com' || (host === 'docs.google.com' && /\/file\/d\//.test(parsed.pathname))) {
      const id = parsed.pathname.match(/\/file\/d\/([^/]+)/)?.[1] || parsed.searchParams.get('id');
      if (id) return `https://drive.google.com/file/d/${id}/preview`;
    }
    return raw;
  } catch {
    return raw;
  }
}

const IMAGE_LINK_RE = /\.(png|jpe?g|gif|webp|avif|svg)(?:$|[?#])/i;

// Shows a saved payment screenshot inside the app instead of opening a new
// browser tab: images render directly, everything else (Drive, PDFs, pages)
// loads in an embedded preview with the original link one click away.
export function PaymentProofModal({ url, title = 'Payment screenshot', onClose }) {
  const [loaded, setLoaded] = useState(false);
  const raw = String(url || '').trim();
  const preview = paymentProofPreviewUrl(raw);
  const isImage = /^data:image\//i.test(raw) || IMAGE_LINK_RE.test(raw);
  let host = '';
  try {
    host = new URL(raw).hostname.replace(/^www\./i, '');
  } catch {
    host = '';
  }
  return (
    <ModalShell
      eyebrow="PAYMENT PROOF"
      title={title}
      sub={host ? `Saved screenshot · ${host}` : 'Saved payment screenshot'}
      onClose={onClose}
      maxWidth="max-w-[760px]"
      footer={
        <>
          {/^https?:\/\//i.test(raw) && (
            <a
              href={raw}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-line bg-white px-3.5 py-2 text-xs font-semibold text-ink transition hover:border-brand/30 hover:bg-pale"
            >
              <ExternalLink size={13} /> Open original
            </a>
          )}
          <Button variant="primary" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      <div className="relative min-h-[280px] overflow-hidden rounded-xl border border-line bg-pale/50">
        {!loaded && (
          <div className="absolute inset-0 space-y-2 p-4" aria-hidden="true">
            <div className="h-3 w-2/5 animate-pulse rounded bg-line/70" />
            <div className="h-40 animate-pulse rounded-lg bg-line/50" />
            <div className="h-3 w-1/3 animate-pulse rounded bg-line/70" />
          </div>
        )}
        {isImage ? (
          <img
            src={raw}
            alt={title}
            onLoad={() => setLoaded(true)}
            onError={() => setLoaded(true)}
            className="relative mx-auto max-h-[65vh] w-full object-contain"
          />
        ) : (
          <iframe
            src={preview}
            title={title}
            onLoad={() => setLoaded(true)}
            className="relative h-[60vh] min-h-[280px] w-full bg-white"
          />
        )}
      </div>
      <p className="mt-2 text-[11px] leading-relaxed text-muted">
        If the preview stays blank, the site may not allow embedding - use Open original.
      </p>
    </ModalShell>
  );
}

export function Card({ className = '', children }) {
  return (
    <section
      className={`min-w-0 rounded-2xl border border-line bg-white shadow-[0_2px_12px_rgba(23,77,63,0.04)] ${className}`}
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

export function PageHeader({ eyebrow, title, sub, action, primaryAction }) {
  return (
    <div className="mb-5 flex min-w-0 flex-col gap-3 sm:mb-6">
      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          {eyebrow && (
            <div className="break-words text-[11px] font-bold uppercase tracking-widest text-muted">
              {eyebrow}
            </div>
          )}
          <h1 className="mt-1 break-words font-display text-2xl font-extrabold tracking-tight text-ink sm:text-[26px]">
            {title}
          </h1>
          {sub && <p className="mt-1 max-w-3xl break-words text-xs leading-relaxed text-muted sm:text-[13px]">{sub}</p>}
        </div>
        {primaryAction && <div className="flex max-w-full shrink-0 flex-wrap items-center justify-end gap-2 self-end sm:self-auto">{primaryAction}</div>}
      </div>
      {action && <div className="flex w-full min-w-0 flex-wrap items-center justify-end gap-2">{action}</div>}
    </div>
  );
}

export function StatCard({ label, value, delta, icon: Icon, tint = 'mint', onClick }) {
  const tints = {
    mint: 'bg-mint text-brand',
    gold: 'bg-[#f8f1e6] text-gold',
    blue: 'bg-[#edf2f2] text-brand-2',
    rose: 'bg-danger/10 text-danger',
    emerald: 'bg-emerald-50 text-emerald-600',
    violet: 'bg-violet-50 text-violet-600',
    indigo: 'bg-indigo-50 text-indigo-600',
    sky: 'bg-sky-50 text-sky-600',
    teal: 'bg-teal-50 text-teal-600',
    amber: 'bg-amber-50 text-amber-600',
    orange: 'bg-orange-50 text-orange-600',
    slate: 'bg-slate-100 text-slate-600',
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
      <small className="mt-1.5 block break-words text-[11px] leading-snug text-muted">{delta}</small>
    </Tag>
  );
}

export function TimeTag({ t, empty = '—', compact = false }) {
  const p = pktClock(t);
  if (!p) return <span className="text-muted">{empty}</span>;
  const g = gmtClock(t);
  return (
    <span className="inline-flex max-w-full flex-col leading-tight">
      <span className="max-w-full break-words font-medium text-ink">
        {p} <em className="text-[10px] not-italic text-muted">PKT</em>
      </span>
      {!compact && (
        <small className="max-w-full break-words text-[10px] text-muted">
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
let modalStack = [];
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
  const dialogId = React.useId();
  const dialogRef = useRef(null);
  const closeRef = useRef(null);
  // Stable refs: parents pass inline `onClose={() => ...}` closures that
  // change identity on every render (every keystroke in a form). The lock
  // effect and the modal effect below must NOT re-run on those renders —
  // re-running useBodyScrollLock unlocks/relocks the body (scroll jump),
  // and re-running the modal effect re-focuses the close button, which
  // steals focus from whichever input the user is typing in (typing one
  // letter then getting kicked out of the field).
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useBodyScrollLock(true);

  useEffect(() => {
    const token = Symbol('modal');
    modalStack = [...modalStack, token];
    openModalCount += 1;
    // Focus the close button once on open (so Escape/Tab trapping works
    // from a known element), then leave focus alone — this effect must
    // not steal it back on re-renders while the user types.
    if (!document.activeElement || document.activeElement === document.body) {
      closeRef.current?.focus();
    }
    const onKey = (e) => {
      if (modalStack[modalStack.length - 1] !== token) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current?.();
        return;
      }
      if (e.key !== 'Tab') return;
      const focusable = dialogRef.current?.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      const items = Array.from(focusable || []).filter((item) => item.offsetParent !== null);
      if (!items.length) {
        e.preventDefault();
        dialogRef.current?.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || !dialogRef.current?.contains(document.activeElement))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !dialogRef.current?.contains(document.activeElement))) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      modalStack = modalStack.filter((item) => item !== token);
      openModalCount = Math.max(0, openModalCount - 1);
      window.removeEventListener('keydown', onKey);
    };
    // Runs once per mount on purpose (empty deps): re-running on parent
    // re-renders would re-push the stack token and re-focus the close
    // button, kicking the user out of the input they are typing in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex touch-none items-end justify-center overflow-hidden bg-ink/35 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onMouseDown={onClose}
    >
      <div
        className={`flex max-h-[92dvh] w-full ${maxWidth} flex-col overflow-hidden rounded-t-2xl border border-line bg-white shadow-2xl sm:max-h-[calc(100dvh-2rem)] sm:rounded-2xl`}
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${dialogId}-title`}
        tabIndex={-1}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5 sm:py-4">
          <div className="min-w-0">
            {eyebrow && (
              <span className="text-[10px] font-bold uppercase tracking-widest text-muted">
                {eyebrow}
              </span>
            )}
            <h2 id={`${dialogId}-title`} className="mt-0.5 break-words font-display text-lg font-bold tracking-tight text-ink">
              {title}
            </h2>
            {sub && <p className="mt-0.5 break-words text-xs text-muted">{sub}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            ref={closeRef}
            className="grid size-8 shrink-0 place-items-center rounded-lg border-0 bg-transparent text-muted transition hover:bg-pale hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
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
  const copy = async (e) => {
    e.stopPropagation();
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      // clipboard unavailable — the full value stays visible and selectable
    }
  };
  return (
    <span className={`inline-flex min-w-0 max-w-full items-start gap-1 ${className}`} title={label || text}>
      <span className="min-w-0 flex-1 break-all font-medium tabular-nums">{label || text}</span>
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
        {copied && <span className="sr-only">Copied</span>}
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
      className={`inline-flex max-w-full items-center overflow-hidden rounded-lg border border-line bg-white text-ink ${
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
        className={`h-full min-w-0 cursor-pointer border-0 bg-transparent pl-1.5 pr-2 font-medium text-ink outline-0 ${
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
    <th aria-sort={ariaSort} className={`min-w-0 align-middle ${className}`}>
      <button
        type="button"
        onClick={() => onSort?.(sortKey, defaultDir)}
        className={`group inline-flex max-w-full items-center gap-1 text-left normal-case tracking-normal transition hover:text-brand ${
          active ? 'text-brand' : ''
        } ${align === 'right' ? 'justify-end' : ''}`}
      >
        <span className="min-w-0 break-words font-bold">{label}</span>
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

const TOAST_STYLES = {
  success: { wrap: 'border-brand/30 bg-brand text-white', icon: Check, iconCls: 'text-mint' },
  error: { wrap: 'border-danger/40 bg-danger text-white', icon: AlertTriangle, iconCls: 'text-white' },
  warning: { wrap: 'border-gold/40 bg-[#8a6d1f] text-white', icon: AlertTriangle, iconCls: 'text-white' },
  info: { wrap: 'border-brand-2/40 bg-brand-2 text-white', icon: Info, iconCls: 'text-white' },
  loading: { wrap: 'border-brand-2/40 bg-brand-2 text-white', icon: LoaderCircle, iconCls: 'animate-spin text-white' },
};

export function Toast({
  message,
  kind = 'success',
  toastId,
  onUndo,
  undoLabel = 'Undo',
  onRetry,
  onDismiss,
  durationMs,
}) {
  const [visible, setVisible] = useState(Boolean(message));
  const timerRef = useRef(null);

  useEffect(() => {
    if (!message) {
      setVisible(false);
      return undefined;
    }
    setVisible(true);
    const ms =
      typeof durationMs === 'number' && durationMs > 0
        ? durationMs
        : kind === 'error'
          ? 6500
          : kind === 'warning'
            ? 5000
            : onUndo
              ? 6000
              : kind === 'loading'
                ? 0
                : 3500;
    if (!ms) return undefined;
    timerRef.current = setTimeout(() => {
      setVisible(false);
      onDismiss?.();
    }, ms);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message, kind, toastId]);

  if (!message) return null;

  const style = TOAST_STYLES[kind] || TOAST_STYLES.success;
  const Icon = style.icon;

  return (
    <div
      role={kind === 'error' ? 'alert' : 'status'}
      aria-live={kind === 'error' ? 'assertive' : 'polite'}
      className={`flex max-w-[calc(100vw-24px)] items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium shadow-lg transition-all duration-300 ${
        visible ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0'
      } ${style.wrap}`}
    >
      <Icon size={15} className={`shrink-0 ${style.iconCls}`} aria-hidden="true" />
      <span className="min-w-0 flex-1 break-words">{message}</span>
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
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="ml-1 inline-flex shrink-0 items-center gap-1 rounded-lg bg-white/20 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-white/30"
        >
          Retry
        </button>
      )}
      {onDismiss && (
        <button
          type="button"
          onClick={() => {
            setVisible(false);
            onDismiss();
          }}
          className="grid size-5 shrink-0 place-items-center rounded text-white/75 transition hover:bg-white/15 hover:text-white"
          aria-label="Dismiss notification"
        >
          <X size={12} />
        </button>
      )}
    </div>
  );
}

const MAX_VISIBLE_TOASTS = 3;

export function ToastStack({ toasts = [], onDismiss, onUndo, onRetry }) {
  const visible = (toasts || []).filter(Boolean).slice(-MAX_VISIBLE_TOASTS);
  if (!visible.length) return null;
  return (
    <div className="pointer-events-none fixed bottom-[4.5rem] left-1/2 z-[80] flex w-full max-w-[calc(100vw-24px)] -translate-x-1/2 flex-col items-center gap-2 lg:bottom-5">
      {visible.map((t) => (
        <div key={t.id} className="pointer-events-auto flex w-full justify-center">
          <Toast
            toastId={t.id}
            message={t.message}
            kind={t.kind || 'success'}
            durationMs={t.durationMs}
            onUndo={t.onUndo ? () => onUndo?.(t) : undefined}
            onRetry={t.onRetry ? () => onRetry?.(t) : undefined}
            onDismiss={() => onDismiss?.(t.id)}
          />
        </div>
      ))}
    </div>
  );
}

/* ── Skeleton primitives ─────────────────────────────────────────────── */
function ShimmerLine({ className = '', width, height = 'h-3.5' }) {
  return (
    <div
      className={`${height} syb-shimmer rounded ${className}`}
      style={width ? { width } : undefined}
    />
  );
}

/* ── Table skeleton: looks like real table with header + rows */
export function TableSkeleton({ rows = 6, cols = 5 }) {
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-white" aria-busy="true" aria-label="Loading">
      <span className="sr-only">Loading table…</span>
      <div className="flex gap-3 border-b border-line bg-pale/60 px-4 py-3">
        {Array.from({ length: cols }).map((_, c) => (
          <div key={c} className="syb-shimmer h-3 rounded" style={{ flex: c === 0 ? 1.6 : 1 }} />
        ))}
      </div>
      <div className="divide-y divide-line/60">
        {Array.from({ length: rows }).map((_, r) => (
          <div key={r} className="flex items-center gap-3 px-4 py-3.5">
            {Array.from({ length: cols }).map((__, c) => (
              <div
                key={c}
                className="syb-shimmer h-3.5 rounded"
                style={{
                  flex: c === 0 ? 1.6 : 1,
                  opacity: c === 0 ? 1 : 0.7 - c * 0.06,
                  animationDelay: `${r * 60 + c * 25}ms`,
                }}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function CardSkeleton({ lines = 4, className = '' }) {
  return (
    <div className={`space-y-3 rounded-xl border border-line bg-white p-4 ${className}`} aria-busy="true" aria-hidden="true">
      <div className="flex items-center gap-2.5">
        <div className="syb-shimmer size-8 rounded-lg" />
        <div className="syb-shimmer h-3.5 w-24 rounded" />
      </div>
      <div className="space-y-2.5">
        {Array.from({ length: lines }).map((_, i) => (
          <div
            key={i}
            className="syb-shimmer h-3 rounded"
            style={{ width: `${88 - i * 7}%`, animationDelay: `${i * 70}ms` }}
          />
        ))}
      </div>
    </div>
  );
}

export function ListSkeleton({ rows = 5, avatar = true }) {
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-white" aria-busy="true" aria-label="Loading list">
      <span className="sr-only">Loading list…</span>
      <div className="divide-y divide-line/60">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex items-center gap-3 px-4 py-3.5">
            {avatar && <div className="syb-shimmer size-9 shrink-0 rounded-full" style={{ animationDelay: `${i * 50}ms` }} />}
            <div className="min-w-0 flex-1 space-y-2">
              <div className="syb-shimmer h-3 w-[42%] rounded" style={{ animationDelay: `${i * 50}ms` }} />
              <div className="syb-shimmer h-3 w-[68%] rounded opacity-70" style={{ animationDelay: `${i * 50 + 30}ms` }} />
            </div>
            <div className="syb-shimmer h-6 w-12 rounded-full opacity-60" />
          </div>
        ))}
      </div>
    </div>
  );
}

/* Shows header + stat cards + table — used for page Suspense fallback */
export function PageSkeleton({ cards = 3, rows = 6, cols = 5 }) {
  return (
    <div className="space-y-5 animate-[syb-fadeIn_0.25s_ease]" aria-busy="true" aria-label="Loading page">
      <span className="sr-only">Loading page…</span>
      {/* Header */}
      <div className="space-y-2.5">
        <div className="syb-shimmer h-4 w-32 rounded" />
        <div className="syb-shimmer h-7 w-[280px] rounded-lg" />
        <div className="syb-shimmer h-3 w-[360px] max-w-full rounded opacity-60" />
      </div>
      {cards > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: cards }).map((_, i) => (
            <CardSkeleton key={i} lines={3} />
          ))}
        </div>
      )}
      <TableSkeleton rows={rows} cols={cols} />
    </div>
  );
}

/* ── Sidebar skeleton: matches real sidebar layout so no layout shift */
export function SidebarSkeleton() {
  return (
    <aside className="fixed inset-y-0 left-0 z-30 flex h-[100dvh] w-60 flex-col border-r border-line bg-white px-3.5 pb-3 pt-4">
      <span className="sr-only">Loading menu…</span>
      <div className="mb-6 flex items-center gap-3 px-2">
        <div className="syb-shimmer size-9 rounded-xl" />
        <div className="space-y-1.5">
          <div className="syb-shimmer h-3 w-20 rounded" />
          <div className="syb-shimmer h-2 w-16 rounded opacity-60" />
        </div>
      </div>
      <div className="flex-1 space-y-6">
        {Array.from({ length: 3 }).map((_, s) => (
          <div key={s} className="space-y-2.5">
            <div className="syb-shimmer mx-2.5 h-2.5 w-20 rounded opacity-50" />
            <div className="space-y-1.5">
              {Array.from({ length: s === 0 ? 5 : s === 1 ? 7 : 6 }).map((__, i) => (
                <div key={i} className="flex items-center gap-2.5 px-2.5 py-2">
                  <div className="syb-shimmer size-4 rounded" style={{ animationDelay: `${(s * 4 + i) * 40}ms` }} />
                  <div className="syb-shimmer h-3 flex-1 rounded" style={{ animationDelay: `${(s * 4 + i) * 40 + 20}ms` }} />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-3 space-y-3 border-t border-line pt-3">
        <div className="syb-shimmer h-12 rounded-xl" />
        <div className="flex items-center gap-2.5 px-1">
          <div className="syb-shimmer size-8 rounded-full" />
          <div className="flex-1 space-y-1.5">
            <div className="syb-shimmer h-3 w-20 rounded" />
            <div className="syb-shimmer h-2 w-28 rounded opacity-60" />
          </div>
        </div>
      </div>
    </aside>
  );
}

export function TopBarSkeleton() {
  return (
    <header className="sticky top-0 z-10 flex h-14 items-center justify-between border-b border-line bg-white/95 px-4 backdrop-blur-xs sm:h-16 sm:px-7" aria-busy="true">
      <span className="sr-only">Loading header…</span>
      <div className="flex items-center gap-2.5">
        <div className="syb-shimmer h-4 w-28 rounded lg:hidden" />
        <div className="syb-shimmer h-4 w-36 rounded" />
      </div>
      <div className="flex items-center gap-2">
        <div className="syb-shimmer h-7 w-24 rounded-full" />
        <div className="syb-shimmer h-8 w-20 rounded-full" />
        <div className="syb-shimmer h-9 w-36 rounded-lg" />
        <div className="syb-shimmer size-9 rounded-lg" />
      </div>
    </header>
  );
}

/* Full app shell skeleton while auth/cloud loads */
export function AppShellSkeleton() {
  return (
    <div className="min-h-screen bg-pale">
      <span className="sr-only">Loading workspace…</span>
      <SidebarSkeleton />
      <div className="lg:ml-60">
        <TopBarSkeleton />
        <div className="mx-auto max-w-[1440px] px-4 pt-6 sm:px-7 sm:pt-7">
          <PageSkeleton cards={3} rows={7} cols={5} />
        </div>
      </div>
    </div>
  );
}

/* Inline content skeletons */
export function StatCardsSkeleton({ count = 3 }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
      <span className="sr-only">Loading stats…</span>
      {Array.from({ length: count }).map((_, i) => (
        <CardSkeleton key={i} lines={2} />
      ))}
    </div>
  );
}

export function ChatSkeleton() {
  return (
    <div className="space-y-3 p-4" aria-busy="true">
      <span className="sr-only">Loading chat…</span>
      <div className="syb-shimmer h-10 rounded-xl" />
      <div className="space-y-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className={`flex gap-2 ${i % 2 ? 'justify-end' : ''}`}>
            <div className={`syb-shimmer h-12 rounded-2xl ${i % 2 ? 'w-[65%] rounded-br-md' : 'w-[75%] rounded-bl-md'}`} />
          </div>
        ))}
      </div>
    </div>
  );
}
