import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  BarChart3,
  BookOpen,
  Brain,
  CalendarDays,
  CalendarRange,
  Check,
  CheckSquare,
  ChevronDown,
  ClipboardList,
  Columns2,
  Copy,
  Database,
  GraduationCap,
  ListChecks,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Square,
  SquarePen,
  Undo2,
  Users,
  Video,
  X,
} from 'lucide-react';
import { describeAiAction, stripStreamingActionBlock } from '../lib/aiEngine.js';
import { copyRichResponse } from '../lib/richCopy.js';
import { FormattedMessage } from './FormattedMessage.jsx';

const DEFAULT_FALLBACK_MODELS = [
  'meta/muse-ember-1.1',
  'inclusionai/lingsante-3.1-air-vl',
  'z-ai/glm-4.7-flash-free',
  'z-ai/glm-4.6v-flash-free',
  'sapiens-ai/agnes-2.5-flash',
  'dots-studio/dots3-note-prev',
];

const CONTEXT_TABS = [
  { key: 'tasks', label: 'Tasks', icon: CheckSquare },
  { key: 'events', label: 'Events', icon: CalendarRange },
  { key: 'intake', label: 'Intake', icon: ClipboardList },
  { key: 'students', label: 'Students', icon: GraduationCap },
  { key: 'teachers', label: 'Teachers', icon: BookOpen },
  { key: 'sessions', label: 'Attendance', icon: ListChecks },
  { key: 'slots', label: 'Schedule', icon: CalendarDays },
  { key: 'demos', label: 'Demos', icon: Video },
  { key: 'leads', label: 'Leads', icon: Users },
  { key: 'zoom', label: 'Zoom', icon: Database },
];

function formatDuration(ms) {
  const sec = Math.max(0.1, (Number(ms) || 0) / 1000);
  return `${sec.toFixed(1)}s`;
}

function shortModelName(model) {
  if (!model || model === 'auto') return 'Auto';
  return String(model).split('/').pop();
}

function ThinkingBlock({
  reasoning,
  thinkingNow,
  elapsedMs,
  hasStartedAnswer,
  alwaysExpandThinking,
}) {
  const [manualOpen, setManualOpen] = useState(null);
  const autoOpen = alwaysExpandThinking || (thinkingNow && !hasStartedAnswer && Boolean(reasoning));
  const isOpen = manualOpen !== null ? manualOpen : autoOpen;
  const scrollRef = useRef(null);

  useEffect(() => {
    if (isOpen && thinkingNow && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [reasoning, isOpen, thinkingNow]);

  const label = thinkingNow
    ? reasoning
      ? `Thinking · ${formatDuration(elapsedMs)}`
      : `Analyzing academy data · ${formatDuration(elapsedMs)}`
    : `Thought for ${formatDuration(elapsedMs)}`;

  return (
    <div className="mb-2.5">
      <button
        type="button"
        onClick={() => setManualOpen((v) => (v === null ? !isOpen : !v))}
        className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${
          thinkingNow
            ? 'border-brand/25 bg-mint/60 text-brand'
            : 'border-line bg-pale text-muted hover:border-brand/20 hover:text-ink'
        }`}
      >
        <Brain size={13} className={thinkingNow ? 'animate-pulse text-brand' : 'text-muted'} />
        <span className="tabular-nums">{label}</span>
        {reasoning && (
          <ChevronDown
            size={13}
            className={`transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
          />
        )}
      </button>

      {isOpen && reasoning && (
        <div
          ref={scrollRef}
          className="mt-2 max-h-48 overflow-y-auto rounded-xl border border-line bg-pale/80 px-3.5 py-2.5 text-[12px] leading-relaxed text-muted"
        >
          <div className="whitespace-pre-wrap font-sans">{reasoning}</div>
        </div>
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

  const showThinking =
    isPending || Boolean((message.reasoning || '').trim()) || Boolean(message.thinkingMs);

  const handleCopy = async () => {
    const ok = await copyRichResponse(visibleText || message.content || '');
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="group flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="grid size-6 shrink-0 place-items-center rounded-lg bg-mint text-brand">
          <Sparkles size={13} />
        </div>
        <span className="font-display text-[12px] font-bold text-ink">SYB Agent</span>
        {message.model && (
          <span className="rounded-md border border-line bg-pale px-1.5 py-0.5 text-[10px] font-medium text-muted">
            {shortModelName(message.model)}
          </span>
        )}
        {!isPending && message.elapsedMs ? (
          <span className="ml-auto text-[11px] tabular-nums text-muted">
            {formatDuration(message.elapsedMs)}
          </span>
        ) : null}
      </div>

      <div className="pl-0 sm:pl-8">
        {showThinking && (
          <ThinkingBlock
            reasoning={(message.reasoning || '').trim()}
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
          <div className="rounded-xl py-0.5">
            <FormattedMessage content={visibleText} streaming={isPending && !hasPendingBlock} />
          </div>
        ) : null}

        {isPending && hasPendingBlock && (
          <div className="mt-2 inline-flex items-center gap-2 rounded-lg border border-gold/25 bg-[#fbf7ec] px-3 py-1.5 text-[11px] font-medium text-gold">
            <Sparkles size={13} className="animate-spin" />
            Preparing your update for confirmation…
          </div>
        )}

        {!isPending && !message.error && visibleText && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1 text-[11px] font-medium text-muted transition hover:border-brand/25 hover:bg-pale hover:text-ink"
              title="Copy formatted response (preserves headings, tables & lists)"
            >
              {copied ? <Check size={12} className="text-brand" /> : <Copy size={12} />}
              {copied ? 'Copied with formatting' : 'Copy'}
            </button>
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
  onClose,
  data,
  currentPage,
  selectedRecord,
  aiMode,
  setAiMode,
  preferredModel,
  setPreferredModel,
  focusTables,
  setFocusTables,
  replyStyle,
  setReplyStyle,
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
  const [availableModels, setAvailableModels] = useState(DEFAULT_FALLBACK_MODELS);
  const [openMenu, setOpenMenu] = useState(null); // 'model' | 'layout' | 'prefs' | 'tabs' | 'mode' | null
  const [alwaysExpandThinking, setAlwaysExpandThinking] = useState(false);

  const feedRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    fetch('/api/ai')
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (Array.isArray(json?.models) && json.models.length) {
          setAvailableModels(json.models);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (feedRef.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight;
    }
  }, [chat, pendingAction]);

  const suggestionCards = useMemo(() => {
    if (selectedRecord) {
      const label =
        selectedRecord.name || selectedRecord.studentName || selectedRecord.person || selectedRecord.id;
      return [
        {
          icon: Search,
          label: `Review ${label}'s complete status`,
          prompt: `Give me a complete summary of ${label} (${selectedRecord.id}) including schedule, teacher, attendance rate, and any issues.`,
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
          prompt: `Show ${label} (${selectedRecord.id}) fee payment status, any pending dues, and open follow-ups or next actions.`,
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
          prompt: 'Which enrolled students are missing an assigned teacher, class time, or weekly slot?',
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

  const followUpPrompts = useMemo(
    () => ["Today's briefing", 'Due payments', 'Follow-ups due', 'Add a demo'],
    []
  );

  const actionSummaries = useMemo(
    () => (pendingAction ? describeAiAction(pendingAction, data) : []),
    [pendingAction, data]
  );

  const isDestructive =
    pendingAction?.action === 'delete_record' ||
    (pendingAction?.action === 'batch_actions' &&
      pendingAction.actions?.some((a) => a.action === 'delete_record'));

  const lastAssistantIdx = useMemo(() => {
    for (let i = chat.length - 1; i >= 0; i--) {
      if (chat[i].role === 'assistant') return i;
    }
    return -1;
  }, [chat]);

  const toggleFocusTable = (key) => {
    setFocusTables((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const containerSizeClass =
    layoutSize === 'full'
      ? 'inset-0 sm:inset-4 sm:rounded-2xl'
      : layoutSize === 'wide'
        ? 'inset-0 sm:inset-auto sm:bottom-4 sm:right-4 sm:h-[min(740px,calc(100vh-32px))] sm:w-[min(860px,calc(100vw-32px))] sm:rounded-2xl'
        : 'inset-0 sm:inset-auto sm:bottom-4 sm:right-4 sm:h-[min(680px,calc(100vh-32px))] sm:w-[min(440px,calc(100vw-32px))] sm:rounded-2xl';

  const activeModelBadge =
    preferredModel === 'auto'
      ? `Auto · ${shortModelName(availableModels[0])}`
      : shortModelName(preferredModel);

  const lastMsg = chat[chat.length - 1];
  const liveStatus = !aiBusy
    ? 'Ready'
    : lastMsg?.pending && !lastMsg?.content
      ? 'Thinking…'
      : 'Writing…';

  const hasMessages = chat.length > 0;

  return (
    <div
      className={`fixed z-40 flex flex-col overflow-hidden border border-line bg-white shadow-[0_24px_80px_-18px_rgba(23,77,63,0.34)] transition-all duration-200 ${containerSizeClass}`}
      onClick={() => openMenu && setOpenMenu(null)}
    >
      {/* Row 1: Brand Title Bar */}
      <div className="flex items-center justify-between border-b border-line bg-white px-4 py-2.5 sm:px-5">
        <div className="flex items-center gap-2.5">
          <div className="grid size-7 place-items-center rounded-lg bg-mint text-brand">
            <Sparkles size={15} />
          </div>
          <span className="font-display text-sm font-bold tracking-tight text-ink">
            SYB Agent
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="grid size-8 place-items-center rounded-lg border-0 bg-transparent text-muted transition hover:bg-pale hover:text-ink"
          aria-label="Close SYB Agent"
        >
          <X size={18} />
        </button>
      </div>

      {/* Row 2: Claude-Style Control Toolbar (Zero horizontal overflow) */}
      <div className="relative flex flex-wrap items-center justify-between gap-2 border-b border-line bg-pale/70 px-4 py-2 sm:px-5">
        {/* Model Selector Pill */}
        <div className="relative min-w-0" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => setOpenMenu((m) => (m === 'model' ? null : 'model'))}
            className="inline-flex h-8 max-w-[190px] items-center gap-1.5 rounded-full border border-line bg-white px-3 text-xs font-medium text-ink shadow-2xs transition hover:border-brand/30 sm:max-w-[230px]"
          >
            <Sparkles size={12} className="shrink-0 text-gold" />
            <span className="min-w-0 truncate">{activeModelBadge}</span>
            <ChevronDown size={13} className="shrink-0 text-muted" />
          </button>

          {openMenu === 'model' && (
            <div className="absolute left-0 top-10 z-50 w-72 rounded-xl border border-line bg-white p-1.5 shadow-xl">
              <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-muted">
                Assistant Model
              </div>
              <button
                type="button"
                onClick={() => {
                  setPreferredModel('auto');
                  setOpenMenu(null);
                }}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition ${
                  preferredModel === 'auto' ? 'bg-mint font-semibold text-brand' : 'hover:bg-pale'
                }`}
              >
                <div>
                  <div className="font-semibold">Auto (Recommended)</div>
                  <div className="text-[10px] text-muted">Automatically picks the best available model</div>
                </div>
                {preferredModel === 'auto' && <Check size={14} className="text-brand" />}
              </button>
              <div className="my-1 border-t border-line" />
              {availableModels.map((model) => (
                <button
                  key={model}
                  type="button"
                  onClick={() => {
                    setPreferredModel(model);
                    setOpenMenu(null);
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition ${
                    preferredModel === model ? 'bg-mint font-semibold text-brand' : 'hover:bg-pale'
                  }`}
                >
                  <span className="truncate">{shortModelName(model)}</span>
                  {preferredModel === model && <Check size={14} className="shrink-0 text-brand" />}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right Controls: Status, Layout Width, New Chat, Preferences */}
        <div className="ml-auto flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
          <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-medium text-muted">
            <i
              className={`size-2 rounded-full ${
                aiBusy ? 'animate-pulse bg-gold' : 'bg-[#3b8063]'
              }`}
            />
            {liveStatus}
          </span>

          {/* Layout Width Switcher */}
          <div className="relative hidden sm:block">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'layout' ? null : 'layout'))}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 text-xs font-medium text-ink transition hover:border-brand/30"
              title="Panel width"
            >
              <Columns2 size={13} className="text-muted" />
              <span className="capitalize">{layoutSize}</span>
              <ChevronDown size={12} className="text-muted" />
            </button>

            {openMenu === 'layout' && (
              <div className="absolute right-0 top-10 z-50 w-40 rounded-xl border border-line bg-white p-1.5 shadow-xl">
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

          {/* New Chat */}
          <button
            type="button"
            onClick={onNewChat}
            disabled={aiBusy}
            title="New conversation"
            className="grid size-8 place-items-center rounded-lg border border-transparent text-muted transition hover:border-line hover:bg-white hover:text-ink disabled:opacity-45"
          >
            <SquarePen size={15} />
          </button>

          {/* Preferences */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'prefs' ? null : 'prefs'))}
              title="Agent preferences"
              className="grid size-8 place-items-center rounded-lg border border-transparent text-muted transition hover:border-line hover:bg-white hover:text-ink"
            >
              <SlidersHorizontal size={15} />
            </button>

            {openMenu === 'prefs' && (
              <div className="absolute right-0 top-10 z-50 w-64 space-y-3 rounded-xl border border-line bg-white p-3.5 shadow-xl">
                <div className="text-[11px] font-bold uppercase tracking-wider text-muted">
                  Agent Preferences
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
        </div>
      </div>

      {/* Main Content Area: Empty Welcome Canvas OR Conversation Feed */}
      <div ref={feedRef} className="flex-1 overflow-y-auto bg-pale/35 px-4 py-6 sm:px-6">
        {!hasMessages ? (
          <div className="mx-auto flex min-h-full max-w-2xl flex-col items-center justify-center py-4">
            <h2
              className={`text-center font-display font-bold tracking-tight text-ink ${
                layoutSize === 'compact' ? 'text-xl' : 'text-2xl sm:text-[28px]'
              }`}
            >
              What are we working on today?
            </h2>

            {/* 2x2 Responsive Grid (ZERO horizontal scrollbars, sends immediately on click!) */}
            <div className="mt-6 grid w-full grid-cols-1 gap-2.5 sm:grid-cols-2">
              {suggestionCards.map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.label}
                    type="button"
                    disabled={aiBusy}
                    onClick={() => sendChat(card.prompt)}
                    className="group flex items-center gap-3 rounded-xl border border-line bg-white px-4 py-3.5 text-left shadow-2xs transition hover:border-brand/35 hover:bg-mint/35 disabled:opacity-50"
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

            <p className="mt-5 text-center text-xs text-muted">
              Ask about <b className="font-semibold text-ink">pending fees</b>,{' '}
              <b className="font-semibold text-ink">follow-ups</b>,{' '}
              <b className="font-semibold text-ink">demos</b>, or{' '}
              <b className="font-semibold text-ink">today's & week's schedule</b> — the agent does the rest.
            </p>
          </div>
        ) : (
          <div className="mx-auto w-full max-w-3xl space-y-6">
            {chat.map((m, idx) =>
              m.role === 'user' ? (
                <div key={idx} className="flex justify-end">
                  <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-brand px-4 py-2.5 text-[13px] leading-relaxed text-white shadow-xs">
                    {m.content}
                  </div>
                </div>
              ) : (
                <AssistantMessage
                  key={idx}
                  message={m}
                  isLastAssistant={idx === lastAssistantIdx}
                  onRegenerate={onRegenerate}
                  aiBusy={aiBusy}
                  alwaysExpandThinking={alwaysExpandThinking}
                />
              )
            )}

            {pendingAction && (
              <div
                className={`rounded-2xl border p-4 ${
                  isDestructive
                    ? 'border-danger/30 bg-danger/5'
                    : 'border-gold/30 bg-[#fbf7ec]'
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
                      isDestructive ? 'text-danger' : 'text-[#755d34]'
                    }`}
                  >
                    Confirm Update
                  </b>
                </div>
                <ul className="mt-2.5 list-disc space-y-1 pl-5 text-xs leading-relaxed text-ink">
                  {actionSummaries.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
                <div className="mt-3 flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPendingAction(null)}
                    className="rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink transition hover:bg-pale"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={onConfirmAction}
                    className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white transition ${
                      isDestructive
                        ? 'bg-danger hover:bg-danger/90'
                        : 'bg-brand hover:bg-brand-2'
                    }`}
                  >
                    Confirm & Apply
                  </button>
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

      {/* Bottom Composer Card */}
      <div className="border-t border-line bg-pale/45 px-4 pb-3 pt-2.5 sm:px-6 sm:pb-4">
        {/* Wrapping Quick Follow-Up Pills when in active chat (Zero horizontal scrollbar!) */}
        {hasMessages && !aiBusy && (
          <div className="mx-auto mb-2 flex max-w-3xl flex-wrap gap-1.5">
            {followUpPrompts.map((label) => (
              <button
                key={label}
                type="button"
                onClick={() => sendChat(label)}
                className="rounded-full border border-line bg-white px-3 py-1 text-[11px] font-medium text-muted transition hover:border-brand/30 hover:bg-mint hover:text-brand"
              >
                {label}
              </button>
            ))}
          </div>
        )}

        <div
          className="mx-auto w-full max-w-3xl rounded-2xl border border-line bg-white p-3 shadow-sm transition focus-within:border-brand-2/50 focus-within:ring-2 focus-within:ring-mint"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Attached Focus Tabs */}
          {focusTables.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {focusTables.map((key) => {
                const meta = CONTEXT_TABS.find((t) => t.key === key);
                if (!meta) return null;
                return (
                  <span
                    key={key}
                    className="inline-flex items-center gap-1.5 rounded-full border border-brand/20 bg-mint/70 px-2.5 py-0.5 text-[11px] font-semibold text-brand"
                  >
                    <span>{meta.label}</span>
                    <button
                      type="button"
                      onClick={() => toggleFocusTable(key)}
                      className="text-brand/70 hover:text-brand"
                      aria-label={`Remove ${meta.label}`}
                    >
                      <X size={11} />
                    </button>
                  </span>
                );
              })}
            </div>
          )}

          <textarea
            ref={inputRef}
            rows={2}
            className="max-h-36 min-h-[44px] w-full resize-none border-0 bg-transparent px-1 py-0.5 text-[13px] leading-relaxed text-ink outline-0 placeholder:text-muted"
            placeholder="Ask about fees, follow-ups, demos, schedule, or type a task…"
            value={chatText}
            onChange={(e) => {
              setChatText(e.target.value);
              e.target.style.height = 'auto';
              e.target.style.height = `${Math.min(e.target.scrollHeight, 144)}px`;
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (!aiBusy && chatText.trim()) sendChat();
              }
            }}
          />

          {/* Composer Bottom Action Bar (Wraps cleanly on narrow phones) */}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-1.5">
              {/* + Focus section */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu((m) => (m === 'tabs' ? null : 'tabs'))}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-pale px-3 text-xs font-medium text-ink transition hover:border-brand/30 hover:bg-mint/50"
                >
                  <Plus size={13} />
                  <span>Focus section</span>
                </button>

                {openMenu === 'tabs' && (
                  <div className="absolute bottom-10 left-0 z-50 w-56 rounded-xl border border-line bg-white p-2 shadow-xl">
                    <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-muted">
                      Focus on section
                    </div>
                    <div className="mt-1 space-y-0.5">
                      {CONTEXT_TABS.map((t) => {
                        const Icon = t.icon;
                        const active = focusTables.includes(t.key);
                        return (
                          <button
                            key={t.key}
                            type="button"
                            onClick={() => toggleFocusTable(t.key)}
                            className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition ${
                              active ? 'bg-mint font-semibold text-brand' : 'hover:bg-pale'
                            }`}
                          >
                            <span className="inline-flex items-center gap-2">
                              <Icon size={13} />
                              {t.label}
                            </span>
                            {active && <Check size={13} />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Mode Selector */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenu((m) => (m === 'mode' ? null : 'mode'))}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-white px-3 text-xs font-medium text-ink transition hover:border-brand/30"
                >
                  <span>{aiMode === 'deep' ? 'Detailed Mode' : 'Quick'}</span>
                  <ChevronDown size={12} className="text-muted" />
                </button>

                {openMenu === 'mode' && (
                  <div className="absolute bottom-10 left-0 z-50 w-56 rounded-xl border border-line bg-white p-1.5 shadow-xl">
                    {[
                      ['quick', 'Quick', 'Fast answers & single updates'],
                      ['deep', 'Detailed Mode', 'Thorough checks & multi-step updates'],
                    ].map(([val, title, desc]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => {
                          setAiMode(val);
                          setOpenMenu(null);
                        }}
                        className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition ${
                          aiMode === val ? 'bg-mint font-semibold text-brand' : 'hover:bg-pale'
                        }`}
                      >
                        <div>
                          <div className="font-semibold">{title}</div>
                          <div className="text-[10px] text-muted">{desc}</div>
                        </div>
                        {aiMode === val && <Check size={13} className="shrink-0 text-brand" />}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {aiBusy ? (
                <button
                  type="button"
                  onClick={onStop}
                  className="grid size-8 shrink-0 place-items-center rounded-full border-0 bg-danger text-white transition hover:bg-danger/90"
                  title="Stop generating"
                  aria-label="Stop generating"
                >
                  <Square size={13} fill="currentColor" />
                </button>
              ) : (
                <button
                  id="chat-send"
                  type="button"
                  onClick={() => sendChat()}
                  disabled={!chatText.trim()}
                  className="grid size-8 shrink-0 place-items-center rounded-full border-0 bg-brand text-white transition hover:bg-brand-2 disabled:opacity-35"
                  aria-label="Send message"
                >
                  <ArrowUp size={16} />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
