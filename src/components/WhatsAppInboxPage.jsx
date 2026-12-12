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
  Phone,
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
import { Badge, Button, Card, CardHeader, EmptyState, PageHeader } from './ui.jsx';
import { usePermissions } from '../lib/permissions.js';

const API_BASE = (import.meta.env.VITE_WHATSAPP_BOT_API || '/api/whatsapp').replace(/\/+$/, '');
const api = (p) => `${API_BASE}${p}`;
const EMOJIS = ['😊', '👍', '🙏', '❤️', '✅', '⏰', '📚', '🎉', '🤲', '😊'];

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

function Avatar({ group = false, size = 'md' }) {
  return (
    <div className={`grid shrink-0 place-items-center rounded-full bg-mint text-brand ${size === 'lg' ? 'size-11' : 'size-10'}`}>
      {group ? <Users size={17} /> : <MessageCircle size={17} />}
    </div>
  );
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
      <FileText size={16} /> <span className="max-w-[170px] truncate">{m.fileName || m.text || 'Document'}</span>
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
  const { canEdit, canManageStaff } = usePermissions();
  const canControl = canEdit || canManageStaff;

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
  const [attachment, setAttachment] = useState(null); // { file, dataUrl, kind }
  const bottomRef = useRef(null);
  const fileRef = useRef(null);
  const imageRef = useRef(null);

  const connected = status?.status === 'connected';

  const load = async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const [sRes, cRes] = await Promise.all([
        fetch(api('/api/status'), { cache: 'no-store' }),
        fetch(api('/api/chats'), { cache: 'no-store' }),
      ]);
      const sJson = await sRes.json().catch(() => ({}));
      const cJson = await cRes.json().catch(() => ({}));
      if (!sRes.ok) throw new Error(sJson.error || 'Could not load WhatsApp status');
      setStatus(sJson);
      const list = Array.isArray(cJson.chats) ? cJson.chats : [];
      setChats(list);
      setError('');
      if (!activeJid && list[0]) setActiveJid(list[0].jid);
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
    if (!activeJid) { setMessages([]); return; }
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
  }, [activeJid, status?.updatedAt]);

  const filteredChats = useMemo(() => {
    let list = chats;
    if (filter === 'Unread') list = list.filter((c) => c.unread > 0);
    if (filter === 'Groups') list = list.filter((c) => isGroup(c.jid));
    const q = query.trim().toLowerCase();
    if (q) list = list.filter((c) => (c.name || jidLabel(c.jid)).toLowerCase().includes(q) || String(c.lastText || '').toLowerCase().includes(q));
    return list;
  }, [chats, filter, query]);

  const activeChat = useMemo(() => chats.find((c) => c.jid === activeJid) || null, [chats, activeJid]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ block: 'end' }); }, [activeJid, messages.length]);

  const targetNumber = activeChat ? jidLabel(activeChat.jid) : '';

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
    if (!confirm('Log out this WhatsApp session? You will need to scan the QR code again.')) return;
    setBusy('logout');
    try {
      const res = await fetch(api('/api/logout'), { method: 'POST' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) throw new Error(json.error || 'Logout failed');
      onNotify?.('WhatsApp session logged out.');
      await load(true);
    } catch (e) { onNotify?.(e?.message || 'Could not log out.'); }
    finally { setBusy(''); }
  };

  const relink = async () => {
    if (!canControl) return;
    if (!confirm('Import chats again? Aapko QR dobara scan karna hoga. Is ke baad WhatsApp se purani chats sync ho jayengi.')) return;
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

  const openOfficialWeb = () => window.open('https://web.whatsapp.com', '_blank', 'noopener,noreferrer');
  const startCall = (kind) => {
    setTab('web');
    onNotify?.(`${kind === 'video' ? 'Video' : 'Voice'} call: WhatsApp Web panel me chat kholein aur call button dabayein.`);
  };

  let lastDay = '';

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="WHATSAPP INBOX"
        title="WhatsApp Inbox"
        sub="Your WhatsApp Web inside the academy desk. Scan once here - this inbox and the bot stay connected on the same session."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold ${connected ? 'bg-mint text-brand border-brand/15' : 'bg-[#f7f1e5] text-gold border-gold/20'}`}>
              <span className={`size-1.5 rounded-full ${connected ? 'bg-brand' : 'bg-gold'}`} />
              {connected ? 'Connected' : (status?.status || 'Connecting')}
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
          {tab === 'web' ? 'Real WhatsApp Web running on the Oracle server - calls supported' : 'Same WhatsApp session as the bot'}
        </span>
      </div>

      {tab === 'web' && (
        <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-[0_2px_16px_rgba(23,77,63,0.06)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-[#f0f2f5] px-4 py-2.5">
            <div className="flex items-center gap-2 text-xs text-ink">
              <Globe size={15} className="text-brand" />
              <b className="font-semibold">WhatsApp Web</b>
              <span className="text-muted">- voice & video calls work here</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" onClick={openOfficialWeb}><ExternalLink size={14} /> Open in new tab</Button>
              <Button variant="secondary" size="sm" onClick={() => setWebKey((k) => k + 1)}><RefreshCw size={14} /> Reconnect</Button>
            </div>
          </div>
          <iframe
            key={webKey}
            title="WhatsApp Web"
            src="/api/wa-web/vnc.html?autoconnect=true&resize=scale&reconnect=true&show_dot=true"
            className="block h-[70vh] min-h-[520px] w-full border-0 bg-[#1b1b1b]"
            allow="clipboard-write; clipboard-read; fullscreen; microphone; camera"
          />
          <div className="border-t border-line bg-pale/50 px-4 py-2.5 text-[11px] leading-relaxed text-muted">
            Scan the QR <b>inside this panel</b> once - it is a separate linked device from the bot, so this browser needs its own scan. After that it stays logged in on the Oracle server. Allow microphone when Chrome asks (for calls).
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
            action={canControl ? <Button variant="danger" size="sm" onClick={logout} disabled={busy === 'logout'}>{busy === 'logout' ? <LoaderCircle size={14} className="animate-spin" /> : <LogOut size={14} />} Log out</Button> : null}
          />
          <div className="flex flex-col gap-5 p-5 sm:flex-row">
            <div className="flex min-h-[250px] w-full max-w-[270px] items-center justify-center rounded-2xl border border-line bg-pale/50 p-4">
              {qrDataUrl ? <img src={qrDataUrl} alt="WhatsApp QR code" className="h-auto w-full max-w-[240px] rounded-xl bg-white p-2" /> : (
                <div className="text-center text-muted"><QrCode size={28} className="mx-auto" /><p className="mt-3 text-sm font-bold text-ink">Waiting for QR code</p><p className="mt-1 text-xs">Make sure the Oracle bot service is running.</p></div>
              )}
            </div>
            <div className="space-y-2 text-xs text-ink">
              <p className="text-[11px] font-bold uppercase tracking-widest text-muted">How to connect</p>
              <div className="flex gap-2"><span className="grid size-5 shrink-0 place-items-center rounded-full bg-mint text-[10px] font-bold text-brand">1</span><span>Open WhatsApp on your phone.</span></div>
              <div className="flex gap-2"><span className="grid size-5 shrink-0 place-items-center rounded-full bg-mint text-[10px] font-bold text-brand">2</span><span>Go to <b>Menu -> Linked Devices -> Link a Device</b>.</span></div>
              <div className="flex gap-2"><span className="grid size-5 shrink-0 place-items-center rounded-full bg-mint text-[10px] font-bold text-brand">3</span><span>Scan this QR. Bot + Inbox will both be logged in.</span></div>
              <p className="mt-3 rounded-lg border border-line bg-pale/60 p-2 text-[11px] leading-relaxed text-muted">
                For voice/video calls use the <b>WhatsApp Web</b> tab - calls cannot run inside the messages inbox.
              </p>
              {canControl && (
                <div className="mt-3">
                  <Button variant="secondary" size="sm" onClick={relink} disabled={busy === 'relink'}>
                    {busy === 'relink' ? <LoaderCircle size={14} className="animate-spin" /> : <History size={14} />} Import chats
                  </Button>
                  <p className="mt-1.5 text-[10px] text-muted">Purani chats laane ke liye QR dobara scan karna hota hai.</p>
                </div>
              )}
            </div>
          </div>
        </Card>
      )}

      {tab === 'inbox' && (
        <div className="grid min-h-[560px] gap-0 overflow-hidden rounded-2xl border border-line bg-white shadow-[0_2px_16px_rgba(23,77,63,0.06)] lg:h-[calc(100vh-15rem)] lg:grid-cols-[360px_minmax(0,1fr)]">
          {/* Chat list */}
          <div className="flex min-h-0 flex-col border-b border-line lg:border-b-0 lg:border-r">
            <div className="flex shrink-0 items-center gap-3 border-b border-line bg-[#f0f2f5] px-4 py-3">
              <Avatar />
              <div className="min-w-0 flex-1">
                <b className="block truncate text-sm font-bold text-ink">WhatsApp</b>
                <span className="block text-[10px] text-muted">Web inbox - same session as bot</span>
              </div>
              {canControl && (
                <button type="button" title="Log out WhatsApp" onClick={logout} disabled={busy === 'logout'} className="grid size-8 place-items-center rounded-lg text-muted transition hover:bg-white hover:text-danger disabled:opacity-40">
                  {busy === 'logout' ? <LoaderCircle size={15} className="animate-spin" /> : <LogOut size={15} />}
                </button>
              )}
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
                <div className="flex h-full items-center justify-center"><LoaderCircle size={22} className="animate-spin text-brand" /></div>
              ) : filteredChats.length === 0 ? (
                <div className="p-4"><EmptyState icon={MessageCircle} title="No chats yet" sub="Messages will appear here once WhatsApp is connected and receives a message." /></div>
              ) : filteredChats.map((c) => {
                const active = activeChat?.jid === c.jid;
                const label = c.name || jidLabel(c.jid);
                return (
                  <button key={c.jid} type="button" onClick={() => setActiveJid(c.jid)} className={`flex w-full items-center gap-3 border-b border-line/60 px-3 py-3 text-left transition hover:bg-[#f0f2f5] ${active ? 'bg-mint/60' : 'bg-white'}`}>
                    <Avatar group={isGroup(c.jid)} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <b className="truncate text-[13px] font-semibold text-ink">{label}</b>
                        <span className="ml-auto shrink-0 text-[10px] text-muted">{fmtTime(c.lastTs)}</span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-2">
                        <p className="truncate text-[11px] text-muted">{c.lastDirection === 'out' ? '✓ ' : ''}{c.lastText || '-'}</p>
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
                  <Avatar group={isGroup(activeChat.jid)} />
                  <div className="min-w-0 flex-1">
                    <b className="block truncate text-[13px] font-bold text-ink">{activeChat.name || jidLabel(activeChat.jid)}</b>
                    <span className="block text-[10px] text-muted">{connected ? 'online' : 'connecting...'} - {isGroup(activeChat.jid) ? 'group' : jidLabel(activeChat.jid)}</span>
                  </div>
                  <button type="button" title="Voice call (opens WhatsApp Web)" onClick={() => startCall('voice')} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-white hover:text-brand"><Phone size={15} /></button>
                  <button type="button" title="Video call (opens WhatsApp Web)" onClick={() => startCall('video')} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-white hover:text-brand"><Video size={15} /></button>
                  <button type="button" title="Refresh messages" onClick={() => load(true)} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-white hover:text-brand"><RefreshCw size={15} /></button>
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
                            {m.text && <p className="whitespace-pre-wrap break-words text-[13px] leading-relaxed text-[#1f2c24]">{m.text}</p>}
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
                  {attachment && (
                    <div className="mb-2 flex items-center gap-2 rounded-xl border border-line bg-white p-2">
                      {attachment.kind === 'image' ? (
                        <img src={attachment.dataUrl} alt="Attachment preview" className="size-12 rounded-lg object-cover" />
                      ) : (
                        <div className="grid size-12 place-items-center rounded-lg bg-pale text-brand"><FileText size={20} /></div>
                      )}
                      <div className="min-w-0 flex-1">
                        <b className="block truncate text-[11px] font-semibold text-ink">{attachment.file?.name || 'File'}</b>
                        <span className="text-[10px] text-muted">{Math.round((attachment.file?.size || 0) / 1024)} KB - will be sent with your caption</span>
                      </div>
                      <button type="button" onClick={() => setAttachment(null)} className="grid size-7 place-items-center rounded-lg text-muted hover:bg-pale hover:text-danger"><X size={14} /></button>
                    </div>
                  )}
                  {emojiOpen && (
                    <div className="mb-2 flex flex-wrap gap-1 rounded-xl border border-line bg-white p-2">
                      {EMOJIS.map((e, i) => (
                        <button key={`${e}-${i}`} type="button" onClick={() => { setDraft((d) => `${d}${e}`); setEmojiOpen(false); }} className="rounded-lg px-2 py-1 text-lg hover:bg-pale">{e}</button>
                      ))}
                    </div>
                  )}
                  <div className="flex items-end gap-2 rounded-xl bg-white px-2 py-1.5 shadow-sm">
                    <button type="button" title="Emoji" onClick={() => setEmojiOpen((o) => !o)} className="grid size-9 shrink-0 place-items-center rounded-full text-muted hover:bg-pale hover:text-brand"><Smile size={18} /></button>
                    <button type="button" title="Attach image" onClick={() => imageRef.current?.click()} className="grid size-9 shrink-0 place-items-center rounded-full text-muted hover:bg-pale hover:text-brand"><ImageIcon size={18} /></button>
                    <button type="button" title="Attach document" onClick={() => fileRef.current?.click()} className="grid size-9 shrink-0 place-items-center rounded-full text-muted hover:bg-pale hover:text-brand"><FileText size={18} /></button>
                    <input ref={imageRef} type="file" accept="image/*" hidden onChange={(e) => pickFile(e.target.files?.[0])} />
                    <input ref={fileRef} type="file" hidden onChange={(e) => pickFile(e.target.files?.[0])} />
                    <textarea
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); attachment ? sendAttachment() : sendText(); } }}
                      rows={1}
                      placeholder={connected ? 'Type a message' : 'Connect WhatsApp first...'}
                      disabled={!connected || !canControl}
                      className="max-h-24 min-h-[36px] flex-1 resize-none bg-transparent py-2 text-[13px] text-ink outline-none placeholder:text-muted disabled:opacity-50"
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
