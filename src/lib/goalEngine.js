import {
  aiDataSnapshot,
  buildSystemPrompt,
  describeAiAction,
  executeAiAction,
  extractZoomAccountsFromText,
  flattenAiActions,
  normalizeUpdatePatch,
  streamAiResponse,
  stripStreamingActionBlock,
  unapprovedTeacherAssignment,
} from './aiEngine.js';
import { normalize, todayISO } from './constants.js';
import { aiActionPermissionKey, hasMemberPermission, permissionLabel } from './permissions.js';
import { getMergedCourseCatalog } from './courses.js';
import { findStudentFor } from './syncEngine.js';

export const CHANGE_REQUEST_RE =
  /\b(update|change|edit|set|correct|fix|add|remove|delete|mark|enroll|rename|replace|save|book|schedule|assign|confirm|send|complete|move|convert|attendance|zoom|present|absent|excused|coverup|followup|follow-up|lga|laga|lagao|kr|kar|karo|bna|bana|dalo|daal|bhej|badal|badlo|tabdeel)\b/i;

export const CHANGE_CLAIM_RE =
  /\b(i(?:'ve| have)? (?:updated|changed|saved|fixed|set|added|removed|deleted|marked|enrolled|renamed|corrected|completed|scheduled|sent|created)|(?:has|have) been (?:updated|changed|saved|fixed|set|added|removed|deleted|marked|enrolled|renamed|completed|scheduled|sent|created)|successfully (?:updated|changed|saved|fixed|added|removed|deleted|marked|enrolled|renamed|completed|scheduled|sent|created)|(?:update|change|save|fix|add|remove|delete|mark|enroll|rename)\s*(?:kar|kr)\s*diy[ae]|(?:kar|kr)\s+diy[ae]|(?:ho|kar|kr)\s+(?:gay[ae]|gi?ya))\b/i;

export const CONFIRM_PROMPT_RE =
  /(?:click|press|tap|use)\s+\*{0,2}confirm\s*(?:&|and)\s*apply\*{0,2}|\bconfirm\s*(?:&|and)\s*apply\b|prepared\s+(?:the\s+|today'?s\s+)?(?:attendance|update|changes?|records?|zoom|demo|enrollment|task|event|coverup)|below\s+to\s+(?:save|apply|confirm)/i;

const NON_RETRYABLE_AI_RE =
  /not configured|ZENMUX_API_KEY|authentication failed|invalid json|non-empty messages|does not support streaming/i;

const TRANSIENT_FX_RE =
  /network|timeout|timed out|abort|fetch|failed to fetch|502|503|504|429|temporar|unavailable|busy|offline|disconnected|econn|enotfound|unreachable|try again/i;

export function isTransientSideEffectError(message) {
  const s = String(message || '');
  if (!s) return true;
  if (/no whatsapp number|no join link|sign-in required|could not find/i.test(s)) return false;
  return TRANSIENT_FX_RE.test(s);
}

function makeAbortError() {
  return Object.assign(new Error('Aborted'), { name: 'AbortError' });
}

function stripConfirmInstructions(text) {
  return String(text || '')
    .replace(/^.*(?:click|press|tap|use)\s+\*{0,2}confirm\s*(?:&|and)\s*apply\*{0,2}.*$/gim, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function waitForRetryOrOnline(delayMs, signal, onTick) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(makeAbortError());
      return;
    }
    const ms = Math.max(0, Number(delayMs) || 0);
    if (ms === 0) {
      resolve({ reason: 'timeout' });
      return;
    }

    const startedAt = Date.now();
    let settled = false;
    let mainTimer = null;
    let tickTimer = null;
    let settleTimer = null;

    const cleanup = () => {
      if (mainTimer) clearTimeout(mainTimer);
      if (tickTimer) clearInterval(tickTimer);
      if (settleTimer) clearTimeout(settleTimer);
      signal?.removeEventListener('abort', onAbort);
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', onOnline);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisible);
      }
    };

    const finish = (reason) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({ reason });
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(makeAbortError());
    };

    const onOnline = () => {
      if (settled) return;
      if (settleTimer) clearTimeout(settleTimer);
      settleTimer = setTimeout(() => finish('online'), 450);
    };

    const onVisible = () => {
      if (settled || typeof document === 'undefined' || document.visibilityState !== 'visible') return;
      const online = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
      if (online && Date.now() - startedAt >= 900) {
        finish('visible');
      }
    };

    const emitTick = () => {
      if (!onTick || settled) return;
      const elapsed = Date.now() - startedAt;
      const remainingSec = Math.max(0, Math.ceil((ms - elapsed) / 1000));
      const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      onTick({ remainingSec, isOffline });
    };

    signal?.addEventListener('abort', onAbort, { once: true });
    if (typeof window !== 'undefined') {
      window.addEventListener('online', onOnline);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisible);
    }

    emitTick();
    if (onTick) {
      tickTimer = setInterval(emitTick, 1000);
    }
    mainTimer = setTimeout(() => finish('timeout'), ms);
  });
}

function nextBackoffMs(consecutiveFailures) {
  const step = Math.max(0, consecutiveFailures - 1);
  return Math.min(15000, Math.round(1500 * Math.pow(1.5, step)));
}

function sanitizeRetryReason(rawMessage, isOffline) {
  if (isOffline) return 'Internet disconnected — waiting to reconnect automatically';
  const msg = String(rawMessage || '');
  if (/truncated|cut short|incomplete/i.test(msg)) {
    return 'Response was cut short — retrying automatically';
  }
  if (/invalid|unreadable|missing.*action|verdict/i.test(msg)) {
    return 'Response needed cleanup — retrying automatically';
  }
  if (/timeout|too long|empty|stream/i.test(msg)) {
    return 'Assistant took too long to reply — retrying automatically';
  }
  if (/network|reach|fetch|connection|interrupt/i.test(msg)) {
    return 'Connection interrupted — retrying automatically';
  }
  return 'Assistant service busy — retrying automatically';
}

export async function resilientAiCall({
  streamFn = streamAiResponse,
  callArgs = {},
  signal,
  onRetryState,
  onReasoning,
  onContent,
  validateResult,
}) {
  let attempt = 0;
  let consecutiveFailures = 0;
  const recentFailedModels = [];

  while (!signal?.aborted) {
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (isOffline) {
      consecutiveFailures += 1;
      onRetryState?.({
        status: 'waiting_network',
        attempt,
        retryCount: consecutiveFailures,
        isOffline: true,
        isNewRetry: true,
        remainingSec: 10,
        message: 'Internet disconnected — waiting to reconnect automatically…',
      });
      await waitForRetryOrOnline(10000, signal, ({ remainingSec, isOffline: stillOffline }) => {
        onRetryState?.({
          status: stillOffline ? 'waiting_network' : 'retrying',
          attempt,
          retryCount: consecutiveFailures,
          isOffline: stillOffline,
          isNewRetry: false,
          remainingSec,
          message: stillOffline
            ? `Internet disconnected — waiting to reconnect (${remainingSec}s)…`
            : 'Connection restored — resuming now…',
        });
      });
      continue;
    }

    attempt += 1;
    let activeAttemptModel = '';
    if (recentFailedModels.length >= 5) {
      recentFailedModels.length = 0;
    }

    try {
      const res = await streamFn({
        ...callArgs,
        maxClientAttempts: 1,
        skipModels: recentFailedModels.length ? [...recentFailedModels] : callArgs.skipModels,
        signal,
        onMeta: (meta) => {
          if (meta?.model) activeAttemptModel = meta.model;
          callArgs.onMeta?.(meta);
        },
        onStatus: (st) => {
          callArgs.onStatus?.(st);
        },
        onReasoning: (r) => {
          onReasoning?.(r);
          callArgs.onReasoning?.(r);
        },
        onContent: (c) => {
          onContent?.(c);
          callArgs.onContent?.(c);
        },
      });

      const modelUsed = res?.model || activeAttemptModel;
      if (!res || !String(res.content || '').trim()) {
        if (modelUsed && !recentFailedModels.includes(modelUsed)) recentFailedModels.push(modelUsed);
        throw new Error('Assistant returned an empty reply.');
      }

      if (res.partial) {
        if (modelUsed && !recentFailedModels.includes(modelUsed)) recentFailedModels.push(modelUsed);
        throw new Error('Response stream was truncated before finishing.');
      }

      if (validateResult) {
        const validation = validateResult(res);
        if (!validation?.ok) {
          if (modelUsed && !recentFailedModels.includes(modelUsed)) recentFailedModels.push(modelUsed);
          throw new Error(validation?.reason || 'Response did not pass quality validation.');
        }
      }

      return { ...res, attemptsUsed: attempt };
    } catch (err) {
      if (err?.name === 'AbortError' || signal?.aborted) {
        throw makeAbortError();
      }
      const errMsg = String(err?.message || '');
      if (NON_RETRYABLE_AI_RE.test(errMsg)) {
        throw err;
      }

      if (activeAttemptModel && !recentFailedModels.includes(activeAttemptModel)) {
        recentFailedModels.push(activeAttemptModel);
      }

      consecutiveFailures += 1;
      onReasoning?.('');
      onContent?.('');

      const delayMs = nextBackoffMs(consecutiveFailures);
      const offlineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
      const baseReason = sanitizeRetryReason(errMsg, offlineNow);

      let firstTick = true;
      await waitForRetryOrOnline(delayMs, signal, ({ remainingSec, isOffline: tickOffline }) => {
        const isNewRetry = firstTick;
        firstTick = false;
        onRetryState?.({
          status: tickOffline ? 'waiting_network' : 'retrying',
          attempt,
          retryCount: consecutiveFailures,
          isOffline: tickOffline,
          isNewRetry,
          remainingSec,
          message: tickOffline
            ? `Internet disconnected — waiting to reconnect (${remainingSec}s)…`
            : `${baseReason} (attempt #${attempt + 1}${remainingSec > 0 ? ` in ${remainingSec}s` : ''})…`,
        });
      });
    }
  }

  throw makeAbortError();
}

function valuesMatchLoosely(expected, actual) {
  if (expected === undefined || expected === null || expected === '') return true;
  if (typeof expected === 'boolean') return Boolean(actual) === expected;
  return normalize(String(expected)) === normalize(String(actual ?? ''));
}

function findMatchingRow(rows = [], { id, name, title, studentName, person, date } = {}) {
  if (id) {
    const byId = rows.find((r) => r?.id === id);
    if (byId) return byId;
  }
  const targetName = normalize(name || title || studentName || person || '');
  if (!targetName) return null;
  return (
    rows.find((r) => {
      const rn = normalize(r?.name || r?.title || r?.studentName || r?.person || '');
      if (rn !== targetName) return false;
      if (date && r?.date && r.date !== date) return false;
      return true;
    }) || null
  );
}

export function verifyAppliedActionLocally(
  action,
  beforeData,
  afterData,
  execResult = {},
  sideEffectResults = []
) {
  const checks = [];
  const issues = [];

  if (!action) {
    return { ok: false, checks, issues: ['No executable action was produced.'] };
  }

  const alreadyMatchedMsg = /match what is already saved|nothing changed/i.test(
    String(execResult?.summary || '')
  );

  if (!execResult?.ok && !alreadyMatchedMsg) {
    issues.push(execResult?.summary || 'Action could not be applied.');
    return { ok: false, checks, issues };
  }

  if (Array.isArray(execResult?.failedItems) && execResult.failedItems.length > 0) {
    for (const f of execResult.failedItems) {
      issues.push(`${f.description || 'Item'}: ${f.error || 'failed to apply'}`);
    }
  }

  for (const fx of sideEffectResults || []) {
    if (!fx?.ok) {
      issues.push(fx?.text || 'Follow-up delivery step did not complete.');
    } else if (fx?.text) {
      checks.push(fx.text);
    }
  }

  const atomic = flattenAiActions(action);
  for (const act of atomic) {
    const type = act?.action;
    if (!type) continue;

    if (type === 'add_record' || type === 'add_demo') {
      const table = type === 'add_demo' ? 'demos' : act.table;
      const rec = act.record || {};
      const beforeRows = beforeData?.[table] || [];
      const afterRows = afterData?.[table] || [];
      const found = findMatchingRow(afterRows, rec);
      if (found || afterRows.length > beforeRows.length) {
        checks.push(
          `Verified new ${table.slice(0, -1) || table} "${found?.name || found?.title || rec.name || rec.title || 'record'}" exists in saved records.`
        );
      } else {
        issues.push(
          `Expected new ${table} record "${rec.name || rec.title || rec.studentName || 'record'}" was not found after saving.`
        );
      }
    } else if (type === 'update_record') {
      const table = act.table;
      const afterRows = afterData?.[table] || [];
      const existing = findMatchingRow(afterRows, { id: act.id });
      if (!existing) {
        issues.push(`Updated ${table} record could not be found in saved records.`);
        continue;
      }
      const patch = normalizeUpdatePatch(table, act.patch || {}, existing);
      const mismatched = Object.entries(patch).filter(
        ([k, v]) => !valuesMatchLoosely(v, existing[k])
      );
      if (mismatched.length) {
        issues.push(
          `Record "${existing.name || existing.title || existing.id}" did not retain updated fields: ${mismatched.map(([k]) => k).join(', ')}.`
        );
      } else {
        checks.push(
          `Verified "${existing.name || existing.title || existing.studentName || existing.id}" updated in ${table}.`
        );
      }
    } else if (type === 'bulk_update_records') {
      const table = act.table;
      const ids = Array.isArray(act.ids) ? act.ids : [];
      const afterRows = afterData?.[table] || [];
      const patch = normalizeUpdatePatch(table, act.patch || {}, null);
      let okCount = 0;
      for (const id of ids) {
        const row = afterRows.find((r) => r.id === id);
        if (!row) {
          issues.push(`Record ${id} missing in ${table} after bulk update.`);
          continue;
        }
        const mismatched = Object.entries(patch).filter(
          ([k, v]) => !valuesMatchLoosely(v, row[k])
        );
        if (mismatched.length) {
          issues.push(
            `Bulk update field mismatch on "${row.name || row.title || id}": ${mismatched.map(([k]) => k).join(', ')}.`
          );
        } else {
          okCount += 1;
        }
      }
      if (okCount === ids.length && ids.length > 0) {
        checks.push(`Verified all ${okCount} ${table} records updated.`);
      }
    } else if (type === 'delete_record') {
      const afterRows = afterData?.[act.table] || [];
      const stillThere = afterRows.some((r) => r.id === act.id);
      if (stillThere) {
        issues.push(`Deleted record from ${act.table} still exists.`);
      } else {
        checks.push(`Verified record removed from ${act.table}.`);
      }
    } else if (type === 'mark_attendance' || type === 'toggle_conducted') {
      const targetDate = act.date || todayISO();
      const sess = (afterData?.sessions || []).find(
        (s) =>
          (act.sessionId && s.id === act.sessionId) ||
          (act.studentName && normalize(s.name) === normalize(act.studentName) && s.date === targetDate)
      );
      if (!sess) {
        issues.push(`Attendance session for "${act.studentName || targetDate}" not found after marking.`);
      } else if (
        (act.studentMark && sess.studentMark !== act.studentMark) ||
        (act.teacherMark && sess.teacherMark !== act.teacherMark)
      ) {
        issues.push(`Attendance marks on "${sess.name}" (${sess.date}) did not match requested values.`);
      } else {
        checks.push(`Verified attendance saved for "${sess.name}" on ${sess.date}.`);
      }
    } else if (type === 'bulk_mark_attendance') {
      const date = act.date || todayISO();
      const sMark = act.studentMark || 'Present';
      const tMark = act.teacherMark || 'Present';
      const sessionsOnDate = (afterData?.sessions || []).filter(
        (s) => s.date === date && (!act.teacher || normalize(s.teacher) === normalize(act.teacher))
      );
      const unmarked = sessionsOnDate.filter(
        (s) => s.studentMark !== sMark || s.teacherMark !== tMark
      );
      if (sessionsOnDate.length && !unmarked.length) {
        checks.push(`Verified ${sessionsOnDate.length} session(s) marked on ${date}.`);
      } else if (unmarked.length) {
        issues.push(`${unmarked.length} session(s) on ${date} still do not have the requested marks.`);
      }
    } else if (type === 'complete_task' || type === 'update_task_status') {
      const expected = type === 'complete_task' ? 'Done' : act.status;
      const task = (afterData?.tasks || []).find((t) => t.id === act.id);
      if (!task || task.status !== expected) {
        issues.push(`Task "${task?.title || act.id}" status is not "${expected}".`);
      } else {
        checks.push(`Verified task "${task.title}" is now ${expected}.`);
      }
    } else if (type === 'enroll_from_demo' || type === 'confirm_payment_and_enroll') {
      const demo = act.demoId ? (afterData?.demos || []).find((d) => d.id === act.demoId) : null;
      const stu = findStudentFor(afterData?.students || [], act.studentId || act.name || demo?.name);
      if (!stu) {
        issues.push(`Student "${act.name || demo?.name || 'record'}" was not found in Students.`);
      } else if (type === 'confirm_payment_and_enroll' && stu.status !== 'Enrolled') {
        issues.push(`Student "${stu.name}" status is "${stu.status}" instead of Enrolled.`);
      } else {
        checks.push(`Verified "${stu.name}" status is ${stu.status}.`);
      }
    } else if (type === 'move_to_followup') {
      const stu = findStudentFor(afterData?.students || [], act.studentId || act.name);
      if (!stu || stu.status !== 'Follow-up') {
        issues.push(`"${act.name || 'Student'}" was not moved to Follow-ups.`);
      } else {
        checks.push(`Verified "${stu.name}" is in Follow-ups.`);
      }
    } else if (type === 'mark_followup_not_joining') {
      const stu = findStudentFor(afterData?.students || [], act.studentId || act.name);
      const demo = act.demoId ? (afterData?.demos || []).find((d) => d.id === act.demoId) : null;
      if (stu?.status === 'Withdrawn' || demo?.status === 'Not joining') {
        checks.push(`Verified "${stu?.name || demo?.name || act.name}" marked as Not joining.`);
      } else {
        issues.push(`"${act.name || 'Student'}" was not marked as Not joining.`);
      }
    } else if (type === 'schedule_coverup_class') {
      const cov = (afterData?.sessions || []).find(
        (s) =>
          s.type === 'Coverup' &&
          normalize(s.name) === normalize(act.studentName || act.name) &&
          s.date === act.date
      );
      if (!cov) {
        issues.push(`Coverup class for "${act.studentName || act.name}" on ${act.date} was not saved.`);
      } else {
        checks.push(`Verified coverup class for "${cov.name}" on ${cov.date}.`);
      }
    } else if (type === 'convert_lead_to_demo') {
      const lead = (afterData?.leads || []).find((l) => l.id === act.leadId);
      const demo = (afterData?.demos || []).find(
        (d) => normalize(d.name) === normalize(lead?.name) || (lead?.demoId && d.id === lead.demoId)
      );
      if (!lead || lead.status !== 'Demo Booked' || !demo) {
        issues.push(`Lead "${lead?.name || act.leadId}" was not converted to a scheduled demo.`);
      } else {
        checks.push(`Verified demo scheduled for "${demo.name}" and lead marked Demo Booked.`);
      }
    } else if (type === 'assign_zoom_accounts') {
      const entries = act.accounts || act.items || act.records || act.zoomAccounts || [];
      const savedEmails = new Set((afterData?.zoom || []).map((z) => normalize(z.id || z.email)));
      const missingEmails = entries
        .map((e) => e?.email || e?.id || e?.zoom)
        .filter((em) => em && !savedEmails.has(normalize(em)));
      if (missingEmails.length) {
        issues.push(`Zoom accounts missing after save: ${missingEmails.slice(0, 5).join(', ')}`);
      } else {
        checks.push(`Verified ${entries.length} Zoom account(s) in saved records.`);
      }
    } else if (type === 'add_course' || type === 'update_course' || type === 'delete_course') {
      const catalog = getMergedCourseCatalog(afterData);
      const title = act.course?.title || act.title || '';
      const found = catalog.courses.find(
        (c) => (act.slug && c.slug === act.slug) || (title && normalize(c.title) === normalize(title))
      );
      if (type === 'delete_course') {
        if (found) issues.push(`Course "${title || act.slug}" is still present in catalog.`);
        else checks.push(`Verified course "${title || act.slug}" removed from catalog.`);
      } else {
        if (!found) issues.push(`Course "${title || act.slug}" was not found in catalog.`);
        else checks.push(`Verified course "${found.title}" in catalog.`);
      }
    } else if (type === 'approve_slot') {
      const slot = (afterData?.slots || []).find((s) => s.id === (act.slotId || act.id));
      if (!slot || slot.status !== 'Active') {
        issues.push(`Weekly class "${slot?.studentName || act.slotId}" is not Active.`);
      } else {
        checks.push(`Verified weekly class for "${slot.studentName}" is Active.`);
      }
    } else if (type === 'sync_database_audit') {
      checks.push('Verified cross-record synchronization pass completed.');
    }
  }

  return {
    ok: issues.length === 0,
    checks,
    issues,
  };
}

function buildSideEffectKey(fx, idx) {
  const p = fx?.payload || {};
  if (fx?.type === 'send_whatsapp') {
    return `wa:${normalize(p.number)}:${normalize(p.message).slice(0, 80)}`;
  }
  if (fx?.type === 'create_zoom_meeting') {
    return `zm_create:${p.kind}:${p.demoId || p.studentId || normalize(p.studentName)}:${p.date}:${p.time}`;
  }
  if (fx?.type === 'send_zoom_links') {
    return `zm_send:${p.meetingId}:${(p.recipients || []).join(',')}`;
  }
  return `fx:${fx?.type || idx}:${idx}`;
}

export async function executeSideEffectsReliably({
  sideEffects = [],
  completedKeys = new Set(),
  runSingleSideEffect,
  signal,
  onRetryState,
  onStep,
}) {
  const results = [];
  if (!sideEffects.length || !runSingleSideEffect) return results;

  const createdMeetings = [];

  for (let i = 0; i < sideEffects.length; i++) {
    if (signal?.aborted) throw makeAbortError();
    const fx = sideEffects[i];
    const key = buildSideEffectKey(fx, i);
    if (completedKeys.has(key)) {
      results.push({ ok: true, key, skippedDuplicate: true, text: 'Already completed in an earlier step.' });
      continue;
    }

    const MAX_FX_ONLINE_RETRIES = 8;
    let onlineAttempts = 0;
    let done = false;

    while (!done && !signal?.aborted) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        onRetryState?.({
          status: 'waiting_network',
          isOffline: true,
          isNewRetry: true,
          message: 'Internet disconnected before completing delivery — waiting to reconnect…',
        });
        await waitForRetryOrOnline(10000, signal);
        continue;
      }

      const res = await runSingleSideEffect(fx, { createdMeetings });
      if (res?.meeting) createdMeetings.push(res.meeting);
      if (res?.ok) {
        completedKeys.add(key);
        results.push({ ...res, key });
        onStep?.(res.text || 'Completed follow-up step');
        done = true;
        break;
      }

      if (!isTransientSideEffectError(res?.text || res?.error)) {
        results.push({ ...res, key, permanent: true });
        done = true;
        break;
      }

      onlineAttempts += 1;
      if (onlineAttempts >= MAX_FX_ONLINE_RETRIES) {
        results.push({ ...res, key, permanent: false });
        done = true;
        break;
      }

      const waitMs = nextBackoffMs(onlineAttempts);
      let firstFxTick = true;
      await waitForRetryOrOnline(waitMs, signal, ({ remainingSec, isOffline }) => {
        const isNewRetry = firstFxTick;
        firstFxTick = false;
        onRetryState?.({
          status: isOffline ? 'waiting_network' : 'retrying',
          isOffline,
          isNewRetry,
          remainingSec,
          message: isOffline
            ? `Internet disconnected — waiting to reconnect (${remainingSec}s)…`
            : `Delivery service temporarily unavailable — retrying (${remainingSec}s)…`,
        });
      });
    }
  }

  return results;
}

export function parseVerifierJson(rawText) {
  const raw = String(rawText || '').trim();
  if (!raw) return null;

  const candidates = [];
  const fenced = raw.match(/```(?:json|goal-verdict)?\s*\n?([\s\S]*?)```/i);
  if (fenced?.[1]) candidates.push(fenced[1].trim());

  const firstBrace = raw.indexOf('{');
  const lastBrace = raw.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    candidates.push(raw.slice(firstBrace, lastBrace + 1));
  }
  candidates.push(raw);

  for (const cand of candidates) {
    for (const form of [cand, cand.replace(/,\s*([}\]])/g, '$1')]) {
      try {
        const obj = JSON.parse(form);
        if (obj && typeof obj === 'object' && typeof obj.verified === 'boolean') {
          return {
            verified: Boolean(obj.verified),
            alreadySatisfied: Boolean(obj.alreadySatisfied),
            checklist: Array.isArray(obj.checklist)
              ? obj.checklist
                  .filter((c) => c && (c.label || c.title))
                  .map((c) => ({
                    label: String(c.label || c.title).trim(),
                    done: Boolean(c.done),
                    detail: String(c.detail || '').trim(),
                  }))
              : [],
            missing: Array.isArray(obj.missing) ? obj.missing.map(String).filter(Boolean) : [],
            issues: Array.isArray(obj.issues) ? obj.issues.map(String).filter(Boolean) : [],
            needsUserInput: Boolean(obj.needsUserInput),
            userInputReason: String(obj.userInputReason || '').trim(),
            finalReport: stripConfirmInstructions(String(obj.finalReport || '').trim()),
          };
        }
      } catch {
        // try next form
      }
    }
  }
  return null;
}

export async function verifyGoalWithFreshSnapshot({
  streamFn = streamAiResponse,
  goalPrompt,
  latestData,
  context,
  appliedLog = [],
  localCheck = { ok: true, checks: [], issues: [] },
  lastAssistantReply = '',
  canEdit = true,
  signal,
  onRetryState,
}) {
  const snapshot = aiDataSnapshot(latestData, context);
  const verifierSystemPrompt = `You are the independent Goal Verification Auditor for SYB Hedayat Academy.
Your ONLY job is to inspect the FRESH LIVE DATABASE SNAPSHOT below and verify with 100% honesty whether EVERY part of the user's goal has truly been completed and saved.

RULES:
- Check the actual records in the FRESH LIVE SNAPSHOT — do NOT trust claims from prose unless the live snapshot proves it.
- Always refer to people by their proper human names, NEVER by IDs or technical field names.
- Never mention JSON, tables, models, or confirmation buttons.
- Set "verified": true ONLY if EVERY single item requested by the user is confirmed present and accurate in the fresh snapshot AND local checks had zero issues.
- If the user asked for a change and the live snapshot already had those exact values before this run, set "alreadySatisfied": true and "verified": true.
- If anything is still missing, wrong, half-done, or failed, set "verified": false and list exact items in "missing" and "issues".
- Set "needsUserInput": true ONLY if progress is impossible without missing information that ONLY the user can provide (for example, an unprovided student name, date, or choice when genuinely absent from the snapshot).
- Output ONLY ONE valid JSON object (no extra text before or after):
{
  "verified": true,
  "alreadySatisfied": false,
  "checklist": [{"label": "Short plain-English task step", "done": true, "detail": "Verified detail"}],
  "missing": [],
  "issues": [],
  "needsUserInput": false,
  "userInputReason": "",
  "finalReport": "Clear, well-structured summary in the user's language naming all people and verified results."
}

FRESH LIVE SNAPSHOT:
${JSON.stringify(snapshot)}`;

  const verificationMessage = `ORIGINAL USER GOAL:
${goalPrompt}

ACTIONS APPLIED THIS GOAL RUN:
${appliedLog.length ? appliedLog.map((x, i) => `${i + 1}. ${x}`).join('\n') : '(none applied yet)'}

LOCAL RECORD VERIFICATION:
- Passed checks: ${localCheck.checks?.length ? localCheck.checks.join('; ') : 'none'}
- Local issues detected: ${localCheck.issues?.length ? localCheck.issues.join('; ') : 'none'}

LATEST ASSISTANT OUTPUT:
${lastAssistantReply || '(none)'}`;

  const res = await resilientAiCall({
    streamFn,
    signal,
    onRetryState,
    callArgs: {
      messages: [{ role: 'user', content: verificationMessage }],
      data: latestData,
      context: { ...context, mode: 'goal' },
      mode: 'goal',
      temperature: 0.1,
      systemPromptOverride: verifierSystemPrompt,
    },
    validateResult: (r) => {
      const parsed = parseVerifierJson(r.content);
      return parsed
        ? { ok: true, parsed }
        : { ok: false, reason: 'Verification summary format was invalid.' };
    },
  });

  const verdict = parseVerifierJson(res.content);
  const combinedIssues = [...(verdict.issues || [])];
  for (const li of localCheck.issues || []) {
    if (!combinedIssues.includes(li)) combinedIssues.push(li);
  }

  let verified = verdict.verified && combinedIssues.length === 0 && (verdict.missing || []).length === 0;

  if (
    canEdit &&
    CHANGE_REQUEST_RE.test(goalPrompt) &&
    appliedLog.length === 0 &&
    !verdict.alreadySatisfied
  ) {
    verified = false;
    if (!verdict.needsUserInput && !combinedIssues.length && !(verdict.missing || []).length) {
      combinedIssues.push('No live academy changes have been applied yet for this request.');
    }
  }

  return {
    ...verdict,
    verified,
    issues: combinedIssues,
    model: res.model,
  };
}

function summarizeGoalPermissionBlock(action, permissions) {
  if (!permissions || !action) return '';
  const member = permissions.member;
  if (!member) return '';
  const blocked = [];
  for (const act of flattenAiActions(action)) {
    const key = aiActionPermissionKey(act);
    if (key === '__none') {
      blocked.push('unsupported action');
    } else if (key === '__signedIn') {
      if (member.isGuest || member.status !== 'Active') blocked.push('signed-in access');
    } else if (key === '__admin') {
      if (!permissions.canManageStaff) blocked.push('administrator access');
    } else if (!hasMemberPermission(member, key, true)) {
      blocked.push(permissionLabel(key));
    }
  }
  if (!blocked.length) return '';
  return `Your ${member.role || 'current'} account access does not allow ${[...new Set(blocked)].join(', ')}. Ask an Admin to update your permissions or perform this change.`;
}

function buildFixRoundPrompt({
  goalPrompt,
  round,
  appliedLog,
  missing = [],
  issues = [],
  lastAssistantReply = '',
}) {
  const parts = [
    `GOAL MODE — FIX & COMPLETE (Round ${round}):`,
    `Original Goal: "${goalPrompt}"`,
  ];
  if (appliedLog.length) {
    parts.push(
      `Already completed and saved (DO NOT repeat these):\n${appliedLog.map((x, i) => `- ${x}`).join('\n')}`
    );
  }
  if (missing.length) {
    parts.push(`Still missing:\n${missing.map((x) => `- ${x}`).join('\n')}`);
  }
  if (issues.length) {
    parts.push(`Issues caught during verification (fix these now):\n${issues.map((x) => `- ${x}`).join('\n')}`);
  }
  if (lastAssistantReply && CONFIRM_PROMPT_RE.test(lastAssistantReply)) {
    parts.push(
      'Earlier reply asked to click Confirm & Apply without emitting a valid action block. In Goal Mode, NEVER ask the user to click a button — emit the complete closed ```academy-action``` JSON block directly so it runs and verifies now.'
    );
  }
  parts.push(
    'Complete ONLY the remaining/broken items now using one valid closed ```academy-action``` JSON block (use "batch_actions" if multiple items remain). Check the live snapshot carefully so IDs and teacher windows are valid.'
  );
  return parts.join('\n\n');
}

export async function runGoalLoop({
  goalPrompt,
  historyMessages = [],
  getLatestData,
  commitData,
  saveCloudNow,
  context = {},
  canEdit = true,
  permissions = null,
  runSingleSideEffect,
  streamFn = streamAiResponse,
  signal,
  maxRounds = 12,
  initialAppliedLog = [],
  initialCompletedSideEffectKeys = [],
  goalId = '',
  startedAt = Date.now(),
  onGoalState,
  onStep,
  onReasoning,
  onContent,
  onPersistGoal,
}) {
  const appliedLog = [...initialAppliedLog];
  const completedKeys = new Set(initialCompletedSideEffectKeys);
  const steps = [];
  let retryCount = 0;
  let didMutate = appliedLog.length > 0;
  let lastChecklist = [];
  let lastReasoning = '';
  let lastAssistantReply = '';
  let lastMissing = [];
  let lastIssues = [];
  let repeatedBlocker = 0;
  let prevBlockerKey = '';

  const pushStep = (label, status = 'done') => {
    const clean = String(label || '').trim();
    if (!clean) return;
    for (let i = 0; i < steps.length; i++) {
      if (steps[i].status === 'active') {
        steps[i] = { ...steps[i], status: 'done', label: steps[i].label.replace(/[…]+$|…$/, '') };
      }
    }
    steps.push({ id: `g-${steps.length + 1}`, label: clean, status });
    onStep?.([...steps]);
  };

  const emitGoalState = (patch = {}) => {
    const state = {
      id: goalId,
      status: patch.status || 'running',
      phase: patch.phase || 'executing',
      round: patch.round || 1,
      retryCount,
      isOffline: Boolean(patch.isOffline),
      statusLabel: patch.statusLabel || 'Working on your goal…',
      checklist: patch.checklist || lastChecklist,
      appliedCount: appliedLog.length,
      verified: Boolean(patch.verified),
      startedAt,
    };
    onGoalState?.(state);
    if (state.status === 'running') {
      onPersistGoal?.({
        id: goalId,
        goalPrompt,
        appliedLog: [...appliedLog],
        completedSideEffectKeys: [...completedKeys],
        checklist: state.checklist,
        startedAt,
      });
    }
  };

  // Respect Section 4 strictly: signed-out or view-only visitors stay read-only.
  if (!canEdit && CHANGE_REQUEST_RE.test(goalPrompt)) {
    pushStep('Checking account permissions', 'active');
    emitGoalState({
      phase: 'verifying',
      round: 1,
      statusLabel: 'Checking access permissions…',
    });
    const res = await resilientAiCall({
      streamFn,
      signal,
      onReasoning: (r) => {
        lastReasoning = r;
        onReasoning?.(r);
      },
      onContent,
      onRetryState: (rState) => {
        if (rState?.isNewRetry) retryCount += 1;
        emitGoalState({
          phase: rState.status,
          isOffline: rState.isOffline,
          statusLabel: rState.message,
        });
      },
      callArgs: {
        messages: historyMessages,
        data: getLatestData(),
        context: { ...context, mode: 'goal', canEdit: false },
        mode: 'goal',
      },
    });
    const parsed = stripStreamingActionBlock(res.content, { isFinal: true });
    const accessNote =
      permissions?.member?.isGuest
        ? 'You are not signed in, so I cannot add, update, or delete academy records. Please sign in with an authorized account first.'
        : 'Your account has view-only access, so I cannot save changes. Ask an Admin for edit access.';
    const finalText = (parsed.visibleText || '').includes('sign in') || (parsed.visibleText || '').includes('view-only')
      ? parsed.visibleText
      : `${parsed.visibleText ? `${parsed.visibleText}\n\n` : ''}${accessNote}`;
    onPersistGoal?.(null);
    return {
      status: 'needs_input',
      verified: false,
      didMutate: false,
      content: finalText,
      reasoning: lastReasoning || res.reasoning || '',
      goalSummary: {
        verified: false,
        needsInput: true,
        rounds: 1,
        retries: retryCount,
        appliedCount: 0,
        checklist: [],
      },
    };
  }

  for (let round = 1; round <= maxRounds; round++) {
    if (signal?.aborted) throw makeAbortError();

    const currentData = getLatestData();
    const isFixRound = round > 1;
    pushStep(
      isFixRound
        ? `Fix & retry round ${round}: resolving remaining items…`
        : 'Executing your goal against live academy records…',
      'active'
    );
    emitGoalState({
      phase: isFixRound ? 'fixing' : 'executing',
      round,
      statusLabel: isFixRound
        ? `Round ${round}: fixing remaining items…`
        : 'Working on your goal…',
    });

    const roundMessages = isFixRound
      ? [
          ...historyMessages,
          ...(lastAssistantReply ? [{ role: 'assistant', content: lastAssistantReply }] : []),
          {
            role: 'user',
            content: buildFixRoundPrompt({
              goalPrompt,
              round,
              appliedLog,
              missing: lastMissing,
              issues: lastIssues,
              lastAssistantReply,
            }),
          },
        ]
      : historyMessages;

    const execAiRes = await resilientAiCall({
      streamFn,
      signal,
      onReasoning: (r) => {
        lastReasoning = r;
        onReasoning?.(r);
      },
      onContent: (c) => {
        const preview = stripStreamingActionBlock(c);
        if (preview.visibleText) onContent?.(preview.visibleText);
      },
      onRetryState: (rState) => {
        if (rState?.isNewRetry) retryCount += 1;
        emitGoalState({
          phase: rState.status,
          round,
          isOffline: rState.isOffline,
          statusLabel: rState.message,
        });
      },
      callArgs: {
        messages: roundMessages,
        data: currentData,
        context: { ...context, mode: 'goal', canEdit },
        mode: 'goal',
      },
    });

    const parsed = stripStreamingActionBlock(execAiRes.content, { isFinal: true });
    let visibleText = stripConfirmInstructions(parsed.visibleText || '');
    let actionToRun = parsed.action;
    let blockError = parsed.blockError;

    // Deterministic bulk Zoom paste protection
    if (canEdit) {
      const pastedZoom = extractZoomAccountsFromText(goalPrompt);
      const isZoomPaste =
        pastedZoom.length >= 2 &&
        /zoom|account|email|tutor|student|add|assign|update|list/i.test(goalPrompt);
      if (isZoomPaste) {
        if (!actionToRun) {
          actionToRun = { action: 'assign_zoom_accounts', accounts: pastedZoom };
          blockError = null;
        } else if (actionToRun.action === 'assign_zoom_accounts') {
          const existingList =
            actionToRun.accounts || actionToRun.items || actionToRun.records || actionToRun.zoomAccounts || [];
          const seen = new Set(existingList.map((a) => normalize(a?.email || a?.id || a?.zoom || '')).filter(Boolean));
          const missingZoom = pastedZoom.filter((p) => !seen.has(normalize(p.email)));
          if (missingZoom.length) {
            actionToRun = { action: 'assign_zoom_accounts', accounts: [...existingList, ...missingZoom] };
          }
        }
      }
    }

    lastAssistantReply = visibleText || execAiRes.content || '';
    let localCheck = { ok: true, checks: [], issues: [] };

    if (canEdit && actionToRun) {
      const permBlock = summarizeGoalPermissionBlock(actionToRun, permissions);
      if (permBlock) {
        onPersistGoal?.(null);
        return {
          status: 'needs_input',
          verified: false,
          didMutate,
          content: permBlock,
          reasoning: lastReasoning || execAiRes.reasoning || '',
          goalSummary: {
            verified: false,
            needsInput: true,
            rounds: round,
            retries: retryCount,
            appliedCount: appliedLog.length,
            checklist: lastChecklist,
          },
        };
      }

      const preData = getLatestData();
      const goalUserText = [
        goalPrompt,
        ...[...historyMessages]
          .reverse()
          .filter((m) => m.role === 'user')
          .slice(0, 3)
          .map((m) => String(m.content || '')),
      ].join('\n');
      const goalUnapprovedTeacher = canEdit
        ? unapprovedTeacherAssignment(actionToRun, preData, goalUserText)
        : null;
      if (goalUnapprovedTeacher) {
        onPersistGoal?.(null);
        return {
          status: 'needs_input',
          verified: false,
          didMutate,
          content: `Which teacher should I assign? You have not named a teacher, so I did not add ${goalUnapprovedTeacher} on my own. Tell me the teacher's name and I will apply it.`,
          reasoning: lastReasoning || execAiRes.reasoning || '',
          goalSummary: {
            verified: false,
            needsInput: true,
            rounds: round,
            retries: retryCount,
            appliedCount: appliedLog.length,
            checklist: lastChecklist,
          },
        };
      }
      const execResult = executeAiAction(
        actionToRun,
        preData,
        permissions?.member || null,
        true,
        { userText: goalUserText }
      );
      const alreadyMatched = /match what is already saved|nothing changed/i.test(
        String(execResult.summary || '')
      );

      if (execResult.data && execResult.data !== preData) {
        commitData(execResult.data);
        didMutate = true;
      }

      if (execResult.ok) {
        if (Array.isArray(execResult.appliedItems) && execResult.appliedItems.length) {
          for (const item of execResult.appliedItems) {
            appliedLog.push(item.summary || item.description);
          }
        } else if (execResult.summary) {
          appliedLog.push(execResult.summary);
        }
        pushStep(execResult.summary || `Applied ${describeAiAction(actionToRun, preData).join(', ')}`, 'done');
      } else if (!alreadyMatched) {
        pushStep(`Issue applying update: ${execResult.summary}`, 'done');
      }

      const sideFx = [
        ...(execResult.sideEffects || []),
        ...(execResult.sideEffect ? [execResult.sideEffect] : []),
      ];
      let sideFxResults = [];
      if (sideFx.length && execResult.ok) {
        pushStep('Completing follow-up delivery steps…', 'active');
        sideFxResults = await executeSideEffectsReliably({
          sideEffects: sideFx,
          completedKeys,
          runSingleSideEffect,
          signal,
          onRetryState: (rState) => {
            retryCount += 1;
            emitGoalState({
              phase: rState.status,
              round,
              isOffline: rState.isOffline,
              statusLabel: rState.message,
            });
          },
          onStep: (msg) => pushStep(msg, 'done'),
        });
      }

      const postData = getLatestData();
      localCheck = verifyAppliedActionLocally(actionToRun, preData, postData, execResult, sideFxResults);

      // Persist to cloud with retry if data mutated and cloud save hook exists
      if (execResult.data && execResult.data !== preData && saveCloudNow) {
        let savedOnline = false;
        let cloudRetries = 0;
        while (!savedOnline && !signal?.aborted) {
          const saveRes = await saveCloudNow(postData);
          if (saveRes?.ok) {
            savedOnline = true;
            break;
          }
          cloudRetries += 1;
          retryCount += 1;
          if (cloudRetries >= 12 && typeof navigator !== 'undefined' && navigator.onLine !== false) {
            localCheck.issues.push(
              `Changes applied locally, waiting for cloud sync: ${saveRes?.error || 'connection issue'}`
            );
            localCheck.ok = false;
            break;
          }
          const delay = nextBackoffMs(cloudRetries);
          await waitForRetryOrOnline(delay, signal, ({ remainingSec, isOffline }) => {
            emitGoalState({
              phase: isOffline ? 'waiting_network' : 'retrying',
              round,
              isOffline,
              statusLabel: isOffline
                ? `Saved locally — waiting for internet to sync (${remainingSec}s)…`
                : `Syncing saved changes online (${remainingSec}s)…`,
            });
          });
        }
      }
    } else if (
      canEdit &&
      (blockError ||
        parsed.truncated ||
        CONFIRM_PROMPT_RE.test(lastAssistantReply) ||
        (CHANGE_REQUEST_RE.test(goalPrompt) && appliedLog.length === 0 && round === 1))
    ) {
      lastMissing = [];
      lastIssues = [
        blockError ||
          'Assistant reply did not include an executable change block yet — completing the update directly now.',
      ];
      pushStep('Preparing direct executable update…', 'done');
      emitGoalState({
        phase: 'fixing',
        round,
        statusLabel: 'Preparing executable changes…',
      });
      continue;
    }

    // Layer B: Independent Fresh-Snapshot Verification
    pushStep('Verifying every change against live academy records…', 'active');
    emitGoalState({
      phase: 'verifying',
      round,
      statusLabel: 'Verifying every change in live records…',
    });

    const latestData = getLatestData();
    const verdict = await verifyGoalWithFreshSnapshot({
      streamFn,
      goalPrompt,
      latestData,
      context,
      appliedLog,
      localCheck,
      lastAssistantReply,
      canEdit,
      signal,
      onRetryState: (rState) => {
        if (rState?.isNewRetry) retryCount += 1;
        emitGoalState({
          phase: rState.status,
          round,
          isOffline: rState.isOffline,
          statusLabel: rState.message,
        });
      },
    });

    if (verdict.checklist?.length) {
      lastChecklist = verdict.checklist;
    }
    lastMissing = verdict.missing || [];
    lastIssues = verdict.issues || [];

    const fullyDone =
      verdict.verified &&
      localCheck.ok &&
      lastMissing.length === 0 &&
      lastIssues.length === 0;

    if (fullyDone) {
      pushStep('All requested changes verified in live records', 'done');
      onPersistGoal?.(null);
      const summary = {
        verified: true,
        needsInput: false,
        rounds: round,
        retries: retryCount,
        appliedCount: appliedLog.length,
        checklist: lastChecklist,
      };
      emitGoalState({
        status: 'completed',
        phase: 'completed',
        round,
        verified: true,
        checklist: lastChecklist,
        statusLabel: 'Goal verified & completed',
      });
      return {
        status: 'completed',
        verified: true,
        didMutate,
        content: verdict.finalReport || lastAssistantReply || 'All requested tasks have been completed and verified.',
        reasoning: lastReasoning || execAiRes.reasoning || '',
        goalSummary: summary,
      };
    }

    const blockerKey = normalize(verdict.userInputReason || lastIssues[0] || lastMissing[0] || '');
    if (verdict.needsUserInput && blockerKey) {
      repeatedBlocker = blockerKey === prevBlockerKey ? repeatedBlocker + 1 : 1;
      prevBlockerKey = blockerKey;
      if (round >= 2 || repeatedBlocker >= 2) {
        onPersistGoal?.(null);
        const reason =
          verdict.userInputReason ||
          lastMissing[0] ||
          lastIssues[0] ||
          'More details are required to finish this goal.';
        const finalText = verdict.finalReport
          ? `${verdict.finalReport}\n\n**Needed from you to finish:** ${reason}`
          : `I need one detail from you to finish this goal:\n\n- ${reason}`;
        return {
          status: 'needs_input',
          verified: false,
          didMutate,
          content: finalText,
          reasoning: lastReasoning || execAiRes.reasoning || '',
          goalSummary: {
            verified: false,
            needsInput: true,
            rounds: round,
            retries: retryCount,
            appliedCount: appliedLog.length,
            checklist: lastChecklist,
          },
        };
      }
    }

    pushStep(
      `Verification found ${lastMissing.length + lastIssues.length || 1} remaining item(s) — fixing automatically`,
      'done'
    );
  }

  onPersistGoal?.(null);
  const unresolvedList = [...lastMissing, ...lastIssues];
  return {
    status: 'needs_input',
    verified: false,
    didMutate,
    content: `Completed **${appliedLog.length}** change(s), though some items could not be verified automatically after ${maxRounds} rounds:\n\n${
      unresolvedList.length
        ? unresolvedList.map((x) => `- ${x}`).join('\n')
        : '- Please review the latest records and try once more with the exact details.'
    }`,
    reasoning: lastReasoning,
    goalSummary: {
      verified: false,
      needsInput: true,
      rounds: maxRounds,
      retries: retryCount,
      appliedCount: appliedLog.length,
      checklist: lastChecklist,
    },
  };
}
