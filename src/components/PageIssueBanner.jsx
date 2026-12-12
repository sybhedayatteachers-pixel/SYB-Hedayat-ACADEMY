import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight, ChevronDown, Sparkles, Wrench } from 'lucide-react';
import { Badge, Button } from './ui.jsx';

export function PageIssueBanner({ page, issues = [], canEdit = true, onRunAction, askPrompt }) {
  const [collapsed, setCollapsed] = useState(false);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    setCollapsed(false);
    setShowAll(false);
  }, [page]);

  if (!issues.length) return null;

  const hasUrgent = issues.some((i) => i.severity === 'urgent');
  const visibleIssues = showAll ? issues : issues.slice(0, 3);
  const topIssue = issues[0];

  const resolveLabel = (issue, fallback) => {
    if (!canEdit && issue?.action?.type === 'edit_record') return 'View';
    return issue?.fixLabel || fallback || 'Fix';
  };

  return (
    <section
      aria-label={`Pending items for ${page}`}
      className={`mb-4 rounded-xl border px-4 py-3 text-xs shadow-[0_1px_6px_rgba(154,113,64,0.08)] ${
        hasUrgent
          ? 'border-gold/40 bg-[#fbf7ec]'
          : 'border-gold/30 bg-[#fbf7ec]/90'
      }`}
    >
      {/* Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          aria-expanded={!collapsed}
          className="flex min-w-0 flex-1 items-start gap-2.5 text-left sm:items-center"
        >
          <AlertTriangle
            size={16}
            className={`mt-0.5 shrink-0 sm:mt-0 ${hasUrgent ? 'text-danger' : 'text-gold'}`}
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <b className="font-display text-xs font-bold text-[#614a25]">
                {issues.length} Pending Item{issues.length === 1 ? '' : 's'} on {page}
              </b>
              {collapsed && topIssue && (
                <span className="truncate text-[11px] text-[#755d34]">
                  · {topIssue.title}
                </span>
              )}
            </div>
          </div>
        </button>

        <div className="flex flex-wrap items-center gap-1.5">
          {collapsed && topIssue && (
            <Button
              size="sm"
              variant="primary"
              onClick={() => onRunAction?.(topIssue.action)}
            >
              <Wrench size={12} /> {resolveLabel(topIssue, 'Fix Now')}
            </Button>
          )}
          {askPrompt && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                askPrompt(
                  `Help me review and resolve all pending items currently shown on ${page}.`
                )
              }
            >
              <Sparkles size={12} className="text-brand" /> Ask AI
            </Button>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-gold/25 bg-white px-2.5 text-[11px] font-semibold text-[#614a25] transition hover:bg-pale"
            aria-label={collapsed ? 'Expand pending items' : 'Collapse pending items'}
          >
            <span>{collapsed ? 'Show' : 'Hide'}</span>
            <ChevronDown
              size={13}
              className={`transition-transform ${collapsed ? '' : 'rotate-180'}`}
            />
          </button>
        </div>
      </div>

      {/* Expanded Issues List */}
      {!collapsed && (
        <div className="mt-2.5 space-y-2 border-t border-gold/20 pt-2.5">
          {visibleIssues.map((issue) => (
            <div
              key={issue.id}
              className="flex flex-col justify-between gap-2 rounded-lg border border-gold/20 bg-white/90 px-3 py-2 sm:flex-row sm:items-center"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge
                    status={
                      issue.severity === 'urgent'
                        ? 'Urgent'
                        : issue.severity === 'info'
                          ? 'Medium'
                          : 'Pending'
                    }
                    className="px-1.5 py-0 text-[10px]"
                  >
                    {issue.badge}
                  </Badge>
                  <b className="text-xs font-semibold text-ink">{issue.title}</b>
                </div>
                {issue.detail && (
                  <p className="mt-0.5 text-[11px] leading-snug text-muted">{issue.detail}</p>
                )}
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                {issue.secondaryAction && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => onRunAction?.(issue.secondaryAction.action)}
                  >
                    {issue.secondaryAction.label}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant={issue.severity === 'urgent' ? 'primary' : 'soft'}
                  onClick={() => onRunAction?.(issue.action)}
                >
                  <span>{resolveLabel(issue)}</span>
                  <ArrowRight size={12} />
                </Button>
              </div>
            </div>
          ))}

          {issues.length > 3 && (
            <div className="flex justify-end pt-0.5">
              <button
                type="button"
                onClick={() => setShowAll((v) => !v)}
                className="text-[11px] font-semibold text-[#614a25] underline-offset-2 hover:underline"
              >
                {showAll ? 'Show fewer' : `Show all ${issues.length} pending items`}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
