import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  LoaderCircle,
  MessageCircle,
  Pencil,
  PlugZap,
  RefreshCw,
  Send,
  Shield,
  Trash2,
  Unplug,
  User,
  Users,
  Video,
  Wifi,
} from 'lucide-react';
import {
  fmtTime,
  prettyDate,
  todayISO,
  whatsappHref,
} from '../lib/constants.js';
import {
  buildMeetingTopic,
  meetingShareTargets,
  resolveMeetingTarget,
  zoomMeetings,
} from '../lib/zoom.js';
import { Badge, Button, Card, CardHeader, EmptyState, FormSection, PageHeader } from './ui.jsx';
import { KindTag } from './KindTag.jsx';

// The Zoom Meeting SDK is large, so it loads only when someone actually joins.
const ZoomRoom = React.lazy(() =>
  import('./ZoomRoom.jsx').then((m) => ({ default: m.ZoomRoom }))
);

const inputCls =
  'h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink outline-0 transition focus:border-brand focus:ring-2 focus:ring-brand/15';
const labelCls = 'mb-1.5 block text-[11px] font-semibold text-muted';

function copyText(text, onNotify, label = 'Copied') {
  if (!text) return;
  try {
    navigator.clipboard.writeText(text);
    onNotify?.(label);
  } catch {
    onNotify?.('Could not copy automatically. Select the text and copy it.');
  }
}

function ConnectionCard({
  zoomStatus,
  canEdit,
  isAdmin,
  onRefreshStatus,
  onConnect,
  onDisconnect,
  onNotify,
}) {
  const [showForm, setShowForm] = useState(!zoomStatus?.configured);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    accountId: '',
    clientId: '',
    clientSecret: '',
    userId: 'me',
  });

  useEffect(() => {
    if (zoomStatus?.configured) setShowForm(false);
  }, [zoomStatus?.configured]);

  const submit = async () => {
    setBusy(true);
    const res = await onConnect(form);
    setBusy(false);
    if (res?.ok) {
      setForm({ accountId: '', clientId: '', clientSecret: '', userId: 'me' });
      setShowForm(false);
    }
  };

  const webhookUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/api/zoom/webhook` : '/api/zoom/webhook';

  return (
    <Card>
      <CardHeader
        title="Zoom Account"
        sub="Connect the academy's Zoom admin account to create meetings and send links from here."
        action={
          <div className="flex items-center gap-2">
            <Badge
              status={
                zoomStatus?.loading
                  ? 'Pending'
                  : zoomStatus?.configured && zoomStatus?.reachable !== false
                    ? 'Active'
                    : 'Inactive'
              }
            >
              {zoomStatus?.loading
                ? 'Checking…'
                : zoomStatus?.configured
                  ? zoomStatus?.reachable === false
                    ? 'Needs attention'
                    : 'Connected'
                  : 'Not connected'}
            </Badge>
            <Button size="sm" variant="ghost" onClick={() => onRefreshStatus?.()}>
              <RefreshCw size={14} /> Refresh
            </Button>
          </div>
        }
      />

      <div className="space-y-4 p-4 sm:p-5">
        {zoomStatus?.configured && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand/15 bg-mint/50 px-3.5 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-white text-brand">
                <Wifi size={17} />
              </div>
              <div className="min-w-0 text-xs">
                <b className="block break-words font-semibold text-ink">
                  {zoomStatus.account?.name || zoomStatus.account?.email || 'Zoom account connected'}
                </b>
                <span className="block break-all text-[11px] text-muted">
                  {zoomStatus.account?.email || zoomStatus.userId || 'Server-to-Server OAuth'}
                  {zoomStatus.source === 'environment' ? ' · configured by administrator' : ''}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {canEdit && (
                <Button size="sm" variant="secondary" onClick={() => setShowForm((v) => !v)}>
                  <PlugZap size={14} /> {showForm ? 'Cancel' : 'Change'}
                </Button>
              )}
              {isAdmin && (
                <Button
                  size="sm"
                  variant="danger"
                  onClick={async () => {
                    setBusy(true);
                    await onDisconnect();
                    setBusy(false);
                    setShowForm(true);
                  }}
                  disabled={busy}
                >
                  <Unplug size={14} /> Disconnect
                </Button>
              )}
            </div>
          </div>
        )}

        {zoomStatus?.error && (
          <div className="flex items-start gap-2 rounded-xl border border-danger/20 bg-danger/5 px-3 py-2.5 text-xs text-danger">
            <AlertTriangle size={15} className="mt-0.5 shrink-0" />
            <span>{zoomStatus.error}</span>
          </div>
        )}

        {showForm && (
          <div className="rounded-xl border border-line bg-pale/40 p-3.5">
            <div className="mb-3 flex items-start gap-2 text-[11px] leading-relaxed text-muted">
              <Shield size={15} className="mt-0.5 shrink-0 text-brand-2" />
              <span>
                Zoom does not allow email/password login for apps. Create a free{' '}
                <b className="text-ink">Server-to-Server OAuth</b> app in the Zoom Marketplace, then
                paste its Account ID, Client ID, and Client Secret here. Credentials are stored on
                the server only and are never shown in the browser again.
              </span>
            </div>
            <FormSection
              title="Zoom app credentials"
              desc="From your Zoom Server-to-Server OAuth app. Stored on the server only."
              tone="brand"
              icon={Shield}
            >
              <div>
                <label className={labelCls}>Account ID</label>
                <input
                  className={inputCls}
                  value={form.accountId}
                  onChange={(e) => setForm((p) => ({ ...p, accountId: e.target.value }))}
                  placeholder="From Zoom app credentials"
                  autoComplete="off"
                />
              </div>
              <div>
                <label className={labelCls}>Client ID</label>
                <input
                  className={inputCls}
                  value={form.clientId}
                  onChange={(e) => setForm((p) => ({ ...p, clientId: e.target.value }))}
                  placeholder="Zoom Client ID"
                  autoComplete="off"
                />
              </div>
              <div>
                <label className={labelCls}>Client Secret</label>
                <input
                  type="password"
                  className={inputCls}
                  value={form.clientSecret}
                  onChange={(e) => setForm((p) => ({ ...p, clientSecret: e.target.value }))}
                  placeholder="Zoom Client Secret"
                  autoComplete="new-password"
                />
              </div>
              <div>
                <label className={labelCls}>Meeting host (optional)</label>
                <input
                  className={inputCls}
                  value={form.userId}
                  onChange={(e) => setForm((p) => ({ ...p, userId: e.target.value }))}
                  placeholder="me or admin@academy.com"
                />
              </div>
            </FormSection>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="primary"
                onClick={submit}
                disabled={
                  busy ||
                  !canEdit ||
                  !isAdmin ||
                  !form.accountId ||
                  !form.clientId ||
                  !form.clientSecret
                }
              >
                {busy ? <LoaderCircle size={14} className="animate-spin" /> : <PlugZap size={14} />}
                Connect Zoom
              </Button>
              <a
                href="https://marketplace.zoom.us/develop/create"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-2 hover:underline"
              >
                Open Zoom Marketplace <ExternalLink size={12} />
              </a>
            </div>
            {!canEdit || !isAdmin ? (
              <p className="mt-2 text-[11px] text-muted">
                Sign in as an active academy Admin to connect or change Zoom.
              </p>
            ) : null}
          </div>
        )}

        {zoomStatus?.configured && (
          <div className="rounded-xl border border-line bg-white p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                {zoomStatus.webhookConfigured ? (
                  <CheckCircle2 size={15} className="text-brand" />
                ) : (
                  <AlertTriangle size={15} className="text-gold" />
                )}
                Live attendance {zoomStatus.webhookConfigured ? 'is connected' : 'needs one setup step'}
              </div>
              <Badge status={zoomStatus.webhookConfigured ? 'Active' : 'Pending'}>
                {zoomStatus.webhookConfigured ? 'Live' : 'Setup needed'}
              </Badge>
            </div>
            {!zoomStatus.webhookConfigured && (
              <div className="mt-2 space-y-2 text-[11px] leading-relaxed text-muted">
                <p>
                  In the Zoom app, open <b>Features → Access → Event Subscriptions</b>, add the
                  events below, and use this endpoint URL:
                </p>
                <div className="flex items-center gap-2 rounded-lg border border-line bg-pale px-2.5 py-2">
                  <code className="min-w-0 flex-1 break-all font-mono text-[10px] text-ink">
                    {webhookUrl}
                  </code>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => copyText(webhookUrl, onNotify, 'Webhook URL copied')}
                  >
                    <Copy size={13} />
                  </Button>
                </div>
                <p className="font-mono text-[10px] text-ink">
                  meeting.started · meeting.ended · meeting.participant_joined ·
                  meeting.participant_left
                </p>
                <p>
                  Then add the Zoom <b>Secret Token</b> as <code>ZOOM_WEBHOOK_SECRET_TOKEN</code> in
                  the server settings. Attendance is marked automatically only when both the
                  teacher and student join for at least 5 minutes.
                </p>
              </div>
            )}
          </div>
        )}

        {zoomStatus?.configured && (
          <div className="rounded-xl border border-line bg-white p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                {zoomStatus.meetingSdkConfigured ? (
                  <CheckCircle2 size={15} className="text-brand" />
                ) : (
                  <AlertTriangle size={15} className="text-gold" />
                )}
                In-website meetings{' '}
                {zoomStatus.meetingSdkConfigured ? 'are ready' : 'need Meeting SDK keys'}
              </div>
              <Badge status={zoomStatus.meetingSdkConfigured ? 'Active' : 'Pending'}>
                {zoomStatus.meetingSdkConfigured ? 'Ready' : 'Setup needed'}
              </Badge>
            </div>
            {!zoomStatus.meetingSdkConfigured && (
              <div className="mt-2 space-y-2 text-[11px] leading-relaxed text-muted">
                <p>
                  To join a Zoom class with video, audio and chat inside this website, add the
                  Meeting SDK credentials from your Zoom <b>Meeting SDK</b> app as server secrets:
                </p>
                <p className="font-mono text-[10px] text-ink">
                  ZOOM_MEETING_SDK_KEY · ZOOM_MEETING_SDK_SECRET
                </p>
                <p>
                  In the Zoom app, open <b>Meeting SDK → App Credentials</b>, copy the SDK Key and
                  SDK Secret, and add them in the server settings. The Meeting SDK app must be
                  activated. Until then, “Join here” shows a clear setup message and the normal
                  Zoom join link keeps working.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

function CreateMeetingCard({ data, canEdit, onCreateMeeting }) {
  const [kind, setKind] = useState('Demo');
  const [targetId, setTargetId] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    date: todayISO(),
    time: '',
    duration: 30,
    teacher: '',
    topic: '',
    sendLinks: true,
  });

  const demos = useMemo(
    () =>
      (data.demos || [])
        .filter((d) => d.status !== 'Cancelled')
        .sort((a, b) => `${a.date || ''}${a.time || ''}`.localeCompare(`${b.date || ''}${b.time || ''}`)),
    [data.demos]
  );
  const students = useMemo(
    () =>
      (data.students || [])
        .filter((s) => s.status !== 'Withdrawn')
        .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''))),
    [data.students]
  );
  const options = kind === 'Demo' ? demos : students;

  useEffect(() => {
    setTargetId('');
  }, [kind]);

  useEffect(() => {
    const target = resolveMeetingTarget(data, {
      kind,
      demoId: kind === 'Demo' ? targetId : '',
      studentId: kind === 'Class' ? targetId : '',
    });
    setForm((prev) => ({
      ...prev,
      teacher: target.teacherName || prev.teacher,
      date: target.date || prev.date,
      time: target.time || prev.time,
      topic: buildMeetingTopic(kind, target.name),
    }));
    // Only re-fill when the selected demo/student or kind changes, so typing in
    // the form is not overwritten by background data refreshes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, targetId]);

  const target = resolveMeetingTarget(data, {
    kind,
    demoId: kind === 'Demo' ? targetId : '',
    studentId: kind === 'Class' ? targetId : '',
  });

  const submit = async () => {
    setBusy(true);
    const res = await onCreateMeeting({
      kind,
      demoId: kind === 'Demo' ? targetId : '',
      studentId: kind === 'Class' ? targetId : '',
      studentName: target.name,
      teacher: form.teacher,
      date: form.date,
      time: form.time,
      duration: Number(form.duration) || 30,
      topic: form.topic,
      sendLinks: form.sendLinks,
    });
    setBusy(false);
    if (res?.ok) {
      setTargetId('');
    }
  };

  return (
    <Card>
      <CardHeader
        title="Create a Zoom meeting"
        sub="Book a demo or class meeting and optionally send the link to the student and teacher."
      />
      <div className="space-y-3 p-4 sm:p-5">
        <FormSection
          title="Who is the meeting for?"
          desc="Pick a demo or student, then the teacher."
          tone="brand"
          icon={Video}
        >
        <div className="sm:col-span-2">
          <span className={labelCls}>Meeting for</span>
          <div className="flex flex-wrap gap-2">
            {['Demo', 'Class'].map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                  kind === k
                    ? 'border-brand bg-brand text-white'
                    : 'border-line bg-white text-muted hover:border-brand/30'
                }`}
              >
                {k === 'Demo' ? 'Demo class' : 'Regular class'}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className={labelCls}>{kind === 'Demo' ? 'Select demo' : 'Select student'}</label>
          <select className={inputCls} value={targetId} onChange={(e) => setTargetId(e.target.value)}>
            <option value="">Choose {kind === 'Demo' ? 'a demo' : 'a student'}…</option>
            {options.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
                {row.date ? ` · ${row.date}` : ''}
                {row.time ? ` ${row.time}` : ''}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className={labelCls}>Teacher</label>
          <select
            className={inputCls}
            value={form.teacher}
            onChange={(e) => setForm((p) => ({ ...p, teacher: e.target.value }))}
          >
            <option value="">Unassigned</option>
            {(data.teachers || []).map((t) => (
              <option key={t.id || t.name} value={t.name}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
        </FormSection>

        <FormSection
          title="Date & time"
          desc="All times are Pakistan time (PKT)."
          tone="sky"
          icon={Clock}
        >
        <div>
          <label className={labelCls}>Date</label>
          <input
            type="date"
            className={inputCls}
            value={form.date}
            onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))}
          />
        </div>

        <div>
          <label className={labelCls}>Start time (PKT)</label>
          <input
            type="time"
            className={inputCls}
            value={form.time}
            onChange={(e) => setForm((p) => ({ ...p, time: e.target.value }))}
          />
        </div>

        <div>
          <label className={labelCls}>Duration (minutes)</label>
          <input
            type="number"
            min="5"
            max="600"
            className={inputCls}
            value={form.duration}
            onChange={(e) => setForm((p) => ({ ...p, duration: e.target.value }))}
          />
        </div>
        </FormSection>

        <FormSection
          title="Details & sharing"
          desc="Meeting topic and whether to send the link on WhatsApp."
          tone="amber"
          icon={Send}
        >
        <div className="sm:col-span-2">
          <label className={labelCls}>Meeting topic</label>
          <input
            className={inputCls}
            value={form.topic}
            onChange={(e) => setForm((p) => ({ ...p, topic: e.target.value }))}
            placeholder="Demo Class - Student Name"
          />
        </div>

        <label className="flex items-center gap-2 text-xs text-muted sm:col-span-2">
          <input
            type="checkbox"
            checked={form.sendLinks}
            onChange={(e) => setForm((p) => ({ ...p, sendLinks: e.target.checked }))}
            className="size-3.5 accent-[#174d3f]"
          />
          Send the Zoom link to the student and teacher on WhatsApp after creating it.
        </label>

        <div className="sm:col-span-2">
          <Button
            variant="primary"
            onClick={submit}
            disabled={busy || !canEdit || !targetId || !form.time || !form.teacher}
          >
            {busy ? <LoaderCircle size={15} className="animate-spin" /> : <Video size={15} />}
            Create Zoom meeting
          </Button>
          {!canEdit && (
            <span className="ml-2 text-[11px] text-muted">Sign in to create meetings.</span>
          )}
        </div>
        </FormSection>
      </div>
    </Card>
  );
}

function MeetingCard({
  meeting,
  data,
  canEdit,
  onSendLinks,
  onSyncMeeting,
  onDeleteMeeting,
  onPatchMeeting,
  onUpdateMeeting,
  onManualAttendance,
  onJoinInWebsite,
  onNotify,
  confirming,
  setConfirming,
}) {
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({
    topic: meeting.topic || '',
    date: meeting.date || todayISO(),
    time: meeting.time || '',
    duration: meeting.duration || 30,
    teacher: meeting.teacher || '',
  });
  const [savingEdit, setSavingEdit] = useState(false);
  const isPast = meeting.status === 'Ended' || (meeting.date && meeting.date < todayISO());
  const targets = meeting.joinUrl ? meetingShareTargets(data, meeting) : [];
  const participants = Array.isArray(meeting.participants) ? meeting.participants : [];

  return (
    <div className="rounded-xl border border-line bg-white p-3.5 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-sm font-bold text-ink">
              {meeting.topic || buildMeetingTopic(meeting.kind, meeting.studentName)}
            </h3>
            <KindTag item={{ kind: meeting.kind === 'Demo' ? 'demo' : 'class' }} />
            <Badge status={meeting.attendanceApplied ? 'Present' : isPast ? 'Pending' : 'Scheduled'}>
              {meeting.attendanceApplied
                ? 'Attendance marked'
                : isPast
                  ? 'Attendance pending'
                  : meeting.status || 'Scheduled'}
            </Badge>
            {meeting.hostedOutside && <Badge status="Pending">Outside Zoom</Badge>}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
            <span className="inline-flex items-center gap-1">
              <User size={12} /> {meeting.studentName || 'Student'}
            </span>
            <span className="inline-flex items-center gap-1">
              <Users size={12} /> {meeting.teacher || 'Teacher unassigned'}
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock size={12} /> {meeting.date ? prettyDate(meeting.date) : 'Date TBD'}
              {meeting.time ? ` · ${fmtTime(meeting.time)}` : ''}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {meeting.joinUrl && (
            <>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => copyText(meeting.joinUrl, onNotify, 'Zoom link copied')}
              >
                <Copy size={13} /> Link
              </Button>
              <Button size="sm" variant="primary" onClick={() => onJoinInWebsite(meeting)}>
                <Video size={13} /> Join here
              </Button>
              <a
                href={meeting.joinUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 text-xs font-semibold text-ink transition hover:border-brand/30"
              >
                <Video size={13} /> Zoom
              </a>
            </>
          )}
          {meeting.startUrl && (
            <a
              href={meeting.startUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 text-xs font-semibold text-ink transition hover:border-brand/30"
            >
              <Video size={13} /> Host
            </a>
          )}
          {canEdit && (
            <Button size="sm" variant="ghost" onClick={() => setEditing((v) => !v)}>
              <Pencil size={13} /> Edit
            </Button>
          )}
          {canEdit && (
            <Button
              size="sm"
              variant="ghost"
              className="text-danger"
              onClick={() => {
                if (confirming) {
                  onDeleteMeeting(meeting);
                  setConfirming('');
                } else {
                  setConfirming(meeting.id);
                }
              }}
            >
              <Trash2 size={13} /> {confirming ? 'Confirm delete' : 'Delete'}
            </Button>
          )}
        </div>
      </div>

      {meeting.joinUrl && (
        <div className="mt-2 rounded-lg border border-line bg-pale/50 px-2.5 py-1.5 font-mono text-[10px] text-muted">
          {meeting.joinUrl}
          {meeting.password ? ` · Passcode: ${meeting.password}` : ''}
        </div>
      )}

      {editing && (
        <div className="mt-3 rounded-xl border border-brand/20 bg-mint/20 p-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className={labelCls}>Meeting topic</label>
              <input
                className={inputCls}
                value={editForm.topic}
                onChange={(e) => setEditForm((p) => ({ ...p, topic: e.target.value }))}
              />
            </div>
            <div>
              <label className={labelCls}>Date</label>
              <input
                type="date"
                className={inputCls}
                value={editForm.date}
                onChange={(e) => setEditForm((p) => ({ ...p, date: e.target.value }))}
              />
            </div>
            <div>
              <label className={labelCls}>Start time (PKT)</label>
              <input
                type="time"
                className={inputCls}
                value={editForm.time}
                onChange={(e) => setEditForm((p) => ({ ...p, time: e.target.value }))}
              />
            </div>
            <div>
              <label className={labelCls}>Duration (minutes)</label>
              <input
                type="number"
                min="5"
                max="600"
                className={inputCls}
                value={editForm.duration}
                onChange={(e) => setEditForm((p) => ({ ...p, duration: e.target.value }))}
              />
            </div>
            <div>
              <label className={labelCls}>Teacher</label>
              <select
                className={inputCls}
                value={editForm.teacher}
                onChange={(e) => setEditForm((p) => ({ ...p, teacher: e.target.value }))}
              >
                <option value="">Unassigned</option>
                {(data.teachers || []).map((t) => (
                  <option key={t.id || t.name} value={t.name}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="primary"
              disabled={savingEdit}
              onClick={async () => {
                setSavingEdit(true);
                const res = await onUpdateMeeting(meeting, editForm);
                setSavingEdit(false);
                if (res?.ok) setEditing(false);
              }}
            >
              {savingEdit ? <LoaderCircle size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
              Save changes
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {targets.length > 0 && (
        <div className="mt-3 space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">
            Send the link
          </div>
          {targets.map((t) => (
            <div
              key={`${t.role}-${t.number}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line px-2.5 py-2"
            >
              <div className="min-w-0 text-[11px]">
                <b className="text-ink">
                  {t.name} <span className="font-normal text-muted">· {t.role}</span>
                </b>
                <div className="break-all text-muted">{t.number}</div>
              </div>
              <div className="flex gap-1.5">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => copyText(t.message, onNotify, `Message for ${t.name} copied`)}
                >
                  <Copy size={13} /> Copy
                </Button>
                {whatsappHref(t.number) && (
                  <a
                    href={whatsappHref(t.number, t.message)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 text-xs font-semibold text-ink transition hover:border-brand/30"
                  >
                    <MessageCircle size={13} /> WhatsApp
                  </a>
                )}
              </div>
            </div>
          ))}
          {canEdit && (
            <Button
              size="sm"
              variant="soft"
              onClick={async () => {
                await onSendLinks(meeting);
              }}
            >
              <Send size={13} /> Send both via academy WhatsApp
            </Button>
          )}
        </div>
      )}

      {isPast && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-2.5">
          <Button
            size="sm"
            variant="secondary"
            disabled={!canEdit || !meeting.zoomId || meeting.attendanceApplied}
            onClick={() => onSyncMeeting(meeting)}
          >
            <RefreshCw size={13} /> Sync from Zoom
          </Button>
          <Button size="sm" variant="ghost" onClick={() => onManualAttendance(meeting)}>
            Mark attendance manually
          </Button>
          {canEdit && !meeting.hostedOutside && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                onPatchMeeting(meeting.id, {
                  hostedOutside: true,
                  attendanceNote:
                    'Class was hosted directly on Zoom outside SYB. Mark attendance manually in Attendance.',
                })
              }
            >
              Hosted outside SYB Zoom
            </Button>
          )}
        </div>
      )}

      {meeting.attendanceNote && (
        <div className="mt-2 flex items-start gap-1.5 text-[11px] text-muted">
          <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-brand" />
          <span>{meeting.attendanceNote}</span>
        </div>
      )}

      {participants.length > 0 && (
        <div className="mt-2 rounded-lg border border-line bg-pale/40 px-2.5 py-2">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-muted">
            Zoom participants ({participants.length})
          </div>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink">
            {participants.slice(0, 8).map((p, idx) => (
              <span key={`${p.id || p.email || p.name}-${idx}`}>
                {p.name || p.email || 'Guest'}
                {p.duration ? ` · ${p.duration} min` : ''}
              </span>
            ))}
            {participants.length > 8 ? <span>+{participants.length - 8} more</span> : null}
          </div>
        </div>
      )}
    </div>
  );
}

export function ZoomPage({
  data,
  member,
  canEdit,
  isAdmin,
  zoomStatus,
  onRefreshStatus,
  onConnect,
  onDisconnect,
  onCreateMeeting,
  onSendLinks,
  onSyncMeeting,
  onDeleteMeeting,
  onPatchMeeting,
  onUpdateMeeting,
  onManualAttendance,
  go,
  askPrompt,
  onNotify,
}) {
  const [confirming, setConfirming] = useState('');
  const [roomMeeting, setRoomMeeting] = useState(null);
  const [tab, setTab] = useState('upcoming');
  const meetings = zoomMeetings(data);
  const today = todayISO();

  const upcoming = meetings
    .filter((m) => m.status !== 'Ended' && m.status !== 'Cancelled' && (!m.date || m.date >= today))
    .sort((a, b) => `${a.date || ''}${a.time || ''}`.localeCompare(`${b.date || ''}${b.time || ''}`));
  const past = meetings
    .filter((m) => m.status === 'Ended' || m.status === 'Cancelled' || (m.date && m.date < today))
    .sort((a, b) => `${b.date || ''}${b.time || ''}`.localeCompare(`${a.date || ''}${a.time || ''}`));
  const shown = tab === 'upcoming' ? upcoming : past;

  return (
    <div className="space-y-4 sm:space-y-5">
      <PageHeader
        eyebrow="ZOOM"
        title="Zoom Meetings"
        sub="Create demo and class meetings, send join links on WhatsApp, and track attendance automatically."
        primaryAction={
          <Button variant="secondary" size="sm" onClick={() => askPrompt?.('Create a Zoom meeting for today\'s demo')}>
            <Video size={14} /> Ask SYB Agent
          </Button>
        }
      />

      <ConnectionCard
        zoomStatus={zoomStatus}
        canEdit={canEdit}
        isAdmin={isAdmin}
        onRefreshStatus={onRefreshStatus}
        onConnect={onConnect}
        onDisconnect={onDisconnect}
        onNotify={onNotify}
      />

      <CreateMeetingCard data={data} canEdit={canEdit} onCreateMeeting={onCreateMeeting} />

      <Card>
        <CardHeader
          title="Zoom meetings"
          sub="Upcoming meetings and past meetings that need attendance."
          action={
            <div className="flex rounded-lg border border-line bg-pale p-0.5">
              {[
                ['upcoming', `Upcoming (${upcoming.length})`],
                ['past', `Past (${past.length})`],
              ].map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setTab(value)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                    tab === value ? 'bg-white text-ink shadow-xs' : 'text-muted'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          }
        />
        <div className="space-y-2.5 p-4 sm:p-5">
          {shown.length ? (
            shown.map((meeting) => (
              <MeetingCard
                key={meeting.id}
                meeting={meeting}
                data={data}
                canEdit={canEdit}
                onSendLinks={onSendLinks}
                onSyncMeeting={onSyncMeeting}
                onDeleteMeeting={onDeleteMeeting}
                onPatchMeeting={onPatchMeeting}
                onUpdateMeeting={onUpdateMeeting}
                onManualAttendance={onManualAttendance}
                onJoinInWebsite={setRoomMeeting}
                onNotify={onNotify}
                confirming={confirming === meeting.id}
                setConfirming={setConfirming}
              />
            ))
          ) : (
            <EmptyState
              icon={Video}
              title={tab === 'upcoming' ? 'No upcoming Zoom meetings' : 'No past Zoom meetings yet'}
              sub={
                tab === 'upcoming'
                  ? 'Create a meeting above and its join link will appear here.'
                  : 'Past meetings appear here with their Zoom participant report.'
              }
            />
          )}
        </div>
      </Card>

      <Card className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#f8f1e6] text-gold">
              <AlertTriangle size={17} />
            </div>
            <div className="min-w-0 text-xs">
              <b className="block font-semibold text-ink">Class hosted directly on Zoom?</b>
              <span className="text-[11px] text-muted">
                If a teacher called the student from their own Zoom account, SYB cannot verify who
                joined. Mark that attendance manually in Attendance.
              </span>
            </div>
          </div>
          <Button size="sm" variant="secondary" onClick={() => go('Attendance')}>
            Open Attendance
          </Button>
        </div>
      </Card>

      {roomMeeting && (
        <React.Suspense
          fallback={
            <div className="fixed inset-0 z-[80] grid place-items-center bg-[#0b1220] text-white">
              <div className="text-center">
                <LoaderCircle size={26} className="mx-auto animate-spin text-[#8ee3c1]" />
                <p className="mt-2 text-xs text-white/70">Loading the meeting room…</p>
              </div>
            </div>
          }
        >
          <ZoomRoom
            meeting={roomMeeting}
            member={member}
            onClose={() => setRoomMeeting(null)}
          />
        </React.Suspense>
      )}
    </div>
  );
}
