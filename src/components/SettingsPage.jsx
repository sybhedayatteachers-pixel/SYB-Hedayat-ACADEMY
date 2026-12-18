import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  Cloud,
  Download,
  FileUp,
  LoaderCircle,
  MessageCircle,
  MonitorSmartphone,
  RefreshCw,
  Shield,
  Sparkles,
  Upload,
  Users,
  Video,
} from 'lucide-react';
import { CONFIG, formatBytes, jsonByteSize, todayISO } from '../lib/constants.js';
import { Badge, Button, Card, PageHeader } from './ui.jsx';
import { usePermissions } from '../lib/permissions.js';

export function SettingsPage({
  data,
  store,
  authState,
  syncStatus,
  lastSyncAt,
  pendingSaves,
  uiPrefs,
  setUiPrefs,
  onDailyWhatsAppSummary,
  fileRef,
  go,
  onReloadSeed,
  onRestoreBackup,
  onSignOut,
  onEnterLogin,
}) {
  const { canEdit, canManageStaff, can, member } = usePermissions();
  const canManageBackups = can ? can('manageBackups') : canEdit;
  const [aiHealth, setAiHealth] = useState({ loading: true, configured: false, models: [], error: '' });
  const [testingAi, setTestingAi] = useState(false);
  const [aiTestMsg, setAiTestMsg] = useState('');
  const [confirmSeedReset, setConfirmSeedReset] = useState(false);
  const backupInputRef = useRef(null);
  const payloadBytes = jsonByteSize(data);

  const checkAiStatus = async () => {
    setAiHealth((prev) => ({ ...prev, loading: true, error: '' }));
    try {
      const res = await fetch('/api/ai');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      setAiHealth({
        loading: false,
        configured: Boolean(json.configured),
        models: json.models || [],
        runtime: json.runtime || 'cloudflare-pages-function',
        error: '',
      });
    } catch (err) {
      setAiHealth({
        loading: false,
        configured: Boolean(CONFIG.zenmuxKey && CONFIG.zenmuxModels.length),
        models: CONFIG.zenmuxModels,
        error: err?.message || 'AI service unavailable',
      });
    }
  };

  useEffect(() => {
    checkAiStatus();
  }, []);

  const testLiveAi = async () => {
    setTestingAi(true);
    setAiTestMsg('');
    try {
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [{ role: 'user', content: 'Reply with: Academy AI connection verified.' }],
          max_tokens: 60,
          temperature: 0.1,
        }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || `HTTP ${res.status}`);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let gotContent = false;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const text = decoder.decode(value, { stream: true });
        if (text.includes('event: content')) gotContent = true;
      }
      setAiTestMsg(
        gotContent
          ? 'Connected and responding cleanly.'
          : 'AI service returned an empty response. Please try again.'
      );
    } catch {
      setAiTestMsg('Connection test failed. Please try again or contact your administrator.');
    }
    setTestingAi(false);
  };

  const handleBackupUpload = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const parsed = JSON.parse(e.target.result);
        onRestoreBackup(parsed);
      } catch {
        setAiTestMsg('');
      }
    };
    reader.readAsText(file);
    if (backupInputRef.current) backupInputRef.current.value = '';
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="ACADEMY SETTINGS"
        title="Settings"
        sub="Manage SYB Assistant, staff access, and academy data backups."
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* SYB Assistant Card */}
        <Card className="p-5">
          <div className="flex items-start gap-3">
            <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-mint text-brand">
              <Sparkles size={19} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-sm font-bold text-ink">
                  SYB Assistant
                </h2>
                <Badge status={aiHealth.configured ? 'Active' : 'Pending'}>
                  {aiHealth.loading
                    ? 'Checking…'
                    : aiHealth.configured
                      ? 'Ready'
                      : 'Unavailable'}
                </Badge>
              </div>
              <p className="mt-1 text-xs text-muted">
                Check whether SYB Assistant is online and test its response.
              </p>
            </div>
          </div>

          <div className="mt-4 flex items-start gap-2 rounded-xl border border-line bg-pale p-3 text-xs leading-relaxed text-muted">
            <Shield size={15} className="mt-0.5 shrink-0 text-brand-2" />
            <span>
              {aiHealth.loading
                ? 'Checking assistant status…'
                : aiHealth.configured
                  ? 'SYB Assistant is connected and ready to help.'
                  : 'SYB Assistant is currently unavailable. Please contact your administrator.'}
            </span>
          </div>

          {aiTestMsg && (
            <div className="mt-3 rounded-xl border border-brand/20 bg-mint/60 px-3 py-2 text-xs font-medium text-brand">
              {aiTestMsg}
            </div>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="primary" size="sm" disabled={testingAi} onClick={testLiveAi}>
              {testingAi ? <LoaderCircle size={14} className="animate-spin" /> : <Sparkles size={14} />}
              Test Assistant
            </Button>
            <Button variant="secondary" size="sm" onClick={checkAiStatus}>
              <RefreshCw size={14} /> Refresh status
            </Button>
          </div>
        </Card>

        {/* Staff Access & Data Backups */}
        <Card className="p-5">
          <div className="flex items-start gap-3">
            <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#edf2f2] text-brand-2">
              <ArrowDownToLine size={19} />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-sm font-bold text-ink">
                Staff Access &amp; Data Backups
              </h2>
              <p className="mt-1 text-xs text-muted">
                Manage staff invitations, save a backup file, or import spreadsheets.
              </p>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between rounded-xl border border-line bg-pale px-3.5 py-2.5">
            <div className="flex items-center gap-2.5">
              <Users size={16} className="text-brand-2" />
              <div className="text-xs">
                <b className="block font-semibold text-ink">
                  {(data.users || []).length} team member{(data.users || []).length === 1 ? '' : 's'}
                </b>
                <span className="text-[11px] text-muted">Only invited staff can sign in</span>
              </div>
            </div>
            <Button size="sm" variant="secondary" onClick={() => go('Staff Access')}>
              {canManageStaff ? 'Manage Staff' : 'View Staff'}
            </Button>
          </div>

          <input
            ref={backupInputRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => handleBackupUpload(e.target.files?.[0])}
          />

          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                const backupData = canManageStaff
                  ? data
                  : {
                      ...data,
                      agentChats: (data.agentChats || []).filter(
                        (c) => (c.ownerId || 'guest') === (member?.id || 'guest')
                      ),
                    };
                const blob = new Blob([JSON.stringify(backupData, null, 2)], {
                  type: 'application/json',
                });
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = `syb-academy-backup-${todayISO()}.json`;
                a.click();
                URL.revokeObjectURL(a.href);
              }}
            >
              <Download size={14} /> Save Backup
            </Button>
            {canManageBackups && (
              <>
                <Button size="sm" variant="secondary" onClick={() => backupInputRef.current?.click()}>
                  <Upload size={14} /> Restore Backup
                </Button>
                <Button size="sm" variant="secondary" onClick={() => fileRef.current?.click()}>
                  <FileUp size={14} /> Import spreadsheet
                </Button>
              </>
            )}
          </div>

          <div className="mt-4 rounded-xl border border-line bg-pale/60 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] text-muted">
                Academy Data · {(data.students || []).length} students · {(data.demos || []).length} demos · {(data.tasks || []).length} tasks · {(data.events || []).length} events
              </div>
              {canManageStaff && onReloadSeed && !confirmSeedReset && (
                <Button size="sm" variant="ghost" onClick={() => setConfirmSeedReset(true)}>
                  <RefreshCw size={13} /> Reset to Default Data
                </Button>
              )}
              {canManageStaff && onReloadSeed && confirmSeedReset && (
                <div className="flex items-center gap-1.5">
                  <Button size="sm" variant="secondary" onClick={() => setConfirmSeedReset(false)}>
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => {
                      setConfirmSeedReset(false);
                      onReloadSeed();
                    }}
                  >
                    Confirm reset
                  </Button>
                </div>
              )}
            </div>
          </div>
        </Card>

        <Card className="p-5 lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-mint text-brand">
                <Video size={19} />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-sm font-bold text-ink">Zoom Meetings</h2>
                <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted">
                  Connect the academy Zoom account, create demo and class meetings, send join
                  links on WhatsApp, and automatically mark attendance when both the teacher and
                  student join. Classes hosted directly on a teacher's own Zoom call are marked
                  manually.
                </p>
                <p className="mt-2 text-[11px] text-muted">
                  {(data.zoomMeetings || []).length} meeting
                  {(data.zoomMeetings || []).length === 1 ? '' : 's'} saved · Zoom accounts on
                  file: {(data.zoom || []).length}
                </p>
              </div>
            </div>
            <Button size="sm" variant="primary" onClick={() => go('Zoom Meetings')}>
              <Video size={14} /> Open Zoom Meetings
            </Button>
          </div>
        </Card>

        {/* Display Preferences (UI-only, saved on this device) */}
        <Card className="p-5">
          <div className="flex items-start gap-3">
            <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-mint text-brand">
              <MonitorSmartphone size={19} />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-sm font-bold text-ink">Display</h2>
              <p className="mt-1 text-xs text-muted">
                Applies to this device only — it does not affect records or the team. Dark mode is
                not available yet; this only changes spacing and text size.
              </p>
            </div>
          </div>
          <div className="mt-4 space-y-3">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted">Density</span>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {[
                  ['comfortable', 'Comfortable'],
                  ['compact', 'Compact (more rows)'],
                ].map(([value, label]) => {
                  const active = (uiPrefs?.density || 'comfortable') === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setUiPrefs?.((p) => ({ ...p, density: value }))}
                      className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                        active ? 'bg-brand text-white shadow-xs' : 'border border-line bg-white text-muted hover:border-brand/30 hover:text-ink'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted">Text size</span>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {[
                  ['sm', 'Small'],
                  ['md', 'Medium'],
                  ['lg', 'Large'],
                ].map(([value, label]) => {
                  const active = (uiPrefs?.fontSize || 'md') === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setUiPrefs?.((p) => ({ ...p, fontSize: value }))}
                      className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                        active ? 'bg-brand text-white shadow-xs' : 'border border-line bg-white text-muted hover:border-brand/30 hover:text-ink'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
            {(uiPrefs?.density === 'compact' || uiPrefs?.fontSize !== 'md') && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setUiPrefs?.({ density: 'comfortable', fontSize: 'md' })}
              >
                Reset display
              </Button>
            )}
          </div>
        </Card>

        {/* Sync Detail + Daily WhatsApp Summary */}
        <Card className="p-5">
          <div className="flex items-start gap-3">
            <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#edf2f2] text-brand-2">
              <Cloud size={19} />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-sm font-bold text-ink">Sync &amp; Daily Summary</h2>
              <p className="mt-1 text-xs text-muted">
                The database is the source of truth. Every change goes through it, and a failed
                save is rolled back automatically.
              </p>
            </div>
          </div>
          <div className="mt-4 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-pale px-3.5 py-2.5">
              <span className="font-semibold text-ink">Status</span>
              <Badge status={syncStatus === 'All changes saved' ? 'Active' : syncStatus === 'Could not save' ? 'Inactive' : 'Pending'}>
                {syncStatus || '—'}
              </Badge>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-pale px-3.5 py-2.5">
              <span className="font-semibold text-ink">Shared data size</span>
              <span className="text-muted">{formatBytes(payloadBytes)}</span>
            </div>
            {payloadBytes > 5 * 1024 * 1024 && (
              <p className="rounded-xl border border-gold/35 bg-[#fdf4e4] px-3.5 py-2.5 text-[11px] leading-relaxed text-ink">
                The shared data is getting large, which can slow saving. Consider archiving old
                classes or exporting a backup and removing records you no longer need.
              </p>
            )}
            <div className="rounded-xl border border-line bg-pale px-3.5 py-2.5 text-muted">
              {pendingSaves > 0
                ? `${pendingSaves} change(s) saving…`
                : lastSyncAt
                  ? `Last synced: ${new Date(lastSyncAt).toLocaleString('en-PK', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })}`
                  : 'Not synced yet in this session'}
              {authState?.user?.email ? (
                <span className="mt-1 block break-all">Signed in as {authState.user.email}</span>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button size="sm" variant="primary" onClick={() => onDailyWhatsAppSummary?.()}>
                <MessageCircle size={14} /> Copy Daily Summary
              </Button>
              <Button size="sm" variant="secondary" disabled={!canEdit} onClick={() => onDailyWhatsAppSummary?.(member?.whatsapp || '')}>
                <MessageCircle size={14} /> Send to My WhatsApp
              </Button>
            </div>
            <p className="text-[11px] leading-relaxed text-muted">
              The daily summary includes today's demos, classes, pending attendance, overdue tasks
              and students with a pending fee. Automatic morning sending is not connected to a
              scheduler yet — this button gives you the ready text in one click every day.
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}
