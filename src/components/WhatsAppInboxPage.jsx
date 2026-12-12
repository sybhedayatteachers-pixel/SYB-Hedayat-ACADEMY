import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  CheckCircle2,
  LoaderCircle,
  LogOut,
  MessageCircle,
  Phone,
  QrCode,
  RefreshCw,
  Search,
  Send,
} from 'lucide-react';
import { Badge, Button, Card, CardHeader, EmptyState, PageHeader } from './ui.jsx';
import { usePermissions } from '../lib/permissions.js';

const API_BASE = (import.meta.env.VITE_WHATSAPP_BOT_API || '/api/whatsapp').replace(/\/+$/, '');
const api = (p) => `${API_BASE}${p}`;

function fmtTs(ts) {
  if (!ts) return '';
  try { return new Date(ts).toLocaleString('en-PK', { timeZone: 'Asia/Karachi', hour12: true, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch { return ts; }
}
function jidLabel(jid = '') {
  const s = String(jid);
  if (s.endsWith('@g.us')) return s.replace(/@g\.us$/i, '');
  return s.replace(/@s\.whatsapp\.net$/i, '').replace(/@lid$/i, '');
}
function isGroup(jid = '') { return String(jid).endsWith('@g.us'); }

export function WhatsAppInboxPage({ onNotify }) {
  const { canEdit, canManageStaff } = usePermissions();
  const canControl = canEdit || canManageStaff;
  const [status, setStatus] = useState(null);
  const [chats, setChats] = useState([]);
  const [activeJid, setActiveJid] = useState('');
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const bottomRef = useRef(null);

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
      setChats(Array.isArray(cJson.chats) ? cJson.chats : []);
      setError('');
      if (!activeJid && Array.isArray(cJson.chats) && cJson.chats[0]) setActiveJid(cJson.chats[0].jid);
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
        const url = await QRCode.toDataURL(status.qr, { margin: 1, width: 260, color: { dark: '#174d3f', light: '#ffffff' } });
        if (!cancelled) setQrDataUrl(url);
      } catch { if (!cancelled) setQrDataUrl(''); }
    })();
    return () => { cancelled = true; };
  }, [status?.qr]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return chats;
    return chats.filter((c) => jidLabel(c.jid).toLowerCase().includes(q) || String(c.lastText || '').toLowerCase().includes(q));
  }, [chats, query]);

  const activeChat = useMemo(() => chats.find((c) => c.jid === activeJid) || filtered[0] || null, [chats, activeJid, filtered]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ block: 'end' }); }, [activeChat?.jid, activeChat?.messages?.length]);

  const connected = status?.status === 'connected';

  const send = async () => {
    if (!canControl) return;
    const msg = draft.trim();
    const jid = activeChat?.jid;
    if (!jid || !msg) return;
    setBusy('send');
    try {
      const number = jidLabel(jid);
      const res = await fetch(api('/api/send'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ number, message: msg }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) throw new Error(json.error || 'Could not send message');
      setDraft('');
      await load(true);
    } catch (e) {
      onNotify?.(e?.message || 'Could not send WhatsApp message.');
    } finally { setBusy(''); }
  };

  const logout = async () => {
    if (!canControl) return;
    if (!confirm('Log out WhatsApp session? You will need to scan QR again.')) return;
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

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="WHATSAPP WEB"
        title="WhatsApp Inbox"
        sub="Use WhatsApp here inside the academy desk. Same login as the bot — scan once and both stay connected."
        action={
          <div className="flex items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold ${connected ? 'bg-mint text-brand border-brand/15' : 'bg-[#f7f1e5] text-gold border-gold/20'}`}>
              <span className={`size-1.5 rounded-full ${connected ? 'bg-brand' : 'bg-gold'}`} />
              {connected ? 'Connected' : (status?.status || 'Connecting')}
            </span>
            <Button variant="secondary" size="sm" onClick={() => load()}><RefreshCw size={14} className={loading && !status ? 'animate-spin' : ''} /> Refresh</Button>
          </div>
        }
      />

      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-danger/20 bg-danger/5 px-4 py-3 text-xs text-danger">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <div><b className="block font-semibold">Could not reach WhatsApp service</b><p className="mt-0.5 text-danger/80">{error}</p></div>
        </div>
      )}

      {!connected && (
        <Card>
          <CardHeader title="Connect WhatsApp" sub="Scan this QR once. After that, this inbox and the bot both stay logged in on the same WhatsApp session." action={canControl ? <Button variant="danger" size="sm" onClick={logout} disabled={busy==='logout'}>{busy==='logout'?<LoaderCircle size={14} className="animate-spin"/>:<LogOut size={14}/>}Log out</Button> : null} />
          <div className="flex flex-col items-center gap-4 p-5 sm:flex-row sm:items-start">
            <div className="flex min-h-[280px] w-full max-w-[300px] items-center justify-center rounded-2xl border border-line bg-pale/50 p-4">
              {qrDataUrl ? <img src={qrDataUrl} alt="WhatsApp QR code" className="h-auto w-full max-w-[260px] rounded-xl bg-white p-2" /> : (
                <div className="text-center text-muted"><QrCode size={28} className="mx-auto" /><p className="mt-3 text-sm font-bold text-ink">Waiting for QR code</p><p className="mt-1 text-xs">Make sure the bot service is running.</p></div>
              )}
            </div>
            <div className="space-y-2 text-xs text-ink">
              <p className="text-[11px] font-bold uppercase tracking-widest text-muted">How to connect</p>
              <div className="flex gap-2"><span className="grid size-5 shrink-0 place-items-center rounded-full bg-mint text-[10px] font-bold text-brand">1</span><span>Open WhatsApp on your phone.</span></div>
              <div className="flex gap-2"><span className="grid size-5 shrink-0 place-items-center rounded-full bg-mint text-[10px] font-bold text-brand">2</span><span>Go to <b>Linked Devices</b> → <b>Link a Device</b>.</span></div>
              <div className="flex gap-2"><span className="grid size-5 shrink-0 place-items-center rounded-full bg-mint text-[10px] font-bold text-brand">3</span><span>Scan the QR. This same session powers the bot and this inbox.</span></div>
              <p className="mt-3 rounded-lg border border-line bg-pale/60 p-2 text-[11px] text-muted">Note: manual messages work here. WhatsApp voice/video calling is not available inside this web panel; use your phone/WhatsApp app for calls.</p>
            </div>
          </div>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
        <Card className="min-w-0 overflow-hidden">
          <CardHeader title="Chats" sub="Recent WhatsApp conversations" action={<Badge status="Active">{filtered.length}</Badge>} />
          <div className="border-b border-line p-3">
            <label className="flex h-9 items-center gap-2 rounded-lg border border-line bg-pale px-3 text-xs text-muted focus-within:border-brand/30 focus-within:bg-white">
              <Search size={14} />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search number or message..." className="w-full bg-transparent text-ink outline-none placeholder:text-muted" />
            </label>
          </div>
          <div className="max-h-[560px] overflow-y-auto">
            {filtered.length === 0 ? (
              <div className="p-4"><EmptyState icon={MessageCircle} title="No chats yet" sub="Incoming and outgoing WhatsApp chats will appear here." /></div>
            ) : filtered.map((c) => {
              const active = activeChat?.jid === c.jid;
              return (
                <button key={c.jid} type="button" onClick={() => setActiveJid(c.jid)} className={`flex w-full items-start gap-3 border-b border-line px-4 py-3 text-left transition hover:bg-pale/70 ${active ? 'bg-mint/40' : 'bg-white'}`}>
                  <div className={`mt-0.5 grid size-9 shrink-0 place-items-center rounded-full ${active ? 'bg-brand text-white' : 'bg-pale text-brand'}`}>
                    {isGroup(c.jid) ? <UsersIcon /> : <Phone size={15} />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <b className="truncate text-xs font-semibold text-ink">{jidLabel(c.jid)}</b>
                      <span className="ml-auto shrink-0 text-[10px] text-muted">{fmtTs(c.lastTs)}</span>
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-muted">{c.lastDirection === 'out' ? 'You: ' : ''}{c.lastText || '—'}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </Card>

        <Card className="min-w-0 overflow-hidden">
          <CardHeader
            title={activeChat ? jidLabel(activeChat.jid) : 'Select a chat'}
            sub={activeChat ? `${activeChat.messages?.length || 0} messages in this conversation` : 'Choose a conversation to view and reply.'}
            action={activeChat ? <Badge status="Active">{isGroup(activeChat.jid) ? 'Group' : 'Chat'}</Badge> : null}
          />
          <div className="flex h-[560px] flex-col">
            <div className="min-h-0 flex-1 overflow-y-auto bg-pale/30 p-4">
              {!activeChat ? (
                <div className="flex h-full items-center justify-center"><EmptyState icon={MessageCircle} title="No chat selected" sub="Select a chat from the left to read and send messages." /></div>
              ) : (activeChat.messages || []).length === 0 ? (
                <div className="flex h-full items-center justify-center"><EmptyState icon={MessageCircle} title="No messages" sub="No messages in this chat yet." /></div>
              ) : (
                <div className="space-y-2">
                  {(activeChat.messages || []).map((m, idx) => {
                    const out = m.direction === 'out';
                    return (
                      <div key={`${m.ts}-${idx}`} className={`flex ${out ? 'justify-end' : 'justify-start'}`}>
                        <div className={`max-w-[85%] rounded-2xl px-3 py-2 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ${out ? 'rounded-br-md bg-mint text-ink' : 'rounded-bl-md border border-line bg-white text-ink'}`}>
                          <p className="whitespace-pre-wrap break-words text-xs leading-relaxed">{m.text}</p>
                          <div className={`mt-1 text-[10px] ${out ? 'text-brand/70' : 'text-muted'}`}>{fmtTs(m.ts)}</div>
                        </div>
                      </div>
                    );
                  })}
                  <div ref={bottomRef} />
                </div>
              )}
            </div>
            <div className="border-t border-line bg-white p-3">
              <div className="flex items-end gap-2">
                <textarea
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
                  rows={2}
                  placeholder={connected ? (activeChat ? `Message ${jidLabel(activeChat.jid)}...` : 'Select a chat first...') : 'Connect WhatsApp to send messages...'}
                  disabled={!connected || !activeChat || !canControl}
                  className="min-h-[44px] w-full resize-none rounded-xl border border-line bg-pale px-3 py-2 text-[13px] text-ink outline-none transition focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint disabled:opacity-60"
                />
                <Button variant="primary" onClick={send} disabled={!connected || !activeChat || !canControl || !draft.trim() || busy === 'send'} className="h-11 shrink-0 px-4">
                  {busy === 'send' ? <LoaderCircle size={15} className="animate-spin" /> : <Send size={15} />}
                  Send
                </Button>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] text-muted">
                <span>{canControl ? 'Enter to send. Shift+Enter for new line.' : 'Sign in with an authorized account to send messages.'}</span>
                <span className="inline-flex items-center gap-1"><CheckCircle2 size={11} className={connected ? 'text-brand' : 'text-muted'} /> Same WhatsApp session as the bot</span>
              </div>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

function UsersIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
  );
}
