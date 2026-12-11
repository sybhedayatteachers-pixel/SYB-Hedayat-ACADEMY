import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  Check,
  Database,
  Download,
  FileUp,
  LoaderCircle,
  LogIn,
  LogOut,
  RefreshCw,
  Shield,
  Sparkles,
  Upload,
  Users,
} from 'lucide-react';
import { CONFIG, todayISO } from '../lib/constants.js';
import { auditAndRepairDatabase } from '../lib/syncEngine.js';
import { Badge, Button, Card, CardHeader, PageHeader } from './ui.jsx';

export function SettingsPage({
  data,
  store,
  authState,
  syncStatus,
  fileRef,
  go,
  onRunSyncFix,
  onReloadSeed,
  onForceCloudSync,
  onRestoreBackup,
  onSignOut,
  onEnterLogin,
}) {
  const supabaseReady = Boolean(CONFIG.supabaseUrl && CONFIG.supabaseAnonKey);
  const [aiHealth, setAiHealth] = useState({ loading: true, configured: false, models: [], error: '' });
  const [testingAi, setTestingAi] = useState(false);
  const [aiTestMsg, setAiTestMsg] = useState('');
  const [confirmSeedReset, setConfirmSeedReset] = useState(false);
  const backupInputRef = useRef(null);

  const audit = useMemo(() => auditAndRepairDatabase(data), [data]);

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
        eyebrow="PREFERENCES & SYSTEM"
        title="Settings"
        sub="Manage Academy AI status, cloud sync, database integrity, team access, and backups."
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Academy AI Card */}
        <Card className="p-5">
          <div className="flex items-start gap-3">
            <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-mint text-brand">
              <Sparkles size={19} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-sm font-bold text-ink">
                  Academy AI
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
                Monitor Academy AI service availability and test live assistant connectivity.
              </p>
            </div>
          </div>

          <div className="mt-4 flex items-start gap-2 rounded-xl border border-line bg-pale p-3 text-xs leading-relaxed text-muted">
            <Shield size={15} className="mt-0.5 shrink-0 text-brand-2" />
            <span>
              {aiHealth.loading
                ? 'Checking AI service status…'
                : aiHealth.configured
                  ? 'AI assistant is connected and ready for academy queries.'
                  : 'AI assistant is currently unavailable. Please contact your administrator.'}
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
              Test AI connection
            </Button>
            <Button variant="secondary" size="sm" onClick={checkAiStatus}>
              <RefreshCw size={14} /> Refresh status
            </Button>
          </div>
        </Card>

        {/* Data & Cloud Sync Card */}
        <Card className="p-5">
          <div className="flex items-start gap-3">
            <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-mint text-brand">
              <Database size={19} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-sm font-bold text-ink">Data & Cloud Sync</h2>
                <Badge status={store.mode === 'cloud' ? 'Active' : 'Pending'}>
                  {syncStatus}
                </Badge>
              </div>
              <p className="mt-1 text-xs text-muted">
                {store.mode === 'cloud'
                  ? `Signed in as ${authState.user?.email || 'team member'}. Changes sync across devices in real time.`
                  : supabaseReady
                    ? 'Cloud sync is ready. Sign in to sync records across your team.'
                    : 'Running in local browser mode. Cloud sync is currently unavailable.'}
              </p>
            </div>
          </div>

          <div className="mt-4 flex items-start gap-2 rounded-xl border border-line bg-pale p-3 text-xs leading-relaxed text-muted">
            <Shield size={15} className="mt-0.5 shrink-0 text-brand-2" />
            <span>
              Data is synced securely in the cloud with role-based access control.
            </span>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {store.mode === 'cloud' ? (
              <>
                <Button variant="secondary" size="sm" onClick={onForceCloudSync}>
                  <RefreshCw size={14} /> Sync now
                </Button>
                <Button variant="danger" size="sm" onClick={onSignOut}>
                  <LogOut size={14} /> Sign out
                </Button>
              </>
            ) : (
              supabaseReady && (
                <Button variant="primary" size="sm" onClick={onEnterLogin}>
                  <LogIn size={14} /> Sign in to cloud
                </Button>
              )
            )}
          </div>
        </Card>

        {/* Database Relational Sync Audit */}
        <Card className="p-5">
          <div className="flex items-start gap-3">
            <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#f8f1e5] text-gold">
              <RefreshCw size={19} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-sm font-bold text-ink">
                  Database Sync & Integrity Audit
                </h2>
                <Badge status={audit.totalIssues === 0 ? 'Active' : 'Pending'}>
                  {audit.totalIssues === 0 ? 'All synced' : `${audit.totalIssues} items`}
                </Badge>
              </div>
              <p className="mt-1 text-xs text-muted">
                Verifies student-to-slot IDs, session attendance statuses, paused student slots, and Zoom assignments.
              </p>
            </div>
          </div>

          <div className="mt-4 max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-line bg-pale p-3">
            {audit.issues.length === 0 ? (
              <div className="flex items-center gap-2 text-xs font-medium text-brand">
                <Check size={14} /> All students, teachers, slots, attendance, and Zoom accounts are in sync.
              </div>
            ) : (
              audit.issues.slice(0, 8).map((iss, idx) => (
                <div key={idx} className="text-[11px] text-ink/90">
                  <b className="text-brand">{iss.category}:</b> {iss.message}
                </div>
              ))
            )}
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              variant="primary"
              size="sm"
              disabled={audit.autoFixableCount === 0}
              onClick={onRunSyncFix}
            >
              <Check size={14} /> Auto-fix {audit.autoFixableCount} link/status issue(s)
            </Button>
          </div>
        </Card>

        {/* Team Access & Backups */}
        <Card className="p-5">
          <div className="flex items-start gap-3">
            <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#edf2f2] text-brand-2">
              <ArrowDownToLine size={19} />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-sm font-bold text-ink">
                Team Access & Backups
              </h2>
              <p className="mt-1 text-xs text-muted">
                Manage staff invitations, download a full JSON snapshot, or import spreadsheets.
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
                <span className="text-[11px] text-muted">Public sign-up stays disabled</span>
              </div>
            </div>
            <Button size="sm" variant="secondary" onClick={() => go('User management')}>
              Manage users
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
                const blob = new Blob([JSON.stringify(data, null, 2)], {
                  type: 'application/json',
                });
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = `syb-academy-backup-${todayISO()}.json`;
                a.click();
                URL.revokeObjectURL(a.href);
              }}
            >
              <Download size={14} /> Download backup
            </Button>
            <Button size="sm" variant="secondary" onClick={() => backupInputRef.current?.click()}>
              <Upload size={14} /> Restore JSON
            </Button>
            <Button size="sm" variant="secondary" onClick={() => fileRef.current?.click()}>
              <FileUp size={14} /> Import spreadsheet
            </Button>
          </div>

          <div className="mt-4 rounded-xl border border-line bg-pale/60 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] text-muted">
                Dataset <b className="text-ink">v{data.version || 4}</b> · {(data.students || []).length} students · {(data.demos || []).length} demos · {(data.tasks || []).length} tasks · {(data.events || []).length} events
              </div>
              {onReloadSeed && !confirmSeedReset && (
                <Button size="sm" variant="ghost" onClick={() => setConfirmSeedReset(true)}>
                  <RefreshCw size={13} /> Reload sheet snapshot
                </Button>
              )}
              {onReloadSeed && confirmSeedReset && (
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
                    Confirm reload
                  </Button>
                </div>
              )}
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
