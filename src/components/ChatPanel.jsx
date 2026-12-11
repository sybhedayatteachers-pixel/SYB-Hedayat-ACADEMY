import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  Check,
  ChevronDown,
  Copy,
  Maximize2,
  Minimize2,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Undo2,
  X,
} from 'lucide-react';
import { describeAiAction, stripStreamingActionBlock } from '../lib/aiEngine.js';
import { copyRichResponse } from '../lib/richCopy.js';
import { FormattedMessage } from './FormattedMessage.jsx';

function formatDuration(ms) {
  const sec = Math.max(0.1, (Number(ms) || 0) / 1000);
  return `${sec.toFixed(1)}s`;
}

function ThinkingBlock({ reasoning, thinkingNow, elapsedMs, hasStartedAnswer }) {
  const [manualOpen, setManualOpen] = useState(null);
  const autoOpen = thinkingNow && !hasStartedAnswer && Boolean(reasoning);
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
    <div className="mb-2">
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
          className="mt-2 max-h-44 overflow-y-auto rounded-xl border border-line bg-pale/80 px-3 py-2.5 text-[12px] leading-relaxed text-muted"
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
    <div className="group flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <div className="grid size-6 shrink-0 place-items-center rounded-lg bg-mint text-brand">
          <Sparkles size={13} />
        </div>
        <span className="font-display text-[12px] font-bold text-ink">Academy AI</span>
        {message.model && (
          <span className="truncate rounded-md border border-line bg-pale px-1.5 py-0.5 text-[10px] font-medium text-muted">
            {message.model.split('/').pop()}
          </span>
        )}
        {!isPending && message.elapsedMs ? (
          <span className="ml-auto text-[10px] tabular-nums text-muted">
            {formatDuration(message.elapsedMs)}
          </span>
        ) : null}
      </div>

      <div className="pl-8">
        {showThinking && (
          <ThinkingBlock
            reasoning={(message.reasoning || '').trim()}
            thinkingNow={isPending && !visibleText}
            elapsedMs={thinkingElapsedMs}
            hasStartedAnswer={Boolean(visibleText)}
          />
        )}

        {message.error ? (
          <div className="rounded-xl border border-danger/25 bg-danger/10 px-3.5 py-2.5 text-[13px] leading-relaxed text-danger">
            {message.content}
          </div>
        ) : visibleText ? (
          <div className="rounded-xl px-0.5 py-0.5">
            <FormattedMessage content={visibleText} streaming={isPending && !hasPendingBlock} />
          </div>
        ) : null}

        {isPending && hasPendingBlock && (
          <div className="mt-2 inline-flex items-center gap-2 rounded-lg border border-gold/25 bg-[#fbf7ec] px-3 py-1.5 text-[11px] font-medium text-gold">
            <Sparkles size={13} className="animate-spin" />
            Preparing database change for your review…
          </div>
        )}

        {!isPending && !message.error && visibleText && (
          <div className="mt-2 flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1 text-[11px] font-medium text-muted transition hover:border-brand/25 hover:bg-pale hover:text-ink"
              title="Copy formatted response (preserves tables, headings & lists)"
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
}) {
  const [expanded, setExpanded] = useState(false);
  const feedRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (feedRef.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight;
    }
  }, [chat, pendingAction]);

  const quickPrompts = useMemo(() => {
    if (selectedRecord) {
      const label = selectedRecord.name || selectedRecord.studentName || selectedRecord.person || selectedRecord.id;
      return [
        `Summarize everything about ${label}`,
        `Check schedule or sync issues for ${label}`,
        `Audit & sync database`,
      ];
    }
    if (currentPage === 'Attendance') {
      return [
        "Summarize today's attendance & overdue sessions",
        "Mark all today's classes present",
        'Which students have pending attendance?',
      ];
    }
    if (currentPage === 'Students') {
      return [
        'List students with due payments',
        'Which enrolled students have missing teacher or time?',
        'Audit & sync database',
      ];
    }
    if (currentPage === 'Schedule') {
      return [
        'Check today & weekly timetable for conflicts',
        'Show free teachers for a 7 PM PKT class',
        "Today's full briefing",
      ];
    }
    return [
      "Today's full briefing",
      'Which attendance marks are pending or overdue?',
      'Audit & sync database',
    ];
  }, [currentPage, selectedRecord]);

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

  return (
    <div
      className={`fixed z-40 flex flex-col overflow-hidden border border-line bg-white shadow-[0_24px_70px_-16px_rgba(23,77,63,0.32)] transition-all duration-200 inset-0 sm:inset-auto sm:bottom-5 sm:right-5 sm:h-[min(690px,calc(100vh-40px))] sm:rounded-2xl ${
        expanded ? 'sm:w-[min(700px,calc(100vw-40px))]' : 'sm:w-[450px]'
      }`}
    >
      {/* Header */}
      <div className="flex items-center gap-2.5 border-b border-line bg-white px-4 py-3">
        <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-mint text-brand">
          <Sparkles size={18} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <b className="truncate font-display text-[14px] font-bold text-ink">
              Academy AI
            </b>
            <span className="rounded-md bg-mint px-1.5 py-0.5 text-[10px] font-semibold text-brand">
              Database & Ops
            </span>
          </div>
          <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted">
            <i
              className={`inline-block size-1.5 rounded-full ${
                aiBusy ? 'animate-pulse bg-gold' : 'bg-[#3b8063]'
              }`}
            />
            {aiBusy ? 'Thinking & streaming…' : `Connected · ${currentPage}`}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onNewChat}
            disabled={aiBusy}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-pale px-2.5 text-[11px] font-semibold text-ink transition hover:bg-mint hover:text-brand disabled:opacity-45"
            title="Start a new chat"
          >
            <Plus size={14} />
            <span className="hidden sm:inline">New</span>
          </button>
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="hidden size-8 place-items-center rounded-lg border-0 bg-transparent text-muted transition hover:bg-pale hover:text-ink sm:grid"
            title={expanded ? 'Compact view' : 'Expand view'}
            aria-label={expanded ? 'Compact view' : 'Expand view'}
          >
            {expanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="grid size-8 place-items-center rounded-lg border-0 bg-transparent text-muted transition hover:bg-pale hover:text-ink"
            aria-label="Close assistant"
          >
            <X size={17} />
          </button>
        </div>
      </div>

      {/* Message Feed */}
      <div ref={feedRef} className="flex-1 space-y-5 overflow-y-auto px-4 py-4">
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
                className={`font-display text-[12px] font-bold uppercase tracking-wide ${
                  isDestructive ? 'text-danger' : 'text-[#755d34]'
                }`}
              >
                Review Database Change
              </b>
            </div>
            <ul className="mt-2.5 list-disc space-y-1 pl-5 text-[12px] leading-relaxed text-ink">
              {actionSummaries.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
            <div className="mt-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                className="rounded-lg border border-line bg-white px-3 py-1.5 text-[12px] font-semibold text-ink transition hover:bg-pale"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={onConfirmAction}
                className={`rounded-lg px-3.5 py-1.5 text-[12px] font-semibold text-white transition ${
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
          <div className="flex items-center justify-between gap-2 rounded-xl border border-brand/20 bg-mint/60 px-3.5 py-2.5 text-[12px] text-brand">
            <span className="font-medium">Database synced with your change.</span>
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

      {/* Contextual Quick Prompts */}
      <div className="flex gap-2 overflow-x-auto border-t border-line/70 bg-pale/50 px-4 py-2 [scrollbar-width:none]">
        {quickPrompts.map((prompt) => (
          <button
            key={prompt}
            type="button"
            disabled={aiBusy}
            onClick={() => {
              setChatText(prompt);
              inputRef.current?.focus();
            }}
            className="whitespace-nowrap rounded-full border border-line bg-white px-3 py-1 text-[11px] font-medium text-ink/80 transition hover:border-brand-2/40 hover:bg-mint hover:text-brand disabled:opacity-45"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Composer */}
      <div className="bg-white px-3.5 pb-2.5 pt-2">
        <div className="flex items-end gap-2 rounded-2xl border border-line bg-pale/60 p-2 transition focus-within:border-brand-2 focus-within:bg-white focus-within:ring-2 focus-within:ring-mint">
          <textarea
            ref={inputRef}
            rows={1}
            className="max-h-32 min-h-[38px] flex-1 resize-none border-0 bg-transparent px-1.5 py-1.5 text-[13px] leading-snug text-ink outline-0 placeholder:text-muted"
            placeholder="Ask anything or request a database update…"
            value={chatText}
            onChange={(e) => {
              setChatText(e.target.value);
              e.target.style.height = 'auto';
              e.target.style.height = `${Math.min(e.target.scrollHeight, 128)}px`;
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (!aiBusy && chatText.trim()) sendChat();
              }
            }}
          />
          {aiBusy ? (
            <button
              type="button"
              onClick={onStop}
              className="grid size-9 shrink-0 place-items-center rounded-xl border-0 bg-danger text-white transition hover:bg-danger/90"
              title="Stop generating"
              aria-label="Stop generating"
            >
              <Square size={14} fill="currentColor" />
            </button>
          ) : (
            <button
              id="chat-send"
              type="button"
              onClick={() => sendChat()}
              disabled={!chatText.trim()}
              className="grid size-9 shrink-0 place-items-center rounded-xl border-0 bg-brand text-white transition hover:bg-brand-2 disabled:opacity-40"
              aria-label="Send message"
            >
              <Send size={15} />
            </button>
          )}
        </div>
        <div className="mt-1.5 text-center text-[10px] text-muted">
          Copy buttons preserve headings, tables, and lists cleanly. All database changes require confirmation.
        </div>
      </div>
    </div>
  );
}
