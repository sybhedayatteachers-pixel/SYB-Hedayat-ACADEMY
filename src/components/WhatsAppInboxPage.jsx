import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  Check,
  CheckCheck,
  Download,
  ExternalLink,
  FileText,
  Globe,
  History,
  Image as ImageIcon,
  LoaderCircle,
  LogOut,
  MessageCircle,
  Mic,
  PauseCircle,
  Phone,
  PlayCircle,
  QrCode,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Smile,
  Users,
  Video,
  X,
} from 'lucide-react';
import { Badge, Button, Card, CardHeader, EmptyState, ListSkeleton, PageHeader } from './ui.jsx';
import { usePermissions } from '../lib/permissions.js';
import { downloadCsv } from '../lib/csvExport.js';
import { WhatsAppText } from './WhatsAppText.jsx';
import { confirmAction } from './ConfirmDialog.jsx';
import { buildPaymentShareText } from '../lib/constants.js';
import { leadCoursesText, leadDemoDetailsText, leadGreetingText, leadPaymentText } from '../lib/leadMessages.js';

const API_BASE = (import.meta.env.VITE_WHATSAPP_BOT_API || '/api/whatsapp').replace(/\/+$/, '');
const API_TOKEN = String(import.meta.env.VITE_WHATSAPP_BOT_TOKEN || '').trim();
const api = (p) => {
  const full = `${API_BASE}${p}`;
  if (!API_TOKEN) return full;
  return `${full}${full.includes('?') ? '&' : '?'}token=${encodeURIComponent(API_TOKEN)}`;
};

// One-click replies for the inbox, built from the same texts as Lead Messages.
// Each reply is a toggle: clicking it inserts the text, clicking it again removes
// exactly that text, so nothing has to be deleted by hand.
const EXTRA_QUICK_TEXTS = {
  zoom: 'Please install *Zoom* on your phone or computer before the demo class - we will share the meeting link before class.',
  closing: 'JazakAllah Khair! If you have any questions, just ask. We look forward to hearing from you.',
};

const QUICK_REPLIES = [
  { label: 'Greeting', build: () => leadGreetingText() },
  { label: 'Courses', build: () => leadCoursesText() },
  { label: 'Demo details', build: () => leadDemoDetailsText() },
  { label: 'Fee plans', build: () => leadPaymentText() },
  { label: 'Bank details', build: () => buildPaymentShareText({ includePlans: false }) },
  { label: 'Fee + bank', build: () => buildPaymentShareText() },
  { label: 'Zoom note', build: () => EXTRA_QUICK_TEXTS.zoom },
  { label: 'Closing', build: () => EXTRA_QUICK_TEXTS.closing },
];

const PERSON_KIND_LABELS = {
  student: 'Enrolled student',
  demo: 'Demo student',
  lead: 'Lead',
  intake: 'Enrollment intake',
  teacher: 'Teacher',
  staff: 'Academy staff',
};
const EMOJIS = [
  '😊', '🙂', '😉', '😍', '🥰', '🤗', '😅', '😴',
  '👍', '👎', '🙏', '🤲', '👋', '☝️', '💪', '🤝',
  '❤️', '✅', '❌', '⏰', '📅', '📚', '📖', '📝',
  '💰', '🎓', '🎉', '✨', '⭐', '🌙', '🕌', '🕋',
  '🔔', '📞', '✉️', '💬', '➡️', '⬅️', '🎯', '🚀',
];

function fmtTime(ts) {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleTimeString('en-PK', { timeZone: 'Asia/Karachi', hour: 'numeric', minute: '2-digit', hour12: true });
  } catch { return ''; }
}
function fmtDay(ts) {
  if (!ts) return '';
  try {
    const d = new Date(ts);
    const today = new Date();
    const day = (x) => x.toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
    if (day(d) === day(today)) return 'Today';
    const y = new Date(today); y.setDate(y.getDate() - 1);
    if (day(d) === day(y)) return 'Yesterday';
    return d.toLocaleDateString('en-PK', { timeZone: 'Asia/Karachi', month: 'short', day: 'numeric', year: 'numeric' });
  } catch { return ''; }
}
function jidLabel(jid = '') {
  const s = String(jid);
  if (s.endsWith('@g.us')) return s.replace(/@g\.us$/i, '');
  return s.replace(/@s\.whatsapp\.net$/i, '').replace(/@lid$/i, '').replace(/@c\.us$/i, '').replace(/^\+/, '');
}
function isGroup(jid = '') { return String(jid).endsWith('@g.us'); }

function formatPhone(digits) {
  const d = String(digits || '').replace(/[^0-9]/g, '');
  if (!d) return '';
  if (d.startsWith('92') && d.length === 12) return `+92 ${d.slice(2, 5)} ${d.slice(5)}`;
  if (d.startsWith('0') && d.length === 11) return `0${d.slice(1, 4)} ${d.slice(4)}`;
  return `+${d}`;
}

function chatLabel(c) {
  if (!c) return '';
  if (c.name) return c.name;
  const byNumber = formatPhone(c.number);
  if (byNumber) return byNumber;
  if (isGroup(c.jid)) return jidLabel(c.jid);
  return 'WhatsApp user';
}

function prettyText(m) {
  const t = String(m?.text || '').trim();
  if (t && !/^\[[a-z]+\]$/i.test(t)) return t;
  if (m.type === 'image') return 'Photo';
  if (m.type === 'audio') return 'Voice message';
  if (m.type === 'video') return 'Video';
  if (m.type === 'document') return m.fileName || 'Document';
  if (m.type === 'sticker') return 'Sticker';
  return t;
}

// A message that is only emojis (WhatsApp shows those bigger).
const EMOJI_ONLY_RE = /^(?:[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}\u{1F1E6}-\u{1F1FF}\u{20E3}\s])+$/u;
function isEmojiOnly(text) {
  const t = String(text || '').trim();
  return Boolean(t) && t.length <= 24 && EMOJI_ONLY_RE.test(t);
}

function Avatar({ jid = '', group = false, size = 'md' }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => { setBroken(false); }, [jid]);
  const box = `grid shrink-0 place-items-center overflow-hidden rounded-full bg-mint text-brand ${size === 'lg' ? 'size-11' : 'size-10'}`;
  if (jid && !broken) {
    return (
      <div className={box}>
        <img
          src={api(`/api/avatar?jid=${encodeURIComponent(jid)}`)}
          alt=""
          loading="lazy"
          onError={() => setBroken(true)}
          className="size-full object-cover"
        />
      </div>
    );
  }
  return <div className={box}>{group ? <Users size={17} /> : <MessageCircle size={17} />}</div>;
}

function Ticks({ status }) {
  if (status === 'read') return <CheckCheck size={13} className="text-[#53bdeb]" />;
  if (status === 'delivered') return <CheckCheck size={13} className="text-[#8696a0]" />;
  return <Check size={13} className="text-[#8696a0]" />;
}

function MessageMedia({ m }) {
  const src = m.media ? `${API_BASE}/api/media/${encodeURIComponent(m.media)}` : '';
  if (!src) {
    if (m.type === 'image') return <div className="flex items-center gap-1.5 text-[11px] italic opacity-70"><ImageIcon size={13} /> Photo</div>;
    if (m.type === 'audio') return <div className="flex items-center gap-1.5 text-[11px] italic opacity-70"><Mic size={13} /> Voice message</div>;
    if (m.type === 'document') return <div className="flex items-center gap-1.5 text-[11px] italic opacity-70"><FileText size={13} /> Document</div>;
    if (m.type === 'sticker') return <div className="text-[11px] italic opacity-70">Sticker</div>;
    return null;
  }
  if (m.type === 'image' || m.type === 'sticker') {
    return <img src={src} alt={m.text || 'Image'} className="mb-1 max-h-64 w-auto max-w-full rounded-lg object-contain" loading="lazy" />;
  }
  if (m.type === 'audio') {
    return <audio controls src={src} className="mb-1 max-w-full" preload="none" />;
  }
  if (m.type === 'video') {
    return <video controls src={src} className="mb-1 max-h-64 w-auto max-w-full rounded-lg" preload="metadata" />;
  }
  return (
    <a href={src} target="_blank" rel="noreferrer" className="mb-1 flex items-center gap-2 rounded-lg border border-line bg-white/70 px-2.5 py-2 text-[11px] font-semibold text-brand hover:bg-white">
      <FileText size={16} className="shrink-0" /> <span className="min-w-0 flex-1 break-words">{m.fileName || m.text || 'Document'}</span>
      <Download size={13} className="ml-auto" />
    </a>
  );
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export function WhatsAppInboxPage({ onNotify, initialTab = 'inbox' }) {
  const { canEdit, canManageStaff, can } = usePermissions();
  const canControl = canEdit || canManageStaff;
  const canExport = can ? can('messaging') : canControl;

  const [tab, setTab] = useState(initialTab === 'web' ? 'web' : 'inbox');
  const [status, setStatus] = useState(null);
  const [chats, setChats] = useState([]);
  const [activeJid, setActiveJid] = useState('');
  const [messages, setMessages] = useState([]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All');
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [webKey, setWebKey] = useState(0);
  const [webState, setWebState] = useState('checking'); // checking | ready | unavailable
  const [attachment, setAttachment] = useState(null); // { file, dataUrl, kind }
  const [pausedChats, setPausedChats] = useState([]); // chats where the bot stays quiet
  const [person, setPerson] = useState(null); // academy record of this chat's number
  const bottomRef = useRef(null);
  const fileRef = useRef(null);
  const imageRef = useRef(null);
  const composerRef = useRef(null);

  const connected = status?.status === 'connected';
  const connectionState = status?.status || 'connecting';
  const loggedOut = connectionState === 'logged_out';
  const statusLabel = connected
    ? 'Connected'
    : loggedOut
      ? 'Logged out'
      : connectionState === 'qr'
        ? 'Scan QR code'
        : connectionState === 'disconnected'
          ? 'Reconnecting'
          : connectionState === 'error'
            ? 'Connection problem'
            : 'Connecting';

  const load = async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const [sRes, cRes, pRes] = await Promise.all([
        fetch(api('/api/status'), { cache: 'no-store' }),
        fetch(api('/api/chats'), { cache: 'no-store' }),
        fetch(api('/api/paused-chats'), { cache: 'no-store' }),
      ]);
      const sJson = await sRes.json().catch(() => ({}));
      const cJson = await cRes.json().catch(() => ({}));
      const pJson = await pRes.json().catch(() => ({}));
      if (!sRes.ok) throw new Error(sJson.error || 'Could not load WhatsApp status');
      setStatus(sJson);
      if (pRes.ok && Array.isArray(pJson.chats)) setPausedChats(pJson.chats);
      const isConnected = sJson.status === 'connected';
      // Chats and messages are only shown while WhatsApp is actually connected.
      const list = isConnected && Array.isArray(cJson.chats) ? cJson.chats : [];
      setChats(list);
      setError('');
      if (!isConnected) {
        setActiveJid('');
        setMessages((prev) => (prev.length ? [] : prev));
      } else {
        setActiveJid((cur) => (cur && list.some((c) => c.jid === cur) ? cur : (list[0]?.jid || '')));
      }
    } catch (e) {
      setError(e?.message || 'Could not reach WhatsApp service.');
    } finally {
      if (!quiet) setLoading(false);
    }
  };

  useEffect(() => { load(); const t = setInterval(() => load(true), 8000); return () => clearInterval(t); }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!status?.qr) { setQrDataUrl(''); return; }
      try {
        const url = await QRCode.toDataURL(status.qr, { margin: 1, width: 240, color: { dark: '#128C7E', light: '#ffffff' } });
        if (!cancelled) setQrDataUrl(url);
      } catch { if (!cancelled) setQrDataUrl(''); }
    })();
    return () => { cancelled = true; };
  }, [status?.qr]);

  useEffect(() => {
    if (!activeJid || !connected) { setMessages([]); return; }
    let cancelled = false;
    fetch(api(`/api/messages?jid=${encodeURIComponent(activeJid)}&limit=300`), { cache: 'no-store' })
      .then((r) => r.json())
      .then((json) => { if (!cancelled) setMessages(Array.isArray(json.messages) ? json.messages : []); })
      .catch(() => { if (!cancelled) setMessages([]); });
    fetch(api('/api/read'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jid: activeJid }),
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [activeJid, connected, status?.updatedAt]);

  const filteredChats = useMemo(() => {
    let list = chats;
    if (filter === 'Unread') list = list.filter((c) => c.unread > 0);
    if (filter === 'Groups') list = list.filter((c) => isGroup(c.jid));
    const q = query.trim().toLowerCase();
    if (q) list = list.filter((c) => chatLabel(c).toLowerCase().includes(q) || String(c.number || '').includes(q) || String(c.lastText || '').toLowerCase().includes(q));
    return list;
  }, [chats, filter, query]);

  const activeChat = useMemo(() => chats.find((c) => c.jid === activeJid) || null, [chats, activeJid]);

  const pausedEntry = useMemo(() => {
    if (!activeChat) return null;
    return pausedChats.find((p) => p.jid === activeChat.jid || (activeChat.number && p.number === activeChat.number)) || null;
  }, [pausedChats, activeChat]);

  // Who is writing (student, teacher, staff, lead...) - from the bot's academy data.
  useEffect(() => {
    const phone = activeChat?.number;
    if (!phone) { setPerson(null); return undefined; }
    let cancelled = false;
    fetch(api(`/api/person?phone=${encodeURIComponent(phone)}`), { cache: 'no-store' })
      .then((r) => r.json())
      .then((json) => { if (!cancelled) setPerson(json.person || null); })
      .catch(() => { if (!cancelled) setPerson(null); });
    return () => { cancelled = true; };
  }, [activeChat?.number]);

  const setBotPaused = async (paused) => {
    if (!canControl || !activeChat) return;
    setBusy(paused ? 'pause' : 'resume');
    try {
      const res = await fetch(api(paused ? '/api/pause' : '/api/resume'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jid: activeChat.jid, minutes: 30 }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) throw new Error(json.error || 'Could not change the bot state');
      await load(true);
      onNotify?.(paused ? 'The bot will stay quiet in this chat for 30 minutes.' : 'The bot will answer this chat again.');
    } catch (e) {
      onNotify?.(e?.message || 'Could not change the bot state.');
    } finally { setBusy(''); }
  };

  useEffect(() => { bottomRef.current?.scrollIntoView({ block: 'end' }); }, [activeJid, messages.length]);

  // The composer grows with the draft (up to a cap) so the whole message stays visible while typing.
  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [draft]);

  const targetNumber = activeChat
    ? (activeChat.number || (String(activeChat.jid).endsWith('@lid') ? activeChat.jid : jidLabel(activeChat.jid)))
    : '';

  // Toggle a quick reply in the draft: insert it, or remove exactly that text again.
  const toggleQuickReply = (q) => {
    const text = q.build();
    setDraft((d) => {
      if (d.includes(text)) {
        return d
          .replace(text, '')
          .replace(/\n{3,}/g, '\n\n')
          .replace(/^\n+|\n+$/g, '');
      }
      const base = d.replace(/\s+$/, '');
      return base ? `${base}\n${text}` : text;
    });
  };

  // Insert an emoji where the cursor is (not always at the end) and keep the
  // picker open so several can be picked in a row.
  const insertEmoji = (emoji) => {
    const el = composerRef.current;
    const start = el?.selectionStart ?? draft.length;
    const end = el?.selectionEnd ?? draft.length;
    setDraft((d) => `${d.slice(0, start)}${emoji}${d.slice(end)}`);
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      el.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  };

  const sendText = async () => {
    const text = draft.trim();
    if (!canControl || !activeChat || !text) return;
    setBusy('send');
    try {
      const res = await fetch(api('/api/send'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ number: targetNumber, message: text }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) throw new Error(json.error || 'Could not send message');
      setDraft('');
      await load(true);
    } catch (e) {
      onNotify?.(e?.message || 'Could not send WhatsApp message.');
    } finally { setBusy(''); }
  };

  const sendAttachment = async () => {
    if (!canControl || !activeChat || !attachment) return;
    setBusy('attach');
    try {
      const res = await fetch(api('/api/send-media'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          number: targetNumber,
          dataUrl: attachment.dataUrl,
          filename: attachment.file?.name || '',
          mimetype: attachment.file?.type || '',
          caption: draft.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) throw new Error(json.error || 'Could not send file');
      setAttachment(null);
      setDraft('');
      if (fileRef.current) fileRef.current.value = '';
      await load(true);
    } catch (e) {
      onNotify?.(e?.message || 'Could not send file.');
    } finally { setBusy(''); }
  };

  const pickFile = async (file) => {
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      onNotify?.('File too large. Please choose a file under 15 MB.');
      return;
    }
    const dataUrl = await fileToDataUrl(file);
    setAttachment({ file, dataUrl, kind: file.type?.startsWith('image/') ? 'image' : 'document' });
  };

  const logout = async () => {
    if (!canControl) return;
    const ok = await confirmAction({
      title: 'Log out WhatsApp for everyone?',
      message: 'This WhatsApp connection is shared by every admin. Logging out disconnects all of them and a new QR code must be scanned once.',
      confirmLabel: 'Log out',
      tone: 'danger',
    });
    if (!ok) return;
    setBusy('logout');
    try {
      const res = await fetch(api('/api/logout'), { method: 'POST' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) throw new Error(json.error || 'Logout failed');
      onNotify?.('WhatsApp session logged out.');
      // Clear the inbox immediately - a logged-out session shows nothing.
      setChats([]);
      setMessages([]);
      setActiveJid('');
      await load(true);
    } catch (e) { onNotify?.(e?.message || 'Could not log out.'); }
    finally { setBusy(''); }
  };

  const relink = async (options = {}) => {
    if (!canControl) return;
    const ok = await confirmAction({
      title: options.title || 'Import chats again?',
      message: options.message || 'This disconnects WhatsApp for every admin and a new QR code must be scanned once. After that, older WhatsApp chats will sync.',
      confirmLabel: options.confirmLabel || 'Import chats',
      tone: 'warning',
    });
    if (!ok) return;
    setBusy('relink');
    try {
      const res = await fetch(api('/api/relink'), { method: 'POST' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) throw new Error(json.error || 'Could not reset the session');
      onNotify?.('Session reset. Scan the new QR code to import your chats.');
      await load(true);
    } catch (e) { onNotify?.(e?.message || 'Could not import chats.'); }
    finally { setBusy(''); }
  };

  const exportChats = () => {
    const ok = downloadCsv(`SYB-whatsapp-chats-${new Date().toISOString().slice(0, 10)}.csv`, chats.map((c) => ({
      Chat: chatLabel(c), Phone: c.number || '', Type: isGroup(c.jid) ? 'Group' : 'Direct',
      LastMessage: prettyText({ text: c.lastText, type: c.lastType }), LastMessageDirection: c.lastDirection === 'out' ? 'Sent' : 'Received',
      LastMessageAt: c.lastTs ? new Date(c.lastTs).toISOString() : '', UnreadMessages: c.unread || 0,
    })));
    onNotify?.(ok ? `Exported ${chats.length} WhatsApp chats.` : 'There are no chats to export.');
  };

  const exportMessages = () => {
    const ok = downloadCsv(`SYB-whatsapp-messages-${jidLabel(activeJid) || 'chat'}-${new Date().toISOString().slice(0, 10)}.csv`, messages.map((m) => ({
      Chat: chatLabel(activeChat), Phone: activeChat?.number || '',
      Direction: m.fromMe ? 'Sent' : 'Received', Sender: m.sender || '',
      DateTime: m.ts ? new Date(m.ts).toISOString() : '', Type: m.type || '',
      Message: prettyText(m), FileName: m.fileName || '', DeliveryStatus: m.status || '', MessageId: m.id || '',
    })));
    onNotify?.(ok ? `Exported ${messages.length} loaded messages. The inbox loads up to 300 messages per chat.` : 'There are no loaded messages to export.');
  };

  const openOfficialWeb = () => window.open('https://web.whatsapp.com', '_blank', 'noopener,noreferrer');

  // The WhatsApp Web tab is a remote browser stream (noVNC). Probe it first so a
  // dead stream shows a clear message with a direct link instead of a black box.
  const checkWeb = async () => {
    setWebState('checking');
    try {
      const res = await fetch('/api/wa-web/vnc.html', { cache: 'no-store' });
      setWebState(res.ok ? 'ready' : 'unavailable');
    } catch {
      setWebState('unavailable');
    }
  };

  useEffect(() => { if (tab === 'web') checkWeb(); }, [tab, webKey]);
  const startCall = (kind) => {
    onNotify?.(`${kind === 'video' ? 'Video' : 'Voice'} calls work best in WhatsApp Web on your own device - opening it now.`);
    openOfficialWeb();
  };

  let lastDay = '';

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="WHATSAPP INBOX"
        title="WhatsApp Inbox"
        sub="Your WhatsApp Web inside the academy desk. Scan once here - this inbox and the bot stay connected on the same session."
        primaryAction={
          <div className="flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold ${connected ? 'bg-mint text-brand border-brand/15' : loggedOut ? 'bg-danger/10 text-danger border-danger/20' : 'bg-[#f7f1e5] text-gold border-gold/20'}`}>
              <span className={`size-1.5 rounded-full ${connected ? 'bg-brand' : loggedOut ? 'bg-danger' : 'bg-gold'}`} />
              {statusLabel}
            </span>
            <Button variant="secondary" size="sm" onClick={() => load()}><RefreshCw size={14} /> Refresh</Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white p-1.5">
        <button type="button" onClick={() => setTab('web')} className={`inline-flex h-9 items-center gap-2 rounded-lg px-3 text-xs font-bold transition ${tab === 'web' ? 'bg-brand text-white shadow-xs' : 'text-muted hover:bg-pale hover:text-ink'}`}>
          <Globe size={15} /> WhatsApp Web (with calls)
        </button>
        <button type="button" onClick={() => setTab('inbox')} className={`inline-flex h-9 items-center gap-2 rounded-lg px-3 text-xs font-bold transition ${tab === 'inbox' ? 'bg-brand text-white shadow-xs' : 'text-muted hover:bg-pale hover:text-ink'}`}>
          <MessageCircle size={15} /> Messages Inbox
        </button>
        <span className="ml-auto hidden pr-2 text-[11px] text-muted sm:block">
          {tab === 'web' ? 'Real WhatsApp Web running on the Oracle server' : 'Same WhatsApp session as the bot'}
        </span>
      </div>

      {tab === 'web' && (
        <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-[0_2px_16px_rgba(23,77,63,0.06)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-[#f0f2f5] px-4 py-2.5">
            <div className="flex items-center gap-2 text-xs text-ink">
              <Globe size={15} className="text-brand" />
              <b className="font-semibold">WhatsApp Web</b>
              <span className="text-muted">- remote browser on the Oracle server</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" onClick={openOfficialWeb}><ExternalLink size={14} /> Open in new tab</Button>
              <Button variant="secondary" size="sm" onClick={() => setWebKey((k) => k + 1)}><RefreshCw size={14} /> Reconnect</Button>
            </div>
          </div>
          {webState === 'ready' ? (
            <iframe
              key={webKey}
              title="WhatsApp Web"
              src="/api/wa-web/vnc.html?autoconnect=true&resize=scale&reconnect=true&show_dot=true"
              className="block h-[70vh] min-h-[520px] w-full border-0 bg-[#1b1b1b]"
              allow="clipboard-write; clipboard-read; fullscreen; microphone; camera"
            />
          ) : webState === 'checking' ? (
            <div className="grid h-[70vh] min-h-[520px] w-full place-items-center bg-[#1b1b1b]" aria-busy="true">
              <span className="sr-only">Loading WhatsApp Web…</span>
              <div className="w-full max-w-sm space-y-3 p-6">
                <div className="h-4 w-2/3 animate-pulse rounded bg-white/10" />
                <div className="h-4 w-1/2 animate-pulse rounded bg-white/10" />
                <div className="h-4 w-3/5 animate-pulse rounded bg-white/10" />
              </div>
            </div>
          ) : (
            <div className="grid h-[70vh] min-h-[520px] w-full place-items-center bg-[#1b1b1b] p-6 text-center">
              <div className="max-w-md">
                <Globe size={36} className="mx-auto text-white/40" />
                <p className="mt-4 text-sm font-bold text-white">The remote WhatsApp Web screen is not available right now</p>
                <p className="mt-2 text-xs leading-relaxed text-white/60">
                  The browser stream on the Oracle server is not responding. You can still use WhatsApp Web directly on this device.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <Button variant="primary" size="sm" onClick={openOfficialWeb}><ExternalLink size={14} /> Open WhatsApp Web</Button>
                  <Button variant="secondary" size="sm" onClick={checkWeb}><RefreshCw size={14} /> Try again</Button>
                </div>
              </div>
            </div>
          )}
          <div className="border-t border-line bg-pale/50 px-4 py-2.5 text-[11px] leading-relaxed text-muted">
            Scan the QR <b>inside this panel</b> once - it is a separate linked device from the bot, so this browser needs its own scan. After that it stays logged in on the Oracle server. For voice and video calls, open WhatsApp Web on your own device - the remote browser cannot reliably use your microphone or camera. Academy classes use Zoom from the Zoom Meetings page.
          </div>
        </div>
      )}

      {tab === 'inbox' && error && (
        <div className="flex items-start gap-3 rounded-xl border border-danger/20 bg-danger/5 px-4 py-3 text-xs text-danger">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <div><b className="block font-semibold">Could not reach WhatsApp service</b><p className="mt-0.5 text-danger/80">{error}</p></div>
        </div>
      )}

      {tab === 'inbox' && !connected && (
        <Card>
          <CardHeader
            title="Connect WhatsApp"
            sub="Scan this QR once with WhatsApp -> Linked Devices -> Link a Device. After that, this inbox and the bot use the same session."
            action={canControl && !loggedOut ? <Button variant="danger" size="sm" onClick={logout} disabled={busy === 'logout'}>{busy === 'logout' ? <LoaderCircle size={14} className="animate-spin" /> : <LogOut size={14} />} Log out</Button> : null}
          />
          <div className="flex flex-col gap-5 p-5 sm:flex-row">
            <div className="flex min-h-[250px] w-full max-w-[270px] items-center justify-center rounded-2xl border border-line bg-pale/50 p-4">
              {qrDataUrl ? <img src={qrDataUrl} alt="WhatsApp QR code" className="h-auto w-full max-w-[240px] rounded-xl bg-white p-2" /> : loggedOut ? (
                <div className="text-center text-muted">
                  <LogOut size={28} className="mx-auto text-danger" />
                  <p className="mt-3 text-sm font-bold text-ink">WhatsApp is logged out</p>
                  <p className="mt-1 text-xs">The inbox stays empty until you connect again.</p>
                </div>
              ) : (
                <div className="text-center text-muted"><QrCode size={28} className="mx-auto" /><p className="mt-3 text-sm font-bold text-ink">Waiting for QR code</p><p className="mt-1 text-xs">Make sure the Oracle bot service is running.</p></div>
              )}
            </div>
            <div className="space-y-2 text-xs text-ink">
              <p className="text-[11px] font-bold uppercase tracking-widest text-muted">How to connect</p>
              <div className="flex gap-2"><span className="grid size-5 shrink-0 place-items-center rounded-full bg-mint text-[10px] font-bold text-brand">1</span><span>Open WhatsApp on your phone.</span></div>
              <div className="flex gap-2"><span className="grid size-5 shrink-0 place-items-center rounded-full bg-mint text-[10px] font-bold text-brand">2</span><span>Go to <b>Menu → Linked Devices → Link a Device</b>.</span></div>
              <div className="flex gap-2"><span className="grid size-5 shrink-0 place-items-center rounded-full bg-mint text-[10px] font-bold text-brand">3</span><span>Scan this QR. Bot + Inbox will both be logged in.</span></div>
              <p className="mt-3 rounded-lg border border-line bg-pale/60 p-2 text-[11px] leading-relaxed text-muted">
                For voice or video calls, use the <b>WhatsApp Web</b> tab. Calls cannot run inside the messages inbox.
              </p>
              {canControl && (
                <div className="mt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {loggedOut && (
                      <Button variant="primary" size="sm" onClick={() => relink({ title: 'Connect WhatsApp again?', message: 'This resets the shared WhatsApp session for every admin. A new QR code will appear - scan it once with WhatsApp -> Linked Devices.', confirmLabel: 'Connect again' })} disabled={busy === 'relink'}>
                        {busy === 'relink' ? <LoaderCircle size={14} className="animate-spin" /> : <QrCode size={14} />} Connect again
                      </Button>
                    )}
                    <Button variant="secondary" size="sm" onClick={() => relink()} disabled={busy === 'relink'}>
                      {busy === 'relink' ? <LoaderCircle size={14} className="animate-spin" /> : <History size={14} />} Import chats
                    </Button>
                  </div>
                  <p className="mt-1.5 text-[10px] text-muted">
                    {loggedOut ? 'Connect again to get a new QR code.' : 'To import older chats, scan the QR code again.'}
                  </p>
                </div>
              )}
            </div>
          </div>
        </Card>
      )}

      {tab === 'inbox' && connected && (
        <div className="grid min-h-[560px] grid-cols-1 gap-0 overflow-hidden rounded-2xl border border-line bg-white shadow-[0_2px_16px_rgba(23,77,63,0.06)] lg:h-[calc(100dvh-6rem)] lg:grid-cols-[360px_minmax(0,1fr)]">
          {/* Chat list */}
          <div className="flex max-h-[50dvh] min-h-0 flex-col border-b border-line lg:max-h-none lg:border-b-0 lg:border-r">
            <div className="flex shrink-0 items-center gap-3 border-b border-line bg-[#f0f2f5] px-4 py-3">
              <Avatar />
              <div className="min-w-0 flex-1">
                <b className="block break-words text-sm font-bold text-ink">WhatsApp</b>
                <span className="block break-words text-[10px] text-muted">Web inbox - same session as bot</span>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {canExport && (
                  <button type="button" title="Download chat list" aria-label="Download chat list" onClick={exportChats} disabled={!chats.length} className="grid size-8 place-items-center rounded-lg text-muted transition hover:bg-white hover:text-brand disabled:opacity-40">
                    <Download size={15} />
                  </button>
                )}
                {canControl && (
                  <button type="button" title="Import older chats (requires a new QR scan)" aria-label="Import older chats" onClick={() => relink()} disabled={busy === 'relink'} className="grid size-8 place-items-center rounded-lg text-muted transition hover:bg-white hover:text-brand disabled:opacity-40">
                    {busy === 'relink' ? <LoaderCircle size={15} className="animate-spin" /> : <History size={15} />}
                  </button>
                )}
                {canControl && (
                  <button type="button" title="Log out WhatsApp" aria-label="Log out WhatsApp" onClick={logout} disabled={busy === 'logout'} className="grid size-8 place-items-center rounded-lg text-muted transition hover:bg-white hover:text-danger disabled:opacity-40">
                    {busy === 'logout' ? <LoaderCircle size={15} className="animate-spin" /> : <LogOut size={15} />}
                  </button>
                )}
              </div>
            </div>

            <div className="shrink-0 border-b border-line p-3">
              <label className="flex h-9 items-center gap-2 rounded-lg bg-[#f0f2f5] px-3 text-xs text-muted focus-within:bg-white focus-within:ring-1 focus-within:ring-brand/20">
                <Search size={14} />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search or start a new chat" className="w-full bg-transparent text-ink outline-none placeholder:text-muted" />
              </label>
              <div className="mt-2 flex gap-1.5">
                {['All', 'Unread', 'Groups'].map((f) => (
                  <button key={f} type="button" onClick={() => setFilter(f)} className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${filter === f ? 'bg-brand text-white' : 'bg-pale text-muted hover:bg-mint hover:text-brand'}`}>{f}</button>
                ))}
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              {loading && !status ? (
                <div aria-busy="true">
                  <span className="sr-only">Loading chats…</span>
                  <ListSkeleton rows={6} />
                </div>
              ) : filteredChats.length === 0 ? (
                <div className="p-4"><EmptyState icon={MessageCircle} title="No chats yet" sub="Messages will appear here once WhatsApp is connected and receives a message." /></div>
              ) : filteredChats.map((c) => {
                const active = activeChat?.jid === c.jid;
                const label = chatLabel(c);
                return (
                  <button key={c.jid} type="button" onClick={() => setActiveJid(c.jid)} className={`flex w-full items-center gap-3 border-b border-line/60 px-3 py-3 text-left transition hover:bg-[#f0f2f5] ${active ? 'bg-mint/60' : 'bg-white'}`}>
                    <Avatar group={isGroup(c.jid)} jid={c.jid} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <b className="min-w-0 flex-1 break-words text-[13px] font-semibold text-ink">{label}</b>
                        <span className="ml-auto shrink-0 text-[10px] text-muted">{fmtTime(c.lastTs)}</span>
                      </div>
                      {c.name && c.number ? (
                        <div className="text-[10px] text-muted">{formatPhone(c.number)}</div>
                      ) : null}
                      <div className="mt-0.5 flex items-center gap-2">
                        <p className="line-clamp-2 min-w-0 flex-1 break-words text-[11px] text-muted">{c.lastDirection === 'out' ? '✓ ' : ''}{prettyText({ text: c.lastText, type: c.lastType }) || '-'}</p>
                        {c.unread > 0 && <span className="ml-auto grid size-5 shrink-0 place-items-center rounded-full bg-brand text-[10px] font-bold text-white">{c.unread}</span>}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Chat panel */}
          <div className="flex min-h-0 flex-col bg-[#efeae2]">
            {!activeChat ? (
              <div className="flex h-full flex-col items-center justify-center px-6 text-center">
                <div className="grid size-24 place-items-center rounded-full bg-white/70 text-brand shadow-sm"><MessageCircle size={44} strokeWidth={1.4} /></div>
                <b className="mt-5 font-display text-lg font-bold text-ink">WhatsApp Inbox</b>
                <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted">Select a chat on the left to read and reply. Messages here use the same WhatsApp connection as the SYB bot.</p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  {connected && <Badge status="Connected">Connected</Badge>}
                </div>
              </div>
            ) : (
              <>
                <div className="flex shrink-0 items-center gap-3 border-b border-line bg-[#f0f2f5] px-4 py-2.5">
                  <Avatar group={isGroup(activeChat.jid)} jid={activeChat.jid} />
                  <div className="min-w-0 flex-1">
                    <b className="block break-words text-[13px] font-bold text-ink">{chatLabel(activeChat)}</b>
                    <span className="block break-words text-[10px] text-muted">{connected ? 'online' : 'connecting...'}{isGroup(activeChat.jid) ? ' - group' : activeChat.number ? ` - ${formatPhone(activeChat.number)}` : ''}</span>
                  </div>
                  {canExport && <Button variant="secondary" size="sm" onClick={exportMessages} disabled={!messages.length} title="Export loaded messages" aria-label="Export loaded messages"><Download size={13} /> <span className="hidden xl:inline">Export loaded</span></Button>}
                  <button type="button" title="Voice call (opens WhatsApp Web)" onClick={() => startCall('voice')} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-white hover:text-brand"><Phone size={15} /></button>
                  <button type="button" title="Video call (opens WhatsApp Web)" onClick={() => startCall('video')} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-white hover:text-brand"><Video size={15} /></button>
                  <button type="button" title="Refresh messages" onClick={() => load(true)} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-white hover:text-brand"><RefreshCw size={15} /></button>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-white/85 px-4 py-2 text-[11px]">
                  {pausedEntry ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#f7f1e5] px-2 py-0.5 font-semibold text-gold"><PauseCircle size={12} /> Bot paused here until {fmtTime(pausedEntry.until)}</span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-mint px-2 py-0.5 font-semibold text-brand"><ShieldCheck size={12} /> Bot is answering</span>
                  )}
                  {canControl && (
                    <button type="button" onClick={() => setBotPaused(!pausedEntry)} disabled={busy === 'pause' || busy === 'resume'} className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-2 py-0.5 font-semibold text-muted transition hover:bg-pale hover:text-ink disabled:opacity-40">
                      {pausedEntry ? <><PlayCircle size={12} /> Resume bot</> : <><PauseCircle size={12} /> Pause bot</>}
                    </button>
                  )}
                  {person && (
                    <span className="inline-flex min-w-0 flex-wrap items-center gap-x-1 rounded-full border border-brand/20 bg-mint/60 px-2 py-0.5 font-semibold text-brand">
                      <Users size={12} className="shrink-0" />
                      {PERSON_KIND_LABELS[person.kind] || person.kind}
                      {person.name ? <span className="font-normal text-ink">- {person.name}</span> : null}
                      {person.course ? <span className="font-normal text-muted">- {person.course}</span> : null}
                      {person.teacher ? <span className="font-normal text-muted">- {person.teacher}</span> : null}
                    </span>
                  )}
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
                  {messages.length === 0 ? (
                    <div className="flex h-full items-center justify-center text-xs text-muted">No messages in this chat yet.</div>
                  ) : messages.map((m, idx) => {
                    const out = m.fromMe;
                    const day = fmtDay(m.ts);
                    const showDay = day && day !== lastDay;
                    lastDay = day;
                    return (
                      <React.Fragment key={`${m.id || m.ts}-${idx}`}>
                        {showDay && <div className="my-3 flex justify-center"><span className="rounded-lg bg-[#d9fdd3] px-3 py-1 text-[10px] font-semibold text-[#4a6b57] shadow-sm">{day}</span></div>}
                        <div className={`mb-2 flex ${out ? 'justify-end' : 'justify-start'}`}>
                          <div className={`max-w-[80%] rounded-lg px-3 py-1.5 shadow-[0_1px_1px_rgba(0,0,0,0.08)] ${out ? 'rounded-tr-none bg-[#d9fdd3]' : 'rounded-tl-none bg-white'}`}>
                            {!out && isGroup(activeChat.jid) && m.sender && (
                              <div className="mb-0.5 text-[11px] font-bold text-brand">{m.sender}</div>
                            )}
                            <MessageMedia m={m} />
                            {prettyText(m) && <p className={`whitespace-pre-wrap break-words text-[#1f2c24] ${isEmojiOnly(prettyText(m)) ? 'text-2xl leading-snug' : 'text-[13px] leading-relaxed'}`}><WhatsAppText text={prettyText(m)} /></p>}
                            <div className="mt-0.5 flex items-center justify-end gap-1 text-[10px] text-[#667781]">
                              {fmtTime(m.ts)} {out && <Ticks status={m.status} />}
                            </div>
                          </div>
                        </div>
                      </React.Fragment>
                    );
                  })}
                  <div ref={bottomRef} />
                </div>

                <div className="shrink-0 border-t border-line bg-[#f0f2f5] px-3 py-2.5">
                  <div className="mb-2 flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-widest text-muted">Quick replies</span>
                    {QUICK_REPLIES.map((q) => {
                      const active = draft.includes(q.build());
                      return (
                        <button
                          key={q.label}
                          type="button"
                          aria-pressed={active}
                          onClick={() => toggleQuickReply(q)}
                          disabled={!connected || !canControl}
                          title={active ? `Remove "${q.label}" from the message` : `Add "${q.label}" to the message`}
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-semibold transition disabled:opacity-40 ${
                            active
                              ? 'border-brand/30 bg-mint text-brand'
                              : 'border-line bg-white text-muted hover:border-brand/30 hover:bg-mint hover:text-brand'
                          }`}
                        >
                          {active && <Check size={11} />}
                          {q.label}
                        </button>
                      );
                    })}
                    {draft.trim() ? (
                      <button
                        type="button"
                        onClick={() => setDraft('')}
                        title="Clear the whole message"
                        className="ml-auto inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-semibold text-muted transition hover:bg-white hover:text-danger"
                      >
                        <X size={11} /> Clear
                      </button>
                    ) : null}
                  </div>
                  {attachment && (
                    <div className="mb-2 flex items-center gap-2 rounded-xl border border-line bg-white p-2">
                      {attachment.kind === 'image' ? (
                        <img src={attachment.dataUrl} alt="Attachment preview" className="size-12 rounded-lg object-cover" />
                      ) : (
                        <div className="grid size-12 place-items-center rounded-lg bg-pale text-brand"><FileText size={20} /></div>
                      )}
                      <div className="min-w-0 flex-1">
                        <b className="block break-words text-[11px] font-semibold text-ink">{attachment.file?.name || 'File'}</b>
                        <span className="text-[10px] text-muted">{Math.round((attachment.file?.size || 0) / 1024)} KB - will be sent with your caption</span>
                      </div>
                      <button type="button" onClick={() => setAttachment(null)} title="Remove attachment" aria-label="Remove attachment" className="grid size-7 place-items-center rounded-lg text-muted hover:bg-pale hover:text-danger"><X size={14} /></button>
                    </div>
                  )}
                  {emojiOpen && (
                    <div className="mb-2 max-h-32 overflow-y-auto overscroll-contain rounded-xl border border-line bg-white p-2">
                      <div className="grid grid-cols-8 gap-1 sm:grid-cols-10">
                        {EMOJIS.map((e, i) => (
                          <button key={`${e}-${i}`} type="button" title={e} aria-label={`Insert ${e}`} onClick={() => insertEmoji(e)} className="rounded-lg py-1 text-lg leading-none hover:bg-pale">{e}</button>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="flex items-end gap-2 rounded-xl bg-white px-2 py-1.5 shadow-sm">
                    <button type="button" title="Emoji" onClick={() => setEmojiOpen((o) => !o)} className="grid size-9 shrink-0 place-items-center rounded-full text-muted hover:bg-pale hover:text-brand"><Smile size={18} /></button>
                    <button type="button" title="Attach image" onClick={() => imageRef.current?.click()} className="grid size-9 shrink-0 place-items-center rounded-full text-muted hover:bg-pale hover:text-brand"><ImageIcon size={18} /></button>
                    <button type="button" title="Attach document" onClick={() => fileRef.current?.click()} className="grid size-9 shrink-0 place-items-center rounded-full text-muted hover:bg-pale hover:text-brand"><FileText size={18} /></button>
                    <input ref={imageRef} type="file" accept="image/*" hidden onChange={(e) => pickFile(e.target.files?.[0])} />
                    <input ref={fileRef} type="file" hidden onChange={(e) => pickFile(e.target.files?.[0])} />
                    <textarea
                      ref={composerRef}
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); attachment ? sendAttachment() : sendText(); } }}
                      rows={1}
                      placeholder={connected ? 'Type a message' : 'Connect WhatsApp first...'}
                      disabled={!connected || !canControl}
                      className="max-h-32 min-h-[36px] min-w-0 flex-1 resize-none overflow-y-auto bg-transparent py-2 text-[13px] text-ink outline-none placeholder:text-muted disabled:opacity-50"
                    />
                    <button
                      type="button"
                      title="Send"
                      onClick={attachment ? sendAttachment : sendText}
                      disabled={!connected || !canControl || (!draft.trim() && !attachment) || busy === 'send' || busy === 'attach'}
                      className="grid size-9 shrink-0 place-items-center rounded-full bg-brand text-white shadow-sm transition hover:bg-brand-2 disabled:opacity-40"
                    >
                      {busy === 'send' || busy === 'attach' ? <LoaderCircle size={15} className="animate-spin" /> : <Send size={16} />}
                    </button>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 px-1 text-[10px] text-muted">
                    <span>{canControl ? 'Enter to send - Shift+Enter for a new line' : 'Sign in with an authorized account to send.'}</span>
                    <span className="inline-flex items-center gap-1"><ShieldCheck size={11} className="text-brand" /> Same login as bot</span>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
