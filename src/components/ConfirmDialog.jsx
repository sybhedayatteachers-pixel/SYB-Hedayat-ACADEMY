import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, HelpCircle, Info } from 'lucide-react';
import { Button, ModalShell } from './ui.jsx';

/*
 * In-app confirmation / alert dialog.
 *
 * Never use the browser's native window.confirm()/window.alert() - they are
 * blocked in embedded frames, look like "workers.dev says…" and ignore the
 * academy's design. Instead:
 *
 *   const ok = await confirmAction({ title: 'Log out WhatsApp?', message: '…' });
 *   if (!ok) return;
 *
 *   await alertAction({ title: 'Copied', message: 'The message is on your clipboard.' });
 *
 * <ConfirmDialogHost /> is mounted once at the app root and shows one dialog
 * at a time (extra requests wait in a queue). Escape or Cancel resolves false,
 * Enter or the confirm button resolves true.
 */

const TONES = {
  default: { icon: HelpCircle, iconBox: 'bg-mint text-brand', confirmVariant: 'primary' },
  danger: { icon: AlertTriangle, iconBox: 'bg-rose-100 text-rose-600', confirmVariant: 'danger' },
  warning: { icon: AlertTriangle, iconBox: 'bg-amber-100 text-amber-600', confirmVariant: 'primary' },
  info: { icon: Info, iconBox: 'bg-sky-100 text-sky-600', confirmVariant: 'primary' },
  success: { icon: CheckCircle2, iconBox: 'bg-emerald-100 text-emerald-600', confirmVariant: 'primary' },
};

let nextId = 1;
const pending = [];
const listeners = new Set();

function notify() {
  const current = pending[0] || null;
  for (const listener of listeners) listener(current);
}

function settle(id, result) {
  const index = pending.findIndex((item) => item.id === id);
  if (index === -1) return;
  const [item] = pending.splice(index, 1);
  item.resolve(result);
  notify();
}

export function confirmAction(options = {}) {
  return new Promise((resolve) => {
    pending.push({ id: nextId++, options, resolve });
    notify();
  });
}

export function alertAction(options = {}) {
  return confirmAction({ tone: 'info', confirmLabel: 'OK', cancelLabel: null, ...options });
}

export function ConfirmDialogHost() {
  const [current, setCurrent] = useState(null);

  useEffect(() => {
    listeners.add(setCurrent);
    setCurrent(pending[0] || null);
    return () => listeners.delete(setCurrent);
  }, []);

  // Enter confirms while the dialog is open, unless focus is on a control
  // that already handles Enter itself (button, link, input…).
  useEffect(() => {
    if (!current) return undefined;
    const onKeyDown = (event) => {
      if (event.key !== 'Enter' || event.defaultPrevented) return;
      const target = event.target;
      const tag = String(target?.tagName || '').toLowerCase();
      if (['button', 'a', 'input', 'textarea', 'select'].includes(tag) || target?.isContentEditable) return;
      event.preventDefault();
      settle(current.id, true);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [current]);

  if (!current) return null;

  const { options } = current;
  const {
    title = 'Are you sure?',
    message = '',
    confirmLabel = 'Confirm',
    cancelLabel = 'Cancel',
    tone = 'default',
    eyebrow,
  } = options;
  const preset = TONES[tone] || TONES.default;
  const Icon = preset.icon;
  const hasCancel = cancelLabel !== null;
  const cancel = () => settle(current.id, false);
  const confirm = () => settle(current.id, true);

  return (
    <ModalShell
      key={current.id}
      eyebrow={eyebrow}
      title={title}
      onClose={cancel}
      maxWidth="max-w-[440px]"
      footer={
        <>
          {hasCancel && (
            <Button variant="secondary" onClick={cancel}>
              {cancelLabel}
            </Button>
          )}
          <Button variant={preset.confirmVariant} onClick={confirm} autoFocus>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex items-start gap-3">
        <span className={`grid size-10 shrink-0 place-items-center rounded-full ${preset.iconBox}`}>
          <Icon size={20} />
        </span>
        {message ? (
          <p className="min-w-0 flex-1 break-words pt-2 text-sm leading-relaxed text-ink/80">{message}</p>
        ) : null}
      </div>
    </ModalShell>
  );
}
