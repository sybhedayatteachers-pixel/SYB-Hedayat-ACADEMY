import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  CheckCircle2,
  Link2,
  LoaderCircle,
  LogOut,
  CalendarPlus,
  MessageCircle,
  PauseCircle,
  Phone,
  PlayCircle,
  QrCode,
  RefreshCw,
  Send,
  ShieldCheck,
  Wifi,
  WifiOff,
  Download,
} from 'lucide-react';
import { Badge, Button, Card, CardHeader, EmptyState, PageHeader } from './ui.jsx';
import { usePermissions } from '../lib/permissions.js';
import { downloadCsv } from '../lib/csvExport.js';

const API_BASE = (import.meta.env.VITE_WHATSAPP_BOT_API || '/api/whatsapp').replace(/\/+$/, '');
const API_TOKEN = String(import.meta.env.VITE_WHATSAPP_BOT_TOKEN || '').trim();

function api(path) {
  const full = `${API_BASE}${path}`;
  if (!API_TOKEN) return full;
  return `${full}${full.includes('?') ? '&' : '?'}token=${encodeURIComponent(API_TOKEN)}`;
}

function statusTone(status) {
  if (status === 'connected') return { label: 'Connected', cls: 'bg-mint text-brand border-brand/15' };
  if (status === 'qr') return { label: 'Scan QR code', cls: 'bg-[#f7f1e5] text-gold border-gold/20' };
  if (status === 'connecting' || status === 'starting') return { label: 'Connecting', cls: 'bg-[#edf2f2] text-brand-2 border-brand-2/15' };
  if (status === 'disconnected') return { label: 'Reconnecting', cls: 'bg-[#f7f1e5] text-gold border-gold/20' };
  if (status === 'logged_out') return { label: 'Logged out', cls: 'bg-danger/10 text-danger border-danger/20' };
  return { label: status || 'Unknown', cls: 'bg-pale text-muted border-line' };
}

function fmtTs(ts) {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleString('en-PK', { timeZone: 'Asia/Karachi', hour12: true });
  } catch {
    return ts;
  }
}

function jidLabel(jid) {
  if (!jid) return '';
  return String(jid).replace(/@s\.whatsapp\.net$/i, '').replace(/@lid$/i, '').replace(/@g\.us$/i, ' (group)');
}

function formatPhone(digits) {
  const d = String(digits || '').replace(/[^0-9]/g, '');
  if (!d) return '';
  if (d.startsWith('92') && d.length === 12) return `+92 ${d.slice(2, 5)} ${d.slice(5)}`;
  if (d.startsWith('0') && d.length === 11) return `0${d.slice(1, 4)} ${d.slice(4)}`;
  return `+${d}`;
}

function chatTitle(m) {
  if (m.chatName) return m.chatName;
  const byNumber = formatPhone(m.chatNumber);
  if (byNumber) return byNumber;
  return jidLabel(m.jid) || 'WhatsApp chat';
}

export function WhatsAppBotPage({ onNotify, go, onCreateDemo }) {
  const { canEdit, canManageStaff, member } = usePermissions();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [busy, setBusy] = useState('');
  const [recent, setRecent] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [testNumber, setTestNumber] = useState('');
  const [testMessage, setTestMessage] = useState('');
  const esRef = useRef(null);

  const canControl = canEdit || canManageStaff;

  const load = async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const res = await fetch(api('/api/status'), { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Could not load WhatsApp bot status (${res.status})`);
      setData(json);
      setError('');
      try {
        const [rRes, bRes] = await Promise.all([
          fetch(api('/api/recent-messages?limit=30'), { cache: 'no-store' }),
          fetch(api('/api/pending-bookings'), { cache: 'no-store' }),
        ]);
        const rJson = await rRes.json().catch(() => ({}));
        const bJson = await bRes.json().catch(() => ({}));
        if (rRes.ok) setRecent(Array.isArray(rJson.messages) ? rJson.messages : []);
        if (bRes.ok) setBookings(Array.isArray(bJson.bookings) ? bJson.bookings : []);
      } catch {
        // Recent/bookings are best-effort extras on top of the main status.
      }
    } catch (e) {
      setError(e?.message || 'Could not reach the WhatsApp bot service.');
    } finally {
      if (!quiet) setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const t = setInterval(() => load(true), 10000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (typeof EventSource === 'undefined') return undefined;
    try {
      const es = new EventSource(api('/api/events'));
      esRef.current = es;
      es.onmessage = (ev) => {
        try {
          const next = JSON.parse(ev.data);
          setData((prev) => ({ ...(prev || {}), ...next }));
          setError('');
        } catch {
          // ignore
        }
      };
      es.onerror = () => {
        try { es.close(); } catch { /* ignore */ }
        esRef.current = null;
      };
      return () => {
        try { es.close(); } catch { /* ignore */ }
      };
    } catch {
      return undefined;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function makeQr() {
      if (!data?.qr) {
        setQrDataUrl('');
        return;
      }
      try {
        const url = await QRCode.toDataURL(data.qr, {
          margin: 1,
          width: 280,
          color: { dark: '#174d3f', light: '#ffffff' },
        });
        if (!cancelled) setQrDataUrl(url);
      } catch {
        if (!cancelled) setQrDataUrl('');
      }
    }
    makeQr();
    return () => { cancelled = true; };
  }, [data?.qr]);

  const tone = statusTone(data?.status);
  const connected = data?.status === 'connected';
  const loggedOut = data?.status === 'logged_out';

  const handleLogout = async () => {
    if (!canControl) return;
    if (!confirm('Log out the WhatsApp session? You will need to scan a new QR code.')) return;
    setBusy('logout');
    try {
      const res = await fetch(api('/api/logout'), { method: 'POST' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) throw new Error(json.error || 'Logout failed');
      onNotify?.('WhatsApp session logged out.');
      await load(true);
    } catch (e) {
      onNotify?.(e?.message || 'Could not log out WhatsApp session.');
    } finally {
      setBusy('');
    }
  };

  const handleRelink = async () => {
    if (!canControl) return;
    if (!confirm('Connect WhatsApp again? A new QR code will appear - scan it with WhatsApp -> Linked Devices.')) return;
    setBusy('relink');
    try {
      const res = await fetch(api('/api/relink'), { method: 'POST' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) throw new Error(json.error || 'Could not start a new session');
      onNotify?.('New session started. Scan the QR code to connect WhatsApp.');
      await load(true);
    } catch (e) {
      onNotify?.(e?.message || 'Could not start a new WhatsApp session.');
    } finally {
      setBusy('');
    }
  };

  const handleToggleAutoReply = async () => {
    if (!canControl) return;
    const next = !(data?.autoReplyEnabled !== false);
    setBusy('autoreply');
    try {
      const res = await fetch(api('/api/autoreply'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: next }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) throw new Error(json.error || 'Could not change auto-reply');
      onNotify?.(next ? 'Auto-reply is on. The bot will answer new WhatsApp messages.' : 'Auto-reply is paused. New messages will wait for you in the Inbox.');
      await load(true);
    } catch (e) {
      onNotify?.(e?.message || 'Could not change auto-reply.');
    } finally {
      setBusy('');
    }
  };

  const handleAddBookingToDemos = async (booking) => {
    if (!onCreateDemo) {
      onNotify?.('Demo records can be added from the website when you are signed in.');
      return;
    }
    setBusy(`booking-${booking.id}`);
    try {
      const saved = await onCreateDemo({
        name: booking.name || '',
        date: booking.date || '',
        time: booking.time || '',
        course: booking.course || '',
        teacherPreference: booking.teacherPreference || '',
        contact: booking.contact || booking.whatsapp || '',
        whatsapp: booking.whatsapp || booking.contact || '',
        age: booking.age || '',
        country: booking.country || '',
        plan: booking.plan || '',
        status: 'Scheduled',
        enrollment: 'Pending',
        payment: 'Pending',
        source: 'WhatsApp Bot',
        notes: [booking.notes || '', booking.timezone ? `Timezone: ${booking.timezone}` : '', 'Booked on WhatsApp'].filter(Boolean).join(' | '),
      });
      if (saved === false) throw new Error('The demo could not be saved. The booking is still waiting here.');
      const ackRes = await fetch(api(`/api/pending-bookings/${encodeURIComponent(booking.id)}`), { method: 'POST' });
      const ack = await ackRes.json().catch(() => ({}));
      if (!ackRes.ok || ack.ok === false) throw new Error('The demo was saved, but the WhatsApp booking could not be marked as handled. Refresh and check Demos before trying again.');
      onNotify?.(`Demo added for ${booking.name || 'the student'}.`);
      await load(true);
    } catch (e) {
      onNotify?.(e?.message || 'Could not add the demo.');
    } finally {
      setBusy('');
    }
  };

  const handleSendTest = async () => {
    if (!canControl) return;
    const number = testNumber.replace(/[^0-9]/g, '');
    const message = testMessage.trim();
    if (!number || !message) {
      onNotify?.('Enter a phone number and a message first.');
      return;
    }
    setBusy('send');
    try {
      const res = await fetch(api('/api/send'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ number, message }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) throw new Error(json.error || 'Could not send message');
      onNotify?.('WhatsApp message sent.');
      setTestMessage('');
    } catch (e) {
      onNotify?.(e?.message || 'Could not send WhatsApp message.');
    } finally {
      setBusy('');
    }
  };

  const recentMessages = useMemo(() => {
    if (recent.length) return recent.slice(0, 20);
    return (data?.recentMessages || []).slice().reverse().slice(0, 20).map((m) => ({ ...m, direction: m.direction, chatName: '', chatNumber: '' }));
  }, [recent, data?.recentMessages]);
  const autoReplyEnabled = data?.autoReplyEnabled !== false;
  const logs = useMemo(() => (data?.logs || []).slice().reverse().slice(0, 30), [data?.logs]);
  const exportBookings = () => {
    const exported = downloadCsv(`SYB-whatsapp-demo-bookings-${new Date().toISOString().slice(0, 10)}.csv`, bookings.map((b) => ({
      Name: b.name, Phone: b.whatsapp || b.contact, Course: b.course, Age: b.age, Country: b.country,
      PreferredTeacher: b.teacherPreference, RequestedDate: b.date, RequestedTime: b.time,
      Timezone: b.timezone, Plan: b.plan, Notes: b.notes, BookingId: b.id,
    })));
    onNotify?.(exported ? `Exported ${bookings.length} WhatsApp bookings.` : 'There are no bookings to export.');
  };
  const exportRecent = () => {
    const exported = downloadCsv(`SYB-whatsapp-recent-messages-${new Date().toISOString().slice(0, 10)}.csv`, recentMessages.map((m) => ({
      Direction: m.direction === 'out' ? 'Sent' : 'Received', Contact: chatTitle(m), Phone: m.chatNumber || '',
      DateTime: fmtTs(m.ts), Type: m.type || '', Message: m.text || '',
    })));
    onNotify?.(exported ? `Exported ${recentMessages.length} recent messages.` : 'There are no messages to export.');
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="WHATSAPP BOT"
        title="WhatsApp Bot"
        sub="Connect SYB Hedayat WhatsApp, see live messages, and manage the bot service."
        primaryAction={
          <div className="flex items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold ${tone.cls}`}>
              <span className={`size-1.5 rounded-full ${connected ? 'bg-brand' : data?.status === 'qr' ? 'bg-gold' : 'bg-muted'}`} />
              {tone.label}
            </span>
            <Button variant="secondary" size="sm" onClick={() => load()} disabled={loading && !data}>
              <RefreshCw size={14} className={loading && !data ? 'animate-spin' : ''} />
              Refresh
            </Button>
          </div>
        }
      />

      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-danger/20 bg-danger/5 px-4 py-3 text-xs text-danger">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <div>
            <b className="block font-semibold">Could not reach the WhatsApp bot</b>
            <p className="mt-0.5 text-danger/80">{error}</p>
            <p className="mt-1 text-[11px] text-muted">
              The bot runs on the Oracle server. Make sure the bot service is running and the website can reach it.
            </p>
          </div>
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[420px_minmax(0,1fr)]">
        <Card className="overflow-hidden">
          <CardHeader
            title="WhatsApp Login"
            sub={connected ? 'Your WhatsApp is connected and ready.' : 'Scan the QR code with WhatsApp Business.'}
            action={connected ? <Badge status="Connected">Connected</Badge> : <Badge status={data?.status || 'Pending'}>{tone.label}</Badge>}
          />
          <div className="p-4 sm:p-5">
            {connected ? (
              <div className="flex items-start gap-3 rounded-2xl border border-brand/15 bg-mint/50 p-4">
                <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-white text-brand">
                  <CheckCircle2 size={22} />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-ink">WhatsApp is connected</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted">
                    Connected since {fmtTs(data?.connectedAt) || 'just now'}. The bot is running on the Oracle server.
                  </p>
                </div>
              </div>
            ) : (
              <>
                <div className="mx-auto flex min-h-[300px] max-w-[320px] items-center justify-center rounded-2xl border border-line bg-pale/50 p-4">
                  {loading && !data ? (
                    <div className="w-full max-w-[280px] space-y-3" aria-busy="true">
                      <span className="sr-only">Loading WhatsApp status…</span>
                      <div className="mx-auto aspect-square w-full animate-pulse rounded-xl bg-pale" />
                      <div className="mx-auto h-3 w-2/3 animate-pulse rounded bg-pale" />
                      <div className="mx-auto h-3 w-1/2 animate-pulse rounded bg-pale" />
                    </div>
                  ) : qrDataUrl ? (
                    <img src={qrDataUrl} alt="WhatsApp QR code" className="h-auto w-full max-w-[280px] rounded-xl bg-white p-2" />
                  ) : data?.status === 'logged_out' ? (
                    <div className="text-center">
                      <div className="mx-auto grid size-16 place-items-center rounded-2xl bg-danger/10 text-danger">
                        <WifiOff size={28} />
                      </div>
                      <p className="mt-3 text-sm font-bold text-ink">Session logged out</p>
                      <p className="mt-1 text-xs text-muted">Tap Connect again to get a new QR code.</p>
                    </div>
                  ) : (
                    <div className="text-center">
                      <div className="mx-auto grid size-16 place-items-center rounded-2xl bg-pale text-muted">
                        <QrCode size={28} />
                      </div>
                      <p className="mt-3 text-sm font-bold text-ink">Waiting for QR code</p>
                      <p className="mt-1 text-xs text-muted">
                        {data?.status === 'connecting' || data?.status === 'starting'
                          ? 'The bot is starting. The QR code will appear here.'
                          : 'If the QR does not appear, refresh or check the bot service.'}
                      </p>
                    </div>
                  )}
                </div>

                <div className="mt-4 space-y-2 rounded-xl border border-line bg-white p-3">
                  <p className="text-[11px] font-bold uppercase tracking-widest text-muted">How to connect</p>
                  <div className="space-y-2 text-xs text-ink">
                    <div className="flex gap-2"><span className="grid size-5 shrink-0 place-items-center rounded-full bg-mint text-[10px] font-bold text-brand">1</span><span>Open WhatsApp Business on the phone.</span></div>
                    <div className="flex gap-2"><span className="grid size-5 shrink-0 place-items-center rounded-full bg-mint text-[10px] font-bold text-brand">2</span><span>Go to <b>Linked Devices</b> and tap <b>Link a Device</b>.</span></div>
                    <div className="flex gap-2"><span className="grid size-5 shrink-0 place-items-center rounded-full bg-mint text-[10px] font-bold text-brand">3</span><span>Scan this QR code. The bot will stay connected on the Oracle server.</span></div>
                  </div>
                </div>
              </>
            )}

            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={() => load()} disabled={!!busy}>
                <RefreshCw size={14} /> Refresh status
              </Button>
              {canControl && loggedOut && (
                <Button variant="primary" size="sm" onClick={handleRelink} disabled={!!busy}>
                  {busy === 'relink' ? <LoaderCircle size={14} className="animate-spin" /> : <QrCode size={14} />}
                  Connect again
                </Button>
              )}
              {canControl && !loggedOut && (
                <Button variant="danger" size="sm" onClick={handleLogout} disabled={!!busy || !data}>
                  {busy === 'logout' ? <LoaderCircle size={14} className="animate-spin" /> : <LogOut size={14} />}
                  Log out session
                </Button>
              )}
            </div>

            {!canControl && (
              <p className="mt-3 text-[11px] text-muted">
                You can view the WhatsApp connection here. Sign in with an account that can manage settings to log out or send messages.
              </p>
            )}
          </div>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Bot Details" sub="Live service information from the Oracle server." />
            <div className="grid gap-3 p-4 sm:grid-cols-2 sm:p-5">
              <div className="rounded-xl border border-line bg-pale/50 p-3">
                <div className="text-[10px] font-bold uppercase tracking-widest text-muted">Bot name</div>
                <div className="mt-1 text-sm font-semibold text-ink">{data?.config?.botName || 'SYB WhatsApp Bot'}</div>
              </div>
              <div className="rounded-xl border border-line bg-pale/50 p-3">
                <div className="text-[10px] font-bold uppercase tracking-widest text-muted">AI model</div>
                <div className="mt-1 text-sm font-semibold text-ink break-words">{data?.config?.model || 'Not available'}</div>
              </div>
              <div className="rounded-xl border border-line bg-pale/50 p-3">
                <div className="text-[10px] font-bold uppercase tracking-widest text-muted">Service</div>
                <div className="mt-1 flex items-center gap-2 text-sm font-semibold text-ink">
                  {connected ? <Wifi size={15} className="text-brand" /> : <WifiOff size={15} className="text-muted" />}
                  {connected ? 'Running and connected' : 'Waiting for connection'}
                </div>
              </div>
              <div className="rounded-xl border border-line bg-pale/50 p-3">
                <div className="text-[10px] font-bold uppercase tracking-widest text-muted">Chats synced</div>
                <div className="mt-1 text-sm font-semibold text-ink">{data?.store?.chats ?? '-'}</div>
              </div>
              <div className="rounded-xl border border-line bg-pale/50 p-3">
                <div className="text-[10px] font-bold uppercase tracking-widest text-muted">Messages stored</div>
                <div className="mt-1 text-sm font-semibold text-ink">{data?.store?.messages ?? '-'}</div>
              </div>
              <div className="rounded-xl border border-line bg-pale/50 p-3">
                <div className="text-[10px] font-bold uppercase tracking-widest text-muted">Last update</div>
                <div className="mt-1 text-sm font-semibold text-ink">{fmtTs(data?.updatedAt) || '—'}</div>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Auto Reply"
              sub={autoReplyEnabled ? 'The bot answers new WhatsApp messages itself.' : 'Paused - new messages will wait for you in the Inbox.'}
              action={<Badge status={autoReplyEnabled ? 'Active' : 'Pending'}>{autoReplyEnabled ? 'On' : 'Paused'}</Badge>}
            />
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
              <p className="max-w-md text-xs leading-relaxed text-muted">
                Pause auto-reply when you want to handle chats yourself in the Inbox. Manual sending always works.
              </p>
              <Button variant={autoReplyEnabled ? 'secondary' : 'primary'} size="sm" onClick={handleToggleAutoReply} disabled={!canControl || busy === 'autoreply'}>
                {busy === 'autoreply' ? <LoaderCircle size={14} className="animate-spin" /> : autoReplyEnabled ? <PauseCircle size={14} /> : <PlayCircle size={14} />}
                {autoReplyEnabled ? 'Pause auto-reply' : 'Resume auto-reply'}
              </Button>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Message Queue"
              sub="Every WhatsApp message waits here and is answered - nothing is skipped, even in a big burst."
              action={<Badge status={(data?.queue?.failed || 0) > 0 ? 'Pending' : 'Active'}>{(data?.queue?.queued || 0) + (data?.queue?.active || 0)} in line</Badge>}
            />
            <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4 sm:p-5">
              {[
                ['Waiting', data?.queue?.queued, 'Messages in line'],
                ['Answering', data?.queue?.active, 'Being replied now'],
                ['Answered', data?.queue?.done, 'This session'],
                ['Failed', data?.queue?.failed, 'Check the logs'],
              ].map(([label, value, hint]) => (
                <div key={label} className="rounded-xl border border-line bg-pale/50 p-3">
                  <div className="text-[10px] font-bold uppercase tracking-widest text-muted">{label}</div>
                  <div className="mt-1 text-xl font-bold text-ink">{value ?? 0}</div>
                  <div className="text-[10px] text-muted">{hint}</div>
                </div>
              ))}
            </div>
          </Card>

          <Card>
              <CardHeader
                title="New demo bookings from WhatsApp"
                sub="Review every booking detail, then add it to Demos when ready."
                action={<div className="flex flex-wrap items-center gap-2"><Badge status={bookings.length ? 'Pending' : 'Active'}>{bookings.length} waiting</Badge><Button variant="secondary" size="sm" onClick={exportBookings} disabled={!bookings.length}><Download size={13} /> Export CSV</Button></div>}
              />
              {bookings.length === 0 ? <div className="p-4"><EmptyState icon={CalendarPlus} title="No pending demo bookings" sub="New bookings collected by WhatsApp will appear here with their contact and schedule details." /></div> : (
              <div className="grid gap-2 p-4 sm:p-5">
                {bookings.map((b) => (
                  <div key={b.id} className="grid gap-3 rounded-xl border border-line bg-pale/40 p-3.5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2"><b className="break-words text-sm font-semibold text-ink">{b.name || 'New demo'}</b><Badge status="Pending">Needs review</Badge></div>
                      <div className="mt-2 grid gap-x-4 gap-y-1 text-[11px] text-muted sm:grid-cols-2 xl:grid-cols-3">
                        <span><b className="text-ink">Phone:</b> {formatPhone(b.whatsapp || b.contact) || 'Not provided'}</span>
                        <span><b className="text-ink">Course:</b> {b.course || 'Not selected'}</span>
                        <span><b className="text-ink">Age:</b> {b.age || 'Not provided'}</span>
                        <span><b className="text-ink">Requested:</b> {[b.date, b.time && `${b.time}${b.timezone ? ` (${b.timezone})` : ' PKT'}`].filter(Boolean).join(' · ') || 'To confirm'}</span>
                        <span><b className="text-ink">Teacher:</b> {b.teacherPreference || 'No preference'}</span>
                        <span><b className="text-ink">Plan:</b> {b.plan || 'Not provided'}</span>
                        {b.country && <span><b className="text-ink">Country:</b> {b.country}</span>}
                        {b.notes && <span className="break-words sm:col-span-2"><b className="text-ink">Notes:</b> {b.notes}</span>}
                      </div>
                    </div>
                    <Button variant="primary" size="sm" onClick={() => handleAddBookingToDemos(b)} disabled={!canControl || busy === `booking-${b.id}`}>
                      {busy === `booking-${b.id}` ? <LoaderCircle size={14} className="animate-spin" /> : <CalendarPlus size={14} />}
                      Add to Demos
                    </Button>
                  </div>
                ))}
              </div>
              )}
          </Card>

          <Card>
            <CardHeader
              title="Send Test Message"
              sub="Send a quick WhatsApp message from the connected number."
              action={<Badge status={connected ? 'Active' : 'Pending'}>{connected ? 'Ready' : 'Connect first'}</Badge>}
            />
            <div className="space-y-3 p-4 sm:p-5">
              <label className="block">
                <span className="text-[11px] font-semibold text-ink">Phone number (with country code)</span>
                <input
                  value={testNumber}
                  onChange={(e) => setTestNumber(e.target.value)}
                  placeholder="923001234567"
                  className="mt-1.5 h-10 w-full rounded-lg border border-line bg-pale px-3 text-[13px] text-ink outline-none transition focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint"
                />
              </label>
              <label className="block">
                <span className="text-[11px] font-semibold text-ink">Message</span>
                <textarea
                  value={testMessage}
                  onChange={(e) => setTestMessage(e.target.value)}
                  rows={3}
                  placeholder="Assalamu Alaikum, this is SYB Hedayat Academy."
                  className="mt-1.5 w-full rounded-lg border border-line bg-pale px-3 py-2 text-[13px] text-ink outline-none transition focus:border-brand-2 focus:bg-white focus:ring-2 focus:ring-mint"
                />
              </label>
              <div className="flex items-center justify-between gap-3">
                <p className="text-[11px] text-muted">Use international format without +, for example 923001234567.</p>
                <Button variant="primary" size="sm" onClick={handleSendTest} disabled={!canControl || !connected || busy === 'send'}>
                  {busy === 'send' ? <LoaderCircle size={14} className="animate-spin" /> : <Send size={14} />}
                  Send
                </Button>
              </div>
            </div>
          </Card>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader title="Recent Messages" sub="Latest incoming and outgoing WhatsApp messages." action={<div className="flex flex-wrap items-center gap-2"><Badge status="Active">{connected ? recentMessages.length : 0}</Badge><Button variant="secondary" size="sm" onClick={exportRecent} disabled={!connected || !recentMessages.length}><Download size={13} /> Export CSV</Button></div>} />
          <div className="max-h-[420px] overflow-y-auto p-3 sm:p-4">
            {!connected ? (
              <EmptyState icon={MessageCircle} title="Messages are hidden" sub="Connect WhatsApp to see recent messages. A logged-out session shows no history." />
            ) : recentMessages.length === 0 ? (
              <EmptyState icon={MessageCircle} title="No messages yet" sub="New WhatsApp messages will appear here." />
            ) : (
              <div className="space-y-2">
                {recentMessages.map((m, idx) => {
                  const out = m.direction === 'out';
                  return (
                    <div key={`${m.ts}-${idx}`} className={`rounded-xl border px-3 py-2.5 ${out ? 'border-brand/15 bg-mint/40' : 'border-line bg-white'}`}>
                      <div className="flex flex-wrap items-center gap-2 text-[10px]">
                        <span className={`rounded-md px-1.5 py-0.5 font-bold ${out ? 'bg-brand/10 text-brand' : 'bg-pale text-muted'}`}>
                          {out ? 'Sent' : 'Received'}
                        </span>
                        <button type="button" onClick={() => go?.('WhatsApp Inbox')} className="font-medium text-brand hover:underline"><span>{chatTitle(m)}</span>{m.chatNumber ? <span className="ml-1.5 text-muted">{formatPhone(m.chatNumber)}</span> : null}</button>
                        <span className="ml-auto text-muted">{fmtTs(m.ts)}</span>
                      </div>
                      <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-ink">{m.text}</p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </Card>

        <Card className="min-w-0">
          <CardHeader title="Activity Log" sub="Connection and bot activity from the server." action={<Badge status="Active">{logs.length}</Badge>} />
          <div className="max-h-[420px] overflow-y-auto p-3 sm:p-4">
            {logs.length === 0 ? (
              <EmptyState icon={ShieldCheck} title="No activity yet" sub="Bot activity will appear here." />
            ) : (
              <div className="space-y-2">
                {logs.map((l, idx) => (
                  <div key={`${l.ts}-${idx}`} className="rounded-xl border border-line bg-pale/40 px-3 py-2">
                    <div className="flex flex-wrap items-center gap-2 text-[10px]">
                      <span className={`rounded-md px-1.5 py-0.5 font-bold ${l.level === 'error' ? 'bg-danger/10 text-danger' : l.level === 'warn' ? 'bg-[#f7f1e5] text-gold' : 'bg-mint text-brand'}`}>
                        {(l.level || 'info').toUpperCase()}
                      </span>
                      <span className="ml-auto text-muted">{fmtTs(l.ts)}</span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-ink">{l.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="How this is connected"
          sub="The WhatsApp service runs on the Oracle server. This website controls and shows it safely."
        />
        <div className="grid gap-3 p-4 text-xs text-muted sm:grid-cols-3 sm:p-5">
          <div className="rounded-xl border border-line bg-pale/40 p-3">
            <div className="mb-1 flex items-center gap-2 font-semibold text-ink"><Phone size={14} className="text-brand" /> Oracle server</div>
            <p>The WhatsApp bot runs 24/7 on your Oracle server and keeps the WhatsApp session.</p>
          </div>
          <div className="rounded-xl border border-line bg-pale/40 p-3">
            <div className="mb-1 flex items-center gap-2 font-semibold text-ink"><Link2 size={14} className="text-brand" /> Linked to this website</div>
            <p>This page talks to the bot through the website link, so the bot service stays separate from Cloudflare Pages.</p>
          </div>
          <div className="rounded-xl border border-line bg-pale/40 p-3">
            <div className="mb-1 flex items-center gap-2 font-semibold text-ink"><ShieldCheck size={14} className="text-brand" /> Academy actions</div>
            <p>The bot can be set up to handle leads, book demos, update academy records, and send admin alerts.</p>
          </div>
        </div>
      </Card>
    </div>
  );
}
