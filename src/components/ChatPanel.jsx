import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  Brain,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Columns2,
  Copy,
  CreditCard,
  ExternalLink,
  GraduationCap,
  History,
  ListChecks,
  PhoneCall,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  SquarePen,
  Target,
  Trash2,
  Undo2,
  Users,
  Video,
  Wallet,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { describeAiAction, stripStreamingActionBlock } from '../lib/aiEngine.js';
import { copyRichResponse } from '../lib/richCopy.js';
import { FormattedMessage } from './FormattedMessage.jsx';
import { useBodyScrollLock } from './ui.jsx';

function formatDuration(ms) {
  const sec = Math.max(0.1, (Number(ms) || 0) / 1000);
  return `${sec.toFixed(1)}s`;
}

function ThinkingBlock({
  steps = [],
  reasoning,
  thinkingNow,
  elapsedMs,
  hasStartedAnswer,
  alwaysExpandThinking,
}) {
  const [manualOpen, setManualOpen] = useState(null);
  const autoOpen =
    alwaysExpandThinking || (thinkingNow && !hasStartedAnswer && (steps.length > 0 || Boolean(reasoning)));
  const isOpen = manualOpen !== null ? manualOpen : autoOpen;
  const scrollRef = useRef(null);
  const reasoningRef = useRef(null);

  useEffect(() => {
    if (isOpen && thinkingNow) {
      if (scrollRef.current) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      }
      if (reasoningRef.current) {
        reasoningRef.current.scrollTop = reasoningRef.current.scrollHeight;
      }
    }
  }, [reasoning, steps, isOpen, thinkingNow]);

  const hasBody = steps.length > 0 || Boolean(reasoning);
  const label = thinkingNow
    ? 'Thinking…'
    : `Thought for ${formatDuration(elapsedMs)}`;

  return (
    <div className="mb-3 min-w-0 overflow-hidden rounded-xl border border-line bg-white/90 shadow-2xs">
      <button
        type="button"
        onClick={() => hasBody && setManualOpen((v) => (v === null ? !isOpen : !v))}
        className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium transition ${
          thinkingNow ? 'bg-mint/50 text-brand' : 'text-muted hover:bg-pale/70 hover:text-ink'
        }`}
      >
        <span className="flex min-w-0 items-center gap-2">
          <Brain size={14} className={thinkingNow ? 'shrink-0 animate-pulse text-brand' : 'shrink-0 text-brand-2'} />
          <span className="min-w-0 break-words font-semibold">{label}</span>
          {steps.length > 0 && (
            <span className="hidden shrink-0 text-[11px] text-muted sm:inline">
              · {steps.length} {steps.length === 1 ? 'step' : 'steps'}
            </span>
          )}
        </span>

        <span className="flex shrink-0 items-center gap-2">
          <span className="text-[11px] tabular-nums text-muted">
            {formatDuration(elapsedMs)}
          </span>
          {hasBody && (
            <ChevronDown
              size={14}
              className={`text-muted transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
            />
          )}
        </span>
      </button>

      {isOpen && hasBody && (
        <div
          ref={scrollRef}
          className="max-h-64 min-w-0 space-y-2.5 overflow-x-hidden overflow-y-auto overscroll-contain border-t border-line px-3 py-2.5 text-xs"
        >
          {steps.length > 0 && (
            <ul className="space-y-1.5">
              {steps.map((step, i) => {
                const isActive = step.status === 'active';
                return (
                  <li key={step.id || i} className="flex items-start gap-2 leading-snug">
                    {isActive ? (
                      <span className="mt-1 size-2 shrink-0 animate-pulse rounded-full bg-gold" />
                    ) : (
                      <Check size={13} className="mt-0.5 shrink-0 text-brand-2" />
                    )}
                    <span className={`min-w-0 flex-1 break-words ${isActive ? 'font-medium text-ink' : 'text-muted'}`}>
                      {step.label}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}

          {reasoning && (
            <div className={`min-w-0 ${steps.length > 0 ? 'border-t border-line pt-2' : ''}`}>
              <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-muted">
                Reasoning
              </div>
              <div
                ref={reasoningRef}
                className="max-h-40 min-w-0 overflow-x-hidden overflow-y-auto overscroll-contain whitespace-pre-wrap break-words wrap-anywhere rounded-lg bg-pale px-2.5 py-2 font-sans text-xs leading-relaxed text-ink/80"
              >
                {reasoning}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function UserMessage({ content, onEdit }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(String(content || ''));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be unavailable; the user can still select the text.
    }
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="max-w-[88%] break-words whitespace-pre-wrap rounded-2xl rounded-br-sm bg-brand px-3.5 py-2.5 text-[13px] leading-relaxed text-white shadow-xs">
        {content}
      </div>
      <div className="flex items-center gap-1.5 pr-0.5">
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-muted transition hover:bg-pale hover:text-ink"
          title="Copy your message"
        >
          {copied ? <Check size={11} className="text-brand" /> : <Copy size={11} />}
          {copied ? 'Copied' : 'Copy'}
        </button>
        {onEdit && (
          <button
            type="button"
            onClick={onEdit}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-muted transition hover:bg-pale hover:text-ink"
            title="Edit this message and resend — saved academy changes are not undone"
          >
            <SquarePen size={11} />
            Edit
          </button>
        )}
      </div>
    </div>
  );
}

function GoalStatusCard({ goalState, goalSummary, isPending, elapsedMs }) {
  const active = isPending ? goalState : null;
  const summary = !isPending ? goalSummary : null;
  const data = active || summary;
  const [openChecklist, setOpenChecklist] = useState(true);

  if (!data) return null;

  const phase = active
    ? active.isOffline || active.phase === 'waiting_network'
      ? 'waiting_network'
      : active.phase || 'executing'
    : summary?.verified
      ? 'completed'
      : 'needs_input';

  const checklist = Array.isArray(data.checklist) ? data.checklist : [];
  const rounds = Number(active?.round || summary?.rounds || 1);
  const retries = Number(active?.retryCount ?? summary?.retries ?? 0);
  const appliedCount = Number(active?.appliedCount ?? summary?.appliedCount ?? 0);

  let Icon = Target;
  let toneBox = 'border-brand/25 bg-mint/50 text-brand';
  let iconClass = 'text-brand';
  let title = active?.statusLabel || 'Working on your goal…';

  if (phase === 'waiting_network') {
    Icon = WifiOff;
    toneBox = 'border-gold/35 bg-gold/10 text-gold';
    iconClass = 'animate-pulse text-gold';
    title = active?.statusLabel || 'Waiting for internet — will resume automatically';
  } else if (phase === 'retrying') {
    Icon = RefreshCw;
    toneBox = 'border-gold/35 bg-gold/10 text-gold';
    iconClass = 'animate-spin text-gold';
    title = active?.statusLabel || 'Retrying automatically…';
  } else if (phase === 'fixing') {
    Icon = Sparkles;
    toneBox = 'border-gold/35 bg-gold/10 text-gold';
    iconClass = 'animate-pulse text-gold';
    title = active?.statusLabel || 'Fixing remaining items caught during verification…';
  } else if (phase === 'verifying') {
    Icon = ShieldCheck;
    toneBox = 'border-brand/25 bg-mint/60 text-brand';
    iconClass = 'animate-pulse text-brand';
    title = active?.statusLabel || 'Verifying every change in academy records…';
  } else if (phase === 'completed') {
    Icon = CheckCircle2;
    toneBox = 'border-brand/25 bg-mint/60 text-brand';
    iconClass = 'text-brand';
    title = 'Goal verified & completed';
  } else if (phase === 'needs_input') {
    Icon = AlertTriangle;
    toneBox = 'border-gold/35 bg-gold/10 text-gold';
    iconClass = 'text-gold';
    title = 'Needs your decision to finish';
  } else if (active) {
    iconClass = 'animate-pulse text-brand';
  }

  return (
    <div className={`mb-3 rounded-xl border px-3 py-2.5 text-xs ${toneBox}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Icon size={14} className={`shrink-0 ${iconClass}`} />
          <span className="font-semibold leading-snug text-ink">{title}</span>
        </div>
        {checklist.length > 0 && (
          <button
            type="button"
            onClick={() => setOpenChecklist((v) => !v)}
            className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-muted transition hover:bg-white/70 hover:text-ink"
          >
            {openChecklist ? 'Hide' : 'Steps'}
          </button>
        )}
      </div>

      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
        {rounds > 1 && (
          <span className="rounded-full border border-line bg-white/90 px-2 py-0.5 font-medium text-ink">
            Round {rounds}
          </span>
        )}
        {appliedCount > 0 && (
          <span className="rounded-full border border-line bg-white/90 px-2 py-0.5 font-medium text-brand">
            {appliedCount} {appliedCount === 1 ? 'change' : 'changes'} saved
          </span>
        )}
        {retries > 0 && (
          <span className="rounded-full border border-line bg-white/90 px-2 py-0.5 font-medium text-gold">
            {retries} auto-{retries === 1 ? 'retry' : 'retries'}
          </span>
        )}
        {!isPending && elapsedMs ? (
          <span className="rounded-full border border-line bg-white/90 px-2 py-0.5 tabular-nums text-muted">
            {formatDuration(elapsedMs)}
          </span>
        ) : null}
      </div>

      {openChecklist && checklist.length > 0 && (
        <ul className="mt-2.5 space-y-1 border-t border-line/70 pt-2">
          {checklist.map((item, idx) => (
            <li key={`${item.label}-${idx}`} className="flex items-start gap-2 leading-snug text-ink">
              {item.done ? (
                <Check size={13} className="mt-0.5 shrink-0 text-brand" />
              ) : (
                <AlertTriangle size={12} className="mt-0.5 shrink-0 text-gold" />
              )}
              <span className="min-w-0 flex-1">
                <span className={item.done ? 'font-medium text-ink' : 'font-semibold text-gold'}>
                  {item.label}
                </span>
                {item.detail ? (
                  <span className="block text-[11px] text-muted">{item.detail}</span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function AssistantMessage({
  message,
  isLastAssistant,
  onRegenerate,
  aiBusy,
  alwaysExpandThinking,
  isCompact,
}) {
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const isPending = Boolean(message.pending);
  const { visibleText, hasPendingBlock } = useMemo(
    () => stripStreamingActionBlock(message.content || ''),
    [message.content]
  );

  useEffect(() => {
    if (!isPending) return undefined;
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, [isPending]);

  const startedAt = message.startedAt || now;
  const totalElapsedMs = message.elapsedMs || Math.max(100, now - startedAt);
  const thinkingElapsedMs =
    message.thinkingMs ||
    (visibleText
      ? Math.max(200, (message.firstTokenAt || now) - startedAt)
      : totalElapsedMs);

  const steps = Array.isArray(message.thinkingSteps) ? message.thinkingSteps : [];
  const reasoning = (message.reasoning || '').trim();
  const showThinking =
    isPending || steps.length > 0 || Boolean(reasoning) || Boolean(message.thinkingMs);

  const handleCopy = async () => {
    const ok = await copyRichResponse(visibleText || message.content || '');
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="group flex min-w-0 flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <div className="grid size-6 shrink-0 place-items-center rounded-lg bg-mint text-brand">
          <Sparkles size={13} />
        </div>
        <span className="font-display text-xs font-bold text-ink">SYB Agent</span>
        {!isPending && message.elapsedMs ? (
          <span className="ml-auto text-[11px] tabular-nums text-muted">
            {formatDuration(message.elapsedMs)}
          </span>
        ) : null}
      </div>

      <div className={`min-w-0 ${isCompact ? 'pl-0' : 'pl-0 sm:pl-8'}`}>
        {(message.goalState || message.goalSummary) && (
          <GoalStatusCard
            goalState={message.goalState}
            goalSummary={message.goalSummary}
            isPending={isPending}
            elapsedMs={message.elapsedMs}
          />
        )}

        {showThinking && (
          <ThinkingBlock
            steps={steps}
            reasoning={reasoning}
            thinkingNow={isPending && !visibleText}
            elapsedMs={thinkingElapsedMs}
            hasStartedAnswer={Boolean(visibleText)}
            alwaysExpandThinking={alwaysExpandThinking}
          />
        )}

        {message.error ? (
          <div className="rounded-xl border border-danger/25 bg-danger/10 px-3.5 py-2.5 text-[13px] leading-relaxed text-danger">
            {message.content}
          </div>
        ) : visibleText ? (
          <div className="min-w-0 rounded-xl py-0.5">
            <FormattedMessage content={visibleText} streaming={isPending && !hasPendingBlock} />
          </div>
        ) : null}

        {isPending && hasPendingBlock && (
          <div className="mt-2 inline-flex items-center gap-2 rounded-lg border border-gold/25 bg-gold/10 px-3 py-1.5 text-[11px] font-medium text-gold">
            <Sparkles size={13} className="animate-spin" />
            Preparing your update for confirmation…
          </div>
        )}

        {!isPending && ((!message.error && visibleText) || (isLastAssistant && onRegenerate && !aiBusy)) && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {!message.error && visibleText && (
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1 text-[11px] font-medium text-muted transition hover:border-brand/25 hover:bg-pale hover:text-ink"
                title="Copy formatted response (preserves headings, tables & lists)"
              >
                {copied ? <Check size={12} className="text-brand" /> : <Copy size={12} />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            )}
            {!message.error && visibleText && (
              <a
                href={`https://wa.me/?text=${encodeURIComponent(visibleText)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1 text-[11px] font-medium text-muted transition hover:border-brand/25 hover:bg-mint/40 hover:text-brand"
                title="Open this response in WhatsApp"
              >
                <ExternalLink size={12} />
                WhatsApp
              </a>
            )}
            {isLastAssistant && onRegenerate && !aiBusy && (
              <button
                type="button"
                onClick={onRegenerate}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1 text-[11px] font-medium text-muted transition hover:border-brand/25 hover:bg-pale hover:text-ink"
                title="Regenerate response"
              >
                <RotateCcw size={12} />
                Retry
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function ChatPanel({
  chat,
  aiBusy,
  activeGoal,
  pendingAction,
  setPendingAction,
  onConfirmAction,
  lastAppliedUndo,
  onUndoLastAction,
  chatText,
  setChatText,
  sendChat,
  onStop,
  onNewChat,
  onRegenerate,
  onEditUserMessage,
  onClose,
  minimized = false,
  onToggleMinimize,
  data,
  currentPage,
  selectedRecord,
  aiMode,
  setAiMode,
  replyStyle,
  setReplyStyle,
  conversations = [],
  activeConversationId,
  onOpenConversation,
  onDeleteConversation,
  queuedMessages = [],
  onRemoveQueued,
  onEditQueued,
  onSendQueuedNow,
  member,
  isAdmin,
  canApplyActions = true,
  accessLabel = '',
}) {
  const [layoutSize, setLayoutSize] = useState(() => {
    try {
      const saved = localStorage.getItem('syb_chat_layout');
      if (saved === 'compact' || saved === 'wide' || saved === 'full') return saved;
    } catch {
      // localStorage may be unavailable
    }
    return 'compact';
  });
  const [openMenu, setOpenMenu] = useState(null); // 'layout' | 'prefs' | 'history' | 'prompts' | null
  const [alwaysExpandThinking, setAlwaysExpandThinking] = useState(false);
  const [isNearBottom, setIsNearBottom] = useState(true);
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window === 'undefined' ? false : !window.matchMedia('(min-width: 640px)').matches
  );

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const mq = window.matchMedia('(min-width: 640px)');
    const update = () => setIsMobileViewport(!mq.matches);
    update();
    if (mq.addEventListener) mq.addEventListener('change', update);
    else mq.addListener(update);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', update);
      else mq.removeListener(update);
    };
  }, []);

  useBodyScrollLock(!minimized && (layoutSize === 'full' || isMobileViewport));

  const feedRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const maxH = 144;
    const nextH = Math.min(el.scrollHeight, maxH);
    el.style.height = `${Math.max(44, nextH)}px`;
    el.style.overflowY = el.scrollHeight > maxH ? 'auto' : 'hidden';
  }, [chatText, aiMode, layoutSize]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && openMenu) {
        setOpenMenu(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openMenu]);

  useEffect(() => {
    if (isNearBottom && feedRef.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight;
    }
  }, [chat, pendingAction, isNearBottom]);

  useEffect(() => {
    if (!pendingAction || !feedRef.current) return;
    feedRef.current.scrollTop = feedRef.current.scrollHeight;
    setIsNearBottom(true);
  }, [pendingAction]);

  useEffect(() => {
    if (!queuedMessages.length || !feedRef.current) return;
    feedRef.current.scrollTop = feedRef.current.scrollHeight;
    setIsNearBottom(true);
  }, [queuedMessages.length]);

  const handleFeedScroll = () => {
    const el = feedRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setIsNearBottom(distanceFromBottom < 80);
  };

  const scrollToLatest = () => {
    if (!feedRef.current) return;
    feedRef.current.scrollTo({ top: feedRef.current.scrollHeight, behavior: 'smooth' });
    setIsNearBottom(true);
  };

  const suggestionCards = useMemo(() => {
    if (selectedRecord) {
      const label =
        selectedRecord.name || selectedRecord.studentName || selectedRecord.person || selectedRecord.id;
      return [
        {
          icon: Search,
          label: `Review ${label}'s complete status`,
          prompt: `Give me a complete summary of ${label} including schedule, teacher, attendance rate, and any issues.`,
        },
        {
          icon: CalendarDays,
          label: `Check timetable conflicts for ${label}`,
          prompt: `Check if ${label} has any timetable gaps, missing times, or teacher conflicts.`,
        },
        {
          icon: ListChecks,
          label: `Summarize attendance history`,
          prompt: `Summarize all recorded and pending attendance for ${label}.`,
        },
        {
          icon: GraduationCap,
          label: `Check ${label}'s fee & follow-ups`,
          prompt: `Show ${label} fee payment status, any pending dues, and open follow-ups or next actions.`,
        },
        {
          icon: PhoneCall,
          label: `Draft WhatsApp message for ${label}`,
          prompt: `Write a warm, polite plain-text WhatsApp message (no links) for ${label} based on their current status.`,
        },
      ];
    }

    if (currentPage === 'Courses') {
      return [
        {
          icon: GraduationCap,
          label: 'Courses with most students & demos',
          prompt: 'Which courses currently have the highest enrolled students and active demos? Show a clean summary table.',
        },
        {
          icon: Sparkles,
          label: 'Write WhatsApp course intro',
          prompt: 'Write a warm plain-text WhatsApp message (no links) introducing our Noorani Qaida and Nazra Quran courses with standard monthly fee plans.',
        },
        {
          icon: Users,
          label: 'Recommend course for a beginner kid',
          prompt: 'Which course and weekly plan should we recommend for a 6-year-old beginner, and which teachers are available for it?',
        },
        {
          icon: CalendarDays,
          label: 'Add a new academy course',
          prompt: 'I want to add a new course to the Courses catalog. Ask me for the title, program, level, and description, then prepare it for confirmation.',
        },
      ];
    }

    if (currentPage === 'Follow-ups') {
      return [
        {
          icon: PhoneCall,
          label: 'Summarize overdue follow-ups',
          prompt: 'List all overdue follow-ups and awaiting-payment students with their fee plans and recommended next step.',
        },
        {
          icon: CreditCard,
          label: 'Draft payment reminder messages',
          prompt: 'Prepare polite plain-text WhatsApp fee payment reminders (with our HBL bank details, no links) for students currently in Follow-ups.',
        },
        {
          icon: GraduationCap,
          label: 'Confirm payment & enroll a student',
          prompt: 'Help me confirm payment and enroll a follow-up student. Ask which student paid and confirm the details.',
        },
        {
          icon: CalendarDays,
          label: 'Post-demo students needing decision',
          prompt: 'Which completed demos are still awaiting enrollment or fee confirmation?',
        },
      ];
    }

    if (currentPage === 'Demos' || currentPage === 'Leads') {
      return [
        {
          icon: Video,
          label: 'Past demos needing status update',
          prompt: 'List all past demos that are still marked Scheduled so I can update their outcomes.',
        },
        {
          icon: Users,
          label: 'Leads ready for a demo booking',
          prompt: 'Which New or Contacted leads do not have a demo scheduled yet?',
        },
        {
          icon: CalendarDays,
          label: 'Find free teachers for a demo',
          prompt: 'Which active teachers are free at 6:00 PM PKT for a demo class?',
        },
        {
          icon: Video,
          label: 'Book a new demo class',
          prompt: 'I want to book a new demo class. Ask me for student name, course, date, PKT time, and preferred teacher.',
        },
      ];
    }

    if (currentPage === 'Teachers' || currentPage === 'Teacher Payouts') {
      return [
        {
          icon: Wallet,
          label: 'This month conducted payable classes',
          prompt: 'Show a table of all teachers with their payable conducted regular/coverup classes, unpaid demos, and punctuality percentage this month.',
        },
        {
          icon: Users,
          label: 'Teacher workload & availability',
          prompt: 'Compare weekly class counts and enrolled student loads across all active teachers.',
        },
        {
          icon: CalendarDays,
          label: 'Teachers free in the evening (PKT)',
          prompt: 'Which active teachers have open 1-hour windows between 5:00 PM and 9:00 PM PKT?',
        },
        {
          icon: ListChecks,
          label: 'Teachers with pending attendance',
          prompt: 'Which teachers have unmarked past classes or overdue attendance this week?',
        },
      ];
    }

    if (currentPage === 'Payment Details') {
      return [
        {
          icon: CreditCard,
          label: 'Enrolled students with due fees',
          prompt: 'List all enrolled students whose payment status is Due or Pending with their monthly fee and plan.',
        },
        {
          icon: PhoneCall,
          label: 'Prepare WhatsApp fee reminder text',
          prompt: 'Write a polite plain-text WhatsApp message (no links) including our monthly fee plans and HBL bank account details.',
        },
        {
          icon: Users,
          label: 'Unpaid follow-up students',
          prompt: 'Which committed or post-demo students in Follow-ups are awaiting fee payment?',
        },
        {
          icon: BarChart3,
          label: 'Monthly fee summary',
          prompt: 'Summarize Paid vs Due vs Free enrolled students and total monthly fee value.',
        },
      ];
    }

    if (currentPage === 'Tasks' || currentPage === 'Events' || currentPage === 'Issues') {
      return [
        {
          icon: ListChecks,
          label: 'Prioritize urgent & overdue tasks',
          prompt: 'Prioritize all urgent, high-priority, and overdue tasks with clear next actions.',
        },
        {
          icon: AlertTriangle,
          label: 'Help resolve schedule conflicts',
          prompt: 'Review any teacher schedule conflicts and suggest the cleanest resolution for each.',
        },
        {
          icon: CalendarDays,
          label: 'Upcoming events & coverups needed',
          prompt: 'Summarize upcoming events this week and any missed classes that still need a coverup class.',
        },
        {
          icon: GraduationCap,
          label: 'Students missing email or details',
          prompt: 'Which enrolled students are missing their personal email, teacher, or weekly class timings?',
        },
      ];
    }

    if (currentPage === 'Attendance') {
      return [
        {
          icon: BarChart3,
          label: "Summarize today's attendance & overdue",
          prompt: "Summarize today's attendance register and list all overdue sessions that still need marks.",
        },
        {
          icon: ListChecks,
          label: "Mark all today's classes present",
          prompt: "Mark all of today's scheduled classes as Present for both students and teachers.",
        },
        {
          icon: Users,
          label: 'Students with low or pending attendance',
          prompt: 'Which enrolled students have pending attendance or multiple absences?',
        },
        {
          icon: GraduationCap,
          label: 'Students with pending fees',
          prompt: 'List all enrolled students whose payment status is Due or pending in a clean table with fee amounts.',
        },
      ];
    }

    if (currentPage === 'Students') {
      return [
        {
          icon: GraduationCap,
          label: 'Students with due payments',
          prompt: 'List all enrolled students whose payment status is Due in a clean table.',
        },
        {
          icon: CalendarDays,
          label: 'Students missing teacher or class time',
          prompt: 'Which enrolled students are missing an assigned teacher, class time, or weekly class?',
        },
        {
          icon: BarChart3,
          label: 'Teacher workload distribution',
          prompt: 'Create a table showing each active teacher, their assigned students, and weekly class load.',
        },
        {
          icon: Users,
          label: 'Follow-ups due today',
          prompt: 'Which leads and demos need a follow-up today? Show them in a table with status and next action.',
        },
      ];
    }

    if (currentPage === 'Schedule') {
      return [
        {
          icon: CalendarDays,
          label: "Today's full PKT & GMT schedule",
          prompt: "Show today's complete schedule in a clean table with PKT times, teachers, and statuses.",
        },
        {
          icon: Search,
          label: 'Check timetable conflicts & gaps',
          prompt: 'Check the entire weekly timetable for teacher overlaps, student clashes, or unscheduled enrolled students.',
        },
        {
          icon: Users,
          label: 'Find available teachers for 7 PM PKT',
          prompt: 'Which active teachers appear free around 19:00 PKT across weekdays?',
        },
        {
          icon: Video,
          label: 'Add a new demo class',
          prompt:
            'I want to add a new demo class. Ask me for the student name, date, time, and teacher, then prepare the demo record for my confirmation.',
        },
      ];
    }

    return [
      {
        icon: GraduationCap,
        label: 'Students with pending fees',
        prompt: 'List all enrolled students with Due or pending fees in a clean table with fee amounts and payment status.',
      },
      {
        icon: Users,
        label: "Today's follow-ups",
        prompt: 'Which leads and demos need follow-up today? Show them in a table with status and next action.',
      },
      {
        icon: Video,
        label: 'Add a new demo class',
        prompt:
          'I want to add a new demo class. Ask me for the student name, date, time, and teacher, then prepare the demo record for my confirmation.',
      },
      {
        icon: CalendarDays,
        label: "Today's & this week's schedule",
        prompt:
          "Show today's class schedule and the full week timetable in a clean table with PKT times, teachers, and statuses.",
      },
    ];
  }, [currentPage, selectedRecord]);

  const followUpPrompts = useMemo(() => {
    if (currentPage === 'Courses') {
      return ['Course enrollments', 'Draft WhatsApp intro', 'Beginner recommendation', 'Add a course'];
    }
    if (currentPage === 'Follow-ups' || currentPage === 'Payment Details') {
      return ['Due fees table', 'Awaiting payment', 'Draft fee reminder', 'Fee plans & bank info'];
    }
    if (currentPage === 'Attendance') {
      return ['Pending attendance', 'Overdue classes', 'Coverups needed', 'Mark today present'];
    }
    if (currentPage === 'Teacher Payouts' || currentPage === 'Teachers') {
      return ['Monthly payouts', 'Teacher punctuality', 'Free teachers at 7 PM', 'Teacher workload'];
    }
    return ["Today's briefing", 'Due payments', 'Follow-ups due', 'Add a demo'];
  }, [currentPage]);

  const quickPromptMenu = useMemo(
    () => [
      ['Morning Briefing', "Give me today's complete academy briefing: classes, demos, urgent tasks, and pending fees."],
      ['Due Fees & Reminders', 'List all students with Due or Pending fees and draft polite WhatsApp fee reminders (plain text, no links).'],
      ['Find Free Teacher', 'Which active teachers have free 1-hour windows this evening (PKT)?'],
      ['WhatsApp Course Intro', 'Write a warm plain-text WhatsApp message introducing our Quran and Islamic Studies courses with fee plans.'],
      ['Coverups Needed', 'List all missed classes that still need a coverup class and suggest free teacher times.'],
      ['Book a New Demo', 'I want to book a new demo class. Ask me for student name, course, date, PKT time, and teacher.'],
    ],
    []
  );

  const actionSummaries = useMemo(
    () => (pendingAction ? describeAiAction(pendingAction, data) : []),
    [pendingAction, data]
  );

  const isDestructive =
    pendingAction?.action === 'delete_record' ||
    pendingAction?.action === 'delete_course' ||
    (pendingAction?.action === 'batch_actions' &&
      pendingAction.actions?.some((a) => a.action === 'delete_record' || a.action === 'delete_course'));

  const lastAssistantIdx = useMemo(() => {
    for (let i = chat.length - 1; i >= 0; i--) {
      if (chat[i].role === 'assistant') return i;
    }
    return -1;
  }, [chat]);

  const isCompact = layoutSize === 'compact';

  const containerSizeClass =
    minimized
      ? 'inset-x-3 bottom-[4.5rem] h-14 sm:inset-auto sm:bottom-4 sm:right-4 sm:h-14 sm:w-[min(360px,calc(100vw-32px))] sm:rounded-2xl lg:bottom-5 lg:right-5'
      : layoutSize === 'full'
      ? 'inset-0 h-[100dvh] sm:inset-4 sm:h-auto sm:rounded-2xl'
      : layoutSize === 'wide'
        ? 'inset-0 h-[100dvh] sm:inset-auto sm:bottom-4 sm:right-4 sm:h-[min(740px,calc(100dvh-32px))] sm:w-[min(860px,calc(100vw-32px))] sm:rounded-2xl'
        : 'inset-0 h-[100dvh] sm:inset-auto sm:bottom-4 sm:right-4 sm:h-[min(680px,calc(100dvh-32px))] sm:w-[min(440px,calc(100vw-32px))] sm:rounded-2xl';

  const lastMsg = chat[chat.length - 1];
  const isThinkingPhase = aiBusy && lastMsg?.pending && lastMsg?.phase !== 'writing';
  const liveStatus = !aiBusy
    ? 'Ready'
    : activeGoal
      ? activeGoal.isOffline || activeGoal.phase === 'waiting_network'
        ? 'Waiting for internet…'
        : activeGoal.phase === 'retrying'
          ? 'Retrying automatically…'
          : activeGoal.phase === 'verifying'
            ? 'Verifying completion…'
            : activeGoal.phase === 'fixing'
              ? 'Fixing remaining items…'
              : 'Working on goal…'
      : isThinkingPhase
        ? 'Thinking…'
        : 'Writing…';

  const statusDotClass = !aiBusy
    ? 'bg-brand-2'
    : activeGoal
      ? activeGoal.isOffline ||
        activeGoal.phase === 'waiting_network' ||
        activeGoal.phase === 'retrying' ||
        activeGoal.phase === 'fixing'
        ? 'animate-pulse bg-gold'
        : 'animate-pulse bg-brand'
      : isThinkingPhase
        ? 'animate-pulse bg-gold'
        : 'animate-pulse bg-brand';

  const hasMessages = chat.length > 0;

  return (
    <div
      className={`fixed z-40 flex flex-col overflow-hidden border border-line bg-white shadow-2xl transition-all duration-200 ${containerSizeClass}`}
      onClick={() => openMenu && setOpenMenu(null)}
    >
      {/* Single-Row Header */}
      <header className="relative flex shrink-0 items-center justify-between gap-2 border-b border-line bg-white px-3.5 py-2.5 sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="grid size-8 shrink-0 place-items-center rounded-xl bg-brand text-white shadow-2xs">
            <Sparkles size={15} />
          </div>
          <div className="min-w-0">
            <div className="break-words font-display text-sm font-bold leading-tight tracking-tight text-ink">
              SYB Agent
            </div>
            <div className="flex min-w-0 items-center gap-1.5 text-[11px] font-medium text-muted">
              <span className={`size-1.5 shrink-0 rounded-full ${statusDotClass}`} />
              <span className="min-w-0 break-words">{liveStatus}</span>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1" onClick={(e) => e.stopPropagation()}>
          {/* Minimized keeps only Restore and Close in the small bar */}
          {!minimized && (<>
          {/* Layout Width Switcher (Desktop/Tablet) */}
          <div className="relative hidden sm:block">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'layout' ? null : 'layout'))}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-pale/60 px-2.5 text-xs font-medium text-ink transition hover:border-brand/30 hover:bg-white"
              title="Panel size"
            >
              <Columns2 size={13} className="text-muted" />
              <span className="capitalize">{layoutSize}</span>
              <ChevronDown size={12} className="text-muted" />
            </button>

            {openMenu === 'layout' && (
              <div className="absolute right-0 top-10 z-50 w-40 max-w-[calc(100vw-2rem)] rounded-xl border border-line bg-white p-1.5 shadow-xl">
                {[
                  ['compact', 'Compact'],
                  ['wide', 'Wide'],
                  ['full', 'Full screen'],
                ].map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => {
                      setLayoutSize(val);
                      try {
                        localStorage.setItem('syb_chat_layout', val);
                      } catch {
                        // localStorage may be unavailable
                      }
                      setOpenMenu(null);
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition ${
                      layoutSize === val ? 'bg-mint font-semibold text-brand' : 'hover:bg-pale'
                    }`}
                  >
                    <span>{label}</span>
                    {layoutSize === val && <Check size={13} />}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Conversation history */}
          <div>
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'history' ? null : 'history'))}
              title="Conversation history"
              aria-label="Conversation history"
              className={`grid size-8 place-items-center rounded-lg transition hover:bg-pale hover:text-ink ${
                openMenu === 'history' ? 'bg-pale text-ink' : 'text-muted'
              }`}
            >
              <History size={15} />
            </button>

            {openMenu === 'history' && (
              <div className="absolute right-0 top-full z-50 mt-2 flex max-h-[calc(100dvh-6rem)] w-80 max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-xl border border-line bg-white shadow-xl">
                <div className="flex shrink-0 items-center justify-between border-b border-line px-3 py-2.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
                    History
                  </span>
                  <span className="text-[11px] text-muted">
                    {conversations.length} conversation{conversations.length === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="min-h-0 max-h-72 flex-1 overflow-y-auto overscroll-contain">
                  {conversations.length === 0 ? (
                    <div className="px-3 py-6 text-center text-xs text-muted">
                      No saved conversations yet.
                    </div>
                  ) : (
                    conversations.map((conversation) => {
                      const isActive = conversation.id === activeConversationId;
                      const isMine = (conversation.ownerId || 'guest') === (member?.id || 'guest');
                      return (
                        <div
                          key={conversation.id}
                          className={`flex items-start gap-2 border-b border-line/70 px-3 py-2.5 last:border-b-0 ${
                            isActive ? 'bg-mint/50' : 'hover:bg-pale/60'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onOpenConversation?.(conversation);
                              setOpenMenu(null);
                            }}
                            className="min-w-0 flex-1 text-left"
                          >
                            <b className="block break-words text-xs font-semibold text-ink">
                              {conversation.title || 'Conversation'}
                            </b>
                            <span className="mt-0.5 block break-words text-[10px] text-muted">
                              {isAdmin && !isMine ? `${conversation.ownerName || conversation.ownerEmail || 'Team member'} · ` : ''}
                              {(conversation.messages || []).length} messages ·{' '}
                              {new Date(conversation.updatedAt || conversation.createdAt || Date.now()).toLocaleString(
                                'en',
                                { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }
                              )}
                            </span>
                          </button>
                          {(isMine || isAdmin) && (
                            <button
                              type="button"
                              onClick={() => onDeleteConversation?.(conversation.id)}
                              title="Delete conversation"
                              aria-label="Delete conversation"
                              className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-md text-muted transition hover:bg-danger/10 hover:text-danger"
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* New Conversation */}
          <button
            type="button"
            onClick={onNewChat}
            title="New conversation"
            aria-label="New conversation"
            className="grid size-8 place-items-center rounded-lg text-muted transition hover:bg-pale hover:text-ink"
          >
            <SquarePen size={15} />
          </button>

          {/* Preferences */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'prefs' ? null : 'prefs'))}
              title="Preferences"
              aria-label="Preferences"
              className="grid size-8 place-items-center rounded-lg text-muted transition hover:bg-pale hover:text-ink"
            >
              <SlidersHorizontal size={15} />
            </button>

            {openMenu === 'prefs' && (
              <div className="absolute right-0 top-10 z-50 w-64 max-w-[calc(100vw-2rem)] space-y-3 rounded-xl border border-line bg-white p-3.5 shadow-xl">
                <div className="text-[11px] font-bold uppercase tracking-wider text-muted">
                  Preferences
                </div>
                <label className="flex cursor-pointer items-center justify-between gap-2 text-xs text-ink">
                  <span>Always expand thinking</span>
                  <input
                    type="checkbox"
                    checked={alwaysExpandThinking}
                    onChange={(e) => setAlwaysExpandThinking(e.target.checked)}
                    className="size-4 accent-brand"
                  />
                </label>
                <div className="space-y-1.5 border-t border-line pt-2.5">
                  <span className="block text-xs font-medium text-ink">Response style</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      ['detailed', 'Detailed'],
                      ['concise', 'Concise'],
                    ].map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setReplyStyle(val)}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                          replyStyle === val
                            ? 'border-brand bg-mint text-brand'
                            : 'border-line bg-pale text-muted hover:text-ink'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
          </>)}

          {/* Minimize / Restore */}
          {onToggleMinimize && (
            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                onToggleMinimize();
              }}
              className="grid size-8 place-items-center rounded-lg text-muted transition hover:bg-pale hover:text-ink"
              aria-label={minimized ? 'Restore SYB Agent' : 'Minimize SYB Agent'}
              title={minimized ? 'Restore' : 'Minimize'}
            >
              {minimized ? <ChevronUp size={17} /> : <span className="block h-0.5 w-3.5 rounded bg-current" />}
            </button>
          )}

          {/* Close */}
          <button
            type="button"
            onClick={onClose}
            className="grid size-8 place-items-center rounded-lg text-muted transition hover:bg-pale hover:text-ink"
            aria-label="Close SYB Agent"
            title="Close"
          >
            <X size={17} />
          </button>
        </div>
      </header>

      {!minimized && (<>
      {/* Main Content Area: Welcome Canvas or Conversation Feed */}
      <div className="relative min-h-0 flex-1 overflow-hidden bg-pale/40">
        <div
          ref={feedRef}
          onScroll={handleFeedScroll}
          className="h-full touch-pan-y overflow-x-hidden overflow-y-auto overscroll-contain px-3.5 py-5 sm:px-5 sm:py-6"
        >
          {!hasMessages ? (
            <div className="mx-auto flex min-h-full max-w-2xl flex-col items-center justify-center py-2">
              <div className="mb-3 grid size-11 place-items-center rounded-2xl bg-mint text-brand">
                <Sparkles size={20} />
              </div>
              <h2
                className={`text-center font-display font-bold tracking-tight text-ink ${
                  isCompact ? 'text-lg' : 'text-xl sm:text-2xl'
                }`}
              >
                What are we working on today?
              </h2>
              <p className="mt-1.5 max-w-md text-center text-xs leading-relaxed text-muted">
                Ask about <b className="font-semibold text-ink">pending fees</b>,{' '}
                <b className="font-semibold text-ink">follow-ups</b>,{' '}
                <b className="font-semibold text-ink">demos</b>, or{' '}
                <b className="font-semibold text-ink">today&apos;s &amp; week&apos;s schedule</b>.
              </p>

              <div
                className={`mt-5 grid w-full gap-2.5 ${
                  isCompact ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'
                }`}
              >
                {suggestionCards.map((card) => {
                  const Icon = card.icon;
                  return (
                    <button
                      key={card.label}
                      type="button"
                      onClick={() => sendChat(card.prompt)}
                      className="group flex items-center gap-3 rounded-xl border border-line bg-white px-3.5 py-3 text-left shadow-2xs transition hover:border-brand/35 hover:bg-mint/35"
                    >
                      <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-pale text-brand-2 transition group-hover:bg-white">
                        <Icon size={16} />
                      </div>
                      <span className="text-xs font-medium leading-snug text-ink sm:text-[13px]">
                        {card.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="mx-auto w-full max-w-3xl space-y-5">
              {chat.map((m, idx) =>
                m.role === 'user' ? (
                  <UserMessage
                    key={m.id || `user-${idx}`}
                    content={m.content}
                    onEdit={onEditUserMessage ? () => onEditUserMessage(idx) : undefined}
                  />
                ) : (
                  <AssistantMessage
                    key={m.id || `assistant-${idx}`}
                    message={m}
                    isLastAssistant={idx === lastAssistantIdx}
                    onRegenerate={onRegenerate}
                    aiBusy={aiBusy}
                    alwaysExpandThinking={alwaysExpandThinking}
                    isCompact={isCompact}
                  />
                )
              )}

              {pendingAction && (
                <div
                  className={`rounded-2xl border p-4 ${
                    isDestructive
                      ? 'border-danger/30 bg-danger/5'
                      : 'border-gold/30 bg-gold/10'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {isDestructive ? (
                      <AlertTriangle size={15} className="text-danger" />
                    ) : (
                      <Sparkles size={15} className="text-gold" />
                    )}
                    <b
                      className={`font-display text-xs font-bold uppercase tracking-wide ${
                        isDestructive ? 'text-danger' : 'text-gold'
                      }`}
                    >
                      Confirm Update{actionSummaries.length > 1 ? ` · ${actionSummaries.length} changes` : ''}
                    </b>
                  </div>
                  <ul className="mt-2.5 max-h-56 list-disc space-y-1 overflow-y-auto overscroll-contain pl-5 pr-1 text-xs leading-relaxed text-ink">
                    {actionSummaries.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                  <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                    {!canApplyActions && (
                      <span className="mr-auto text-[11px] font-medium text-danger">
                        {accessLabel || 'Sign in with an authorized account to apply changes.'}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setPendingAction(null)}
                      className="rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink transition hover:bg-pale"
                    >
                      Cancel
                    </button>
                    {canApplyActions && (
                      <button
                        type="button"
                        onClick={onConfirmAction}
                        className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white transition ${
                          isDestructive
                            ? 'bg-danger hover:bg-danger/90'
                            : 'bg-brand hover:bg-brand-2'
                        }`}
                      >
                        Confirm &amp; Apply
                      </button>
                    )}
                  </div>
                </div>
              )}

              {lastAppliedUndo && !pendingAction && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-brand/20 bg-mint/60 px-3.5 py-2.5 text-xs text-brand">
                  <span className="font-medium">Changes saved.</span>
                  <button
                    type="button"
                    onClick={onUndoLastAction}
                    className="inline-flex items-center gap-1 rounded-lg border border-brand/25 bg-white px-2.5 py-1 text-[11px] font-semibold text-brand transition hover:bg-pale"
                  >
                    <Undo2 size={12} /> Undo
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {hasMessages && !isNearBottom && (
          <button
            type="button"
            onClick={scrollToLatest}
            className={`absolute bottom-3 left-1/2 z-10 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold shadow-md transition ${
              pendingAction
                ? 'border-brand bg-brand text-white hover:bg-brand-2'
                : 'border-line bg-white text-ink hover:border-brand/30 hover:bg-mint/40'
            }`}
          >
            <ArrowDown size={12} className={pendingAction ? 'text-white' : 'text-brand'} />
            <span>{pendingAction ? 'Confirm update ready' : 'Jump to latest'}</span>
          </button>
        )}
      </div>

      {/* Bottom Composer */}
      <div className="shrink-0 border-t border-line bg-white px-3.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5 sm:px-5 sm:pb-4">
        {hasMessages && !aiBusy && (
          <div className="mx-auto mb-2 flex max-w-3xl flex-wrap gap-1.5">
            {followUpPrompts.map((label) => (
              <button
                key={label}
                type="button"
                onClick={() => sendChat(label)}
                className="rounded-full border border-line bg-pale/70 px-2.5 py-1 text-[11px] font-medium text-muted transition hover:border-brand/30 hover:bg-mint hover:text-brand"
              >
                {label}
              </button>
            ))}
          </div>
        )}

        <div
          className={`mx-auto w-full max-w-3xl rounded-2xl border bg-white shadow-sm transition focus-within:ring-2 focus-within:ring-mint ${
            aiMode === 'goal'
              ? 'border-brand/35 ring-1 ring-brand/10 focus-within:border-brand/60'
              : 'border-line focus-within:border-brand/40'
          }`}
          onClick={(e) => e.stopPropagation()}
        >
          {aiMode === 'goal' && (
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 rounded-t-[15px] border-b border-brand/10 bg-mint/55 px-3.5 py-1.5 text-[11px]">
              <span className="inline-flex items-center gap-1.5 font-semibold text-brand">
                <Target size={12} className="shrink-0 text-brand" />
                <span>Goal Mode</span>
              </span>
              <span className="font-medium text-brand/80">
                {canApplyActions
                  ? 'Auto-retries & verifies until done'
                  : member?.isGuest
                    ? 'Read-only · Sign in to save'
                    : `Read-only for ${member?.role || 'your'} role`}
              </span>
            </div>
          )}

          {queuedMessages.length > 0 && (
            <div className="border-b border-line/70 bg-pale/50 px-3 py-2">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted">
                  <ListChecks size={12} className="text-brand" />
                  <span>Queued messages ({queuedMessages.length})</span>
                </div>
                <span className="text-[10px] text-muted">Sends automatically after the current reply</span>
              </div>
              <div className="space-y-1.5">
                {queuedMessages.map((q, idx) => (
                  <div key={q.id} className="flex items-start gap-2 rounded-lg border border-line bg-white px-2.5 py-2">
                    <span className="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full bg-brand/10 text-[10px] font-bold text-brand">{idx + 1}</span>
                    <p className="min-w-0 flex-1 break-words text-[11px] leading-5 text-ink">{q.content}</p>
                    <div className="flex shrink-0 items-center gap-1">
                      <button type="button" onClick={() => onSendQueuedNow?.(q.id)} className="rounded-md px-1.5 py-1 text-[10px] font-semibold text-brand transition hover:bg-mint" title={aiBusy ? "Move to next in queue (sends after current reply)" : "Send this now"}>{aiBusy ? 'Next' : 'Send'}</button>
                      <button type="button" onClick={() => onEditQueued?.(q.id)} className="rounded-md px-1.5 py-1 text-[10px] font-semibold text-muted transition hover:bg-pale hover:text-ink" title="Edit queued message">Edit</button>
                      <button type="button" onClick={() => onRemoveQueued?.(q.id)} className="grid size-6 place-items-center rounded-md text-muted transition hover:bg-danger/10 hover:text-danger" title="Remove queued message" aria-label="Remove queued message"><X size={12} /></button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="px-3.5 pb-1 pt-2.5" onClick={() => inputRef.current?.focus()}>
            <textarea
              ref={inputRef}
              rows={1}
              className="block w-full resize-none overflow-hidden border-0 bg-transparent p-0 text-[13.5px] leading-6 text-ink outline-none placeholder:text-muted/80"
              placeholder={
                aiMode === 'goal'
                  ? 'Describe the goal you want completed…'
                  : 'Ask anything or describe a task…'
              }
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  if (chatText.trim()) sendChat();
                }
              }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 pb-2.5 pt-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Quick / Detailed / Goal Segmented Toggle */}
              <div
                className="inline-flex items-center rounded-full border border-line/90 bg-pale p-0.5"
                role="group"
                aria-label="Response mode"
              >
                {[
                  ['quick', 'Quick', 'Fast answer or single action'],
                  ['deep', 'Detailed', 'Thorough cross-table analysis'],
                  ['goal', 'Goal', 'Keeps retrying and verifying until completed'],
                ].map(([val, label, hint]) => {
                  const active = aiMode === val;
                  return (
                    <button
                      key={val}
                      type="button"
                      disabled={aiBusy}
                      title={hint}
                      onClick={() => setAiMode(val)}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                        active
                          ? val === 'goal'
                            ? 'bg-brand text-white shadow-xs'
                            : 'bg-white text-brand shadow-2xs ring-1 ring-line/80'
                          : 'text-muted hover:text-ink'
                      }`}
                    >
                      {val === 'goal' && <Target size={11} />}
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Quick Admin Prompts Popover */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu((m) => (m === 'prompts' ? null : 'prompts'))}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                    openMenu === 'prompts'
                      ? 'border-brand bg-mint text-brand'
                      : 'border-line bg-pale/60 text-muted hover:border-brand/30 hover:bg-white hover:text-ink'
                  }`}
                  title="Quick admin prompt starters"
                >
                  <Zap size={11} />
                  <span>Ideas</span>
                </button>

                {openMenu === 'prompts' && (
                  <div className="absolute bottom-9 left-0 z-50 w-64 max-w-[calc(100vw-3rem)] rounded-xl border border-line bg-white p-1.5 shadow-xl">
                    <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-muted">
                      Quick Admin Prompts
                    </div>
                    {quickPromptMenu.map(([title, prompt]) => (
                      <button
                        key={title}
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          sendChat(prompt);
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-medium text-ink transition hover:bg-mint/50 hover:text-brand"
                      >
                        <span className="min-w-0 break-words">{title}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {!isCompact && (
                <span className="hidden text-[11px] text-muted sm:inline">
                  {aiBusy ? 'Enter to queue' : 'Enter to send'}
                </span>
              )}
              {aiBusy ? (
                <>
                  <button
                    id="chat-send"
                    type="button"
                    onClick={() => sendChat()}
                    disabled={!chatText.trim()}
                    className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[11px] font-semibold transition ${
                      chatText.trim()
                        ? 'bg-brand text-white shadow-xs hover:bg-brand-2'
                        : 'border border-line bg-pale text-muted disabled:opacity-100'
                    }`}
                    aria-label="Queue message"
                    title="Queue this message to send after the current reply"
                  >
                    <ArrowUp size={13} />
                    <span>Queue</span>
                  </button>
                  <button
                    type="button"
                    onClick={onStop}
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-danger px-3 text-[11px] font-semibold text-white shadow-xs transition hover:bg-danger/90"
                    title="Stop generating and clear queued messages"
                    aria-label="Stop generating"
                  >
                    <Square size={10} fill="currentColor" />
                    <span>Stop</span>
                  </button>
                </>
              ) : (
                <button
                  id="chat-send"
                  type="button"
                  onClick={() => sendChat()}
                  disabled={!chatText.trim()}
                  className={`grid size-8 shrink-0 place-items-center rounded-full transition ${
                    chatText.trim()
                      ? 'bg-brand text-white shadow-xs hover:bg-brand-2'
                      : 'border border-line bg-pale text-muted disabled:opacity-100'
                  }`}
                  aria-label="Send message"
                >
                  <ArrowUp size={15} />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
      </>)}
    </div>
  );
}
