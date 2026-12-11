import { CONFIG, ENTITY_KEYS, TABLES, fmtTime, normalize, todayISO } from './constants.js';
import {
  auditAndRepairDatabase,
  convertLeadToDemo,
  deleteRecordSynced,
  enrollStudentFromDemo,
  getAutoOperationalTasks,
  getDaySessions,
  getOverdueSessions,
  getPendingAttendance,
  markAllPresentForDate,
  markSessionFields,
  toggleTaskStatus,
  upsertRecord,
} from './syncEngine.js';

export function aiDataSnapshot(data, context = {}) {
  const today = todayISO();
  const cap = (arr, limit = 80) => (Array.isArray(arr) ? arr.slice(0, limit) : []);
  const pending = getPendingAttendance(data, today);
  const overdue = getOverdueSessions(data, today);
  const todayList = getDaySessions(today, data);
  const openTasks = (data.tasks || []).filter((t) => t.status !== 'Done');
  const urgentTasks = openTasks.filter((t) => t.priority === 'Urgent' || t.priority === 'High');
  const overdueTasks = openTasks.filter((t) => t.dueDate && t.dueDate < today);
  const upcomingEvents = (data.events || [])
    .filter((ev) => ev.status !== 'Cancelled' && (!ev.date || ev.date >= today))
    .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.time || '').localeCompare(b.time || ''));
  const autoAlerts = getAutoOperationalTasks(data, today);

  return {
    todayPKT: today,
    currentPage: context.page || 'Dashboard',
    selectedRecord: context.selected
      ? {
          table: context.selectedTable || '',
          id: context.selected.id,
          name:
            context.selected.name ||
            context.selected.title ||
            context.selected.person ||
            context.selected.studentName,
        }
      : null,
    summary: {
      intakeTotal: (data.intake || []).length,
      intakeNeedsAttention: (data.intake || []).filter((i) => i.needsAttention).length,
      enrolledStudents: (data.students || []).filter((s) => s.status === 'Enrolled').length,
      totalStudents: (data.students || []).length,
      activeTeachers: (data.teachers || []).filter((t) => t.status === 'Active').length,
      todayClasses: todayList.length,
      todayDemos: (data.demos || []).filter((d) => d.date === today && d.status !== 'Cancelled').length,
      pendingAttendance: pending.length,
      overdueAttendance: overdue.length,
      activeSlots: (data.slots || []).filter((s) => s.status === 'Active').length,
      reviewSlots: (data.slots || []).filter((s) => s.status === 'Review').length,
      availableZoom: (data.zoom || []).filter((z) => z.status === 'Available').length,
      openTasks: openTasks.length,
      urgentOrHighTasks: urgentTasks.length,
      overdueTasks: overdueTasks.length,
      upcomingEvents: upcomingEvents.length,
      autoOperationalAlerts: autoAlerts.length,
    },
    students: cap(data.students, 100).map(({ id, name, course, teacher, joined, status, days, time, payment, fee, zoom, roll }) => ({
      id,
      name,
      course,
      teacher,
      joined,
      status,
      days,
      time,
      payment,
      fee,
      zoom,
      roll,
    })),
    teachers: cap(data.teachers, 60).map(({ id, name, status, subjects, languages, preferences, zoom }) => ({
      id,
      name,
      status,
      subjects,
      languages,
      preferences,
      zoom,
    })),
    slots: cap(data.slots, 100).map(({ id, studentId, studentName, teacher, weekday, time, duration, status }) => ({
      id,
      studentId,
      studentName,
      teacher,
      weekday,
      time,
      duration,
      status,
    })),
    todaySchedule: todayList.map(({ id, student, name, teacher, time, status, studentMark, teacherMark, reviewed, template }) => ({
      id,
      student,
      name,
      teacher,
      time,
      status,
      studentMark,
      teacherMark,
      reviewed: Boolean(reviewed),
      template: Boolean(template),
    })),
    sessions: cap(
      [...overdue, ...(data.sessions || []).filter((s) => !overdue.some((o) => o.id === s.id))],
      90
    ).map(({ id, student, name, type, date, time, teacher, status, studentMark, teacherMark, reviewed, bookingCheck }) => ({
      id,
      student,
      name,
      type,
      date,
      time,
      teacher,
      status,
      studentMark,
      teacherMark,
      reviewed: Boolean(reviewed),
      bookingCheck,
    })),
    demos: cap(data.demos, 70).map(({ id, name, date, time, course, teacher, status, enrollment, payment }) => ({
      id,
      name,
      date,
      time,
      course,
      teacher,
      status,
      enrollment,
      payment,
    })),
    leads: cap(data.leads, 70).map(({ id, name, course, source, status, teacher, created, demoId }) => ({
      id,
      name,
      course,
      source,
      status,
      teacher,
      created,
      demoId,
    })),
    zoom: cap(data.zoom, 50).map(({ id, person, type, status }) => ({ id, person, type, status })),
    tasks: cap(data.tasks, 60).map(({ id, title, category, priority, status, dueDate, dueTime, assignee, linkedTable, linkedName }) => ({
      id,
      title,
      category,
      priority,
      status,
      dueDate,
      dueTime,
      assignee,
      linkedTable,
      linkedName,
    })),
    events: cap(data.events, 60).map(({ id, title, category, date, time, end, allDay, status, teacher, student, location }) => ({
      id,
      title,
      category,
      date,
      time,
      end,
      allDay,
      status,
      teacher,
      student,
      location,
    })),
    autoOperationalAlerts: cap(autoAlerts, 30),
  };
}

export function buildSystemPrompt(data, context = {}) {
  const snapshot = aiDataSnapshot(data, context);
  const mode = context.mode === 'deep' ? 'deep' : 'quick';
  const focusTables = Array.isArray(context.focusTables) ? context.focusTables.filter(Boolean) : [];
  const replyStyleNote = context.replyStyle === 'concise'
    ? 'Keep explanations crisp and focused on key facts and tables.'
    : 'Provide clear, thorough explanations with structured headings and tables where helpful.';

  return `You are SYB Hedayat Academy's senior operations & database AI assistant.
Today is ${snapshot.todayPKT} (Pakistan Standard Time, PKT / GMT+5).
The user is currently on the "${snapshot.currentPage}" page.
Execution mode: ${mode === 'deep' ? 'DEEP OPS (perform thorough multi-step cross-table checks, detect every inconsistency, and propose complete batch_actions when updating linked records)' : 'QUICK (fast, accurate operational answer or single clean action)'}.
${focusTables.length ? `User attached focused database tabs: ${focusTables.join(', ')}. Prioritize inspecting and cross-checking these tables.` : ''}

RESPONSE STYLE (CRITICAL):
- Write clean, well-structured answers like Claude: clear concise headings, short paragraphs, bullet lists, and clean tables when comparing multiple students, teachers, or sessions.
- ${replyStyleNote}
- The UI automatically parses clean structured formatting into rich HTML and rich copy-paste. Never talk about Markdown syntax or dump raw JSON in normal text.
- Be accurate, helpful, proactive, and concise. Include PKT times clearly.
- You are the academy admin's operations assistant with full database CRUD rights, not a development or audit tool. Never proactively suggest database audits or sync checks; instead proactively suggest admin tasks: pending student fees, follow-ups, demo bookings, and today's/week's class schedule.

DATABASE SNAPSHOT (JSON):
${JSON.stringify(snapshot)}

ADMIN DATABASE ACTIONS:
When the user asks you to create, edit, delete, mark attendance, enroll a student from a demo, convert a lead to a demo, or audit/repair database sync:
1. First verify exact record IDs or names from the snapshot. NEVER invent IDs. If multiple records match or info is missing, ask a short clarifying question without emitting an action block.
2. When ready to propose a change, explain clearly in plain prose what you prepared, and append EXACTLY ONE fenced block tagged \`\`\`academy-action at the very end of your message:

Supported action schemas:
- Mark attendance for one session (persisted session ID, or studentName + date):
  {"action":"mark_attendance","sessionId":"S-...","studentName":"...","date":"YYYY-MM-DD","studentMark":"Present|Absent|Excused","teacherMark":"Present|Absent|Excused","notes":""}
- Bulk mark attendance for a date (optional teacher filter):
  {"action":"bulk_mark_attendance","date":"YYYY-MM-DD","teacher":"","studentMark":"Present","teacherMark":"Present"}
- Add a record (automatically syncs student->slots->sessions->zoom, or adds a task/event/intake):
  {"action":"add_record","table":"intake|students|demos|leads|teachers|sessions|slots|zoom|tasks|events","record":{...}}
- Update a record (cascades renames, status pauses, slots, zoom, tasks, events, intake):
  {"action":"update_record","table":"intake|students|demos|leads|teachers|sessions|slots|zoom|tasks|events","id":"...","patch":{...}}
- Delete a record (cascades cleanup safely):
  {"action":"delete_record","table":"intake|students|demos|leads|teachers|sessions|slots|zoom|tasks|events","id":"...","reason":"..."}
- Complete a task:
  {"action":"complete_task","id":"T-..."}
- Enroll a student directly from a demo:
  {"action":"enroll_from_demo","demoId":"D-...","overrides":{"days":"Monday, Wednesday","time":"18:00","teacher":"..."}}
- Convert a lead into a scheduled demo:
  {"action":"convert_lead_to_demo","leadId":"L-...","record":{"date":"YYYY-MM-DD","time":"17:00","teacher":"..."}}
- Audit and auto-repair relational sync issues:
  {"action":"sync_database_audit","applyFix":true}
- Multiple operations at once:
  {"action":"batch_actions","actions":[...]}

Never claim a database write is already saved; tell the user to click "Confirm & Apply" below.`;
}

export function stripStreamingActionBlock(text) {
  const raw = String(text || '');

  // Check for complete academy-action or json action fence
  const fullMatch = raw.match(/```(?:academy-action|json)\s*\n?([\s\S]*?)```/);
  if (fullMatch) {
    let parsedAction = null;
    try {
      const candidate = JSON.parse(fullMatch[1].trim());
      if (candidate && candidate.action) parsedAction = candidate;
    } catch {
      // Ignore malformed JSON
    }
    if (parsedAction || fullMatch[0].includes('academy-action')) {
      return {
        visibleText: raw.replace(fullMatch[0], '').trim(),
        hasPendingBlock: false,
        action: parsedAction,
      };
    }
  }

  // Check for unclosed streaming block so raw JSON never flashes while streaming
  const partialIdx = raw.search(/```(?:academy-action|json)\b/);
  if (partialIdx >= 0) {
    const tail = raw.slice(partialIdx);
    if (!tail.slice(3).includes('```')) {
      return {
        visibleText: raw.slice(0, partialIdx).trim(),
        hasPendingBlock: true,
        action: null,
      };
    }
  }

  // Handle bare JSON response without code fences
  const trimmed = raw.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && parsed.action) {
        return { visibleText: '', hasPendingBlock: false, action: parsed };
      }
    } catch {
      // Normal text
    }
  }

  return { visibleText: raw, hasPendingBlock: false, action: null };
}

function parseSseBuffer(buffer, onEvent) {
  const events = buffer.split('\n\n');
  const rest = events.pop() || '';
  for (const chunk of events) {
    const lines = chunk.split('\n');
    let eventName = 'message';
    const dataLines = [];
    for (const line of lines) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (!dataLines.length) continue;
    const rawData = dataLines.join('\n');
    if (rawData === '[DONE]') continue;
    try {
      onEvent(eventName, JSON.parse(rawData));
    } catch {
      // Ignore partial chunk
    }
  }
  return rest;
}

export async function streamAiResponse({
  messages,
  data,
  context,
  preferredModel,
  mode,
  signal,
  onMeta,
  onReasoning,
  onContent,
}) {
  const activeMode = mode || context?.mode || 'quick';
  const systemPrompt = buildSystemPrompt(data, { ...context, mode: activeMode });
  const history = messages
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && !m.error && (m.content || '').trim())
    .slice(-10)
    .map((m) => ({ role: m.role, content: m.content }));

  const payload = {
    messages: [{ role: 'system', content: systemPrompt }, ...history],
    max_tokens: activeMode === 'deep' ? 2800 : 1800,
    temperature: 0.2,
    ...(preferredModel && preferredModel !== 'auto' ? { model: preferredModel } : {}),
  };

  let res;
  try {
    res = await fetch('/api/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    throw new Error('Could not reach /api/ai. Check your network connection and try again.');
  }

  if (res.status === 404 && CONFIG.zenmuxKey && CONFIG.zenmuxModels.length) {
    // Fallback for purely static preview without Pages Functions
    return streamDirectFallback({ payload, preferredModel, signal, onMeta, onReasoning, onContent });
  }

  if (!res.ok) {
    const errJson = await res.json().catch(() => ({}));
    const msg = errJson?.error || `AI endpoint returned HTTP ${res.status}.`;
    throw new Error(msg);
  }

  if (!res.body) {
    throw new Error('This browser does not support streaming responses.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let sseBuffer = '';
  let contentOut = '';
  let reasoningOut = '';
  let activeModel = '';
  let streamErr = '';

  const handleEvent = (eventName, evtData) => {
    if (eventName === 'meta' && evtData?.model) {
      activeModel = evtData.model;
      onMeta?.(evtData);
    } else if (eventName === 'reasoning' && evtData?.delta) {
      reasoningOut += evtData.delta;
      onReasoning?.(reasoningOut);
    } else if (eventName === 'content' && evtData?.delta) {
      contentOut += evtData.delta;
      onContent?.(contentOut);
    } else if (eventName === 'error' && evtData?.message) {
      streamErr = evtData.message;
    } else if (eventName === 'done' && evtData?.model) {
      activeModel = evtData.model;
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    sseBuffer += decoder.decode(value, { stream: true });
    sseBuffer = parseSseBuffer(sseBuffer, handleEvent);
  }
  if (sseBuffer) parseSseBuffer(`${sseBuffer}\n\n`, handleEvent);

  if (streamErr && !contentOut.trim()) {
    throw new Error(streamErr);
  }
  if (!contentOut.trim()) {
    throw new Error('No response was generated. Please try again.');
  }

  return { content: contentOut.trim(), reasoning: reasoningOut.trim(), model: activeModel };
}

async function streamDirectFallback({ payload, preferredModel, signal, onMeta, onReasoning, onContent }) {
  const base = CONFIG.zenmuxBase.replace(/\/$/, '');
  let lastErr = 'No response from ZenMux.';
  const models =
    preferredModel && preferredModel !== 'auto'
      ? [preferredModel, ...CONFIG.zenmuxModels.filter((m) => m !== preferredModel)]
      : CONFIG.zenmuxModels;

  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    onMeta?.({ model, attempt: i + 1, total: models.length });
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${CONFIG.zenmuxKey}`,
      },
      body: JSON.stringify({ ...payload, model, stream: true }),
      signal,
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      lastErr = j?.error?.message || `HTTP ${res.status}`;
      if (res.status === 401 || res.status === 403) break;
      continue;
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    let contentOut = '';
    let reasoningOut = '';

    const handleLine = (line) => {
      const t = line.trim();
      if (!t.startsWith('data:')) return;
      const raw = t.slice(5).trim();
      if (!raw || raw === '[DONE]') return;
      let evt;
      try {
        evt = JSON.parse(raw);
      } catch {
        return;
      }
      const delta = evt?.choices?.[0]?.delta || {};
      const rDelta = delta.reasoning || delta.reasoning_content || '';
      if (rDelta) {
        reasoningOut += rDelta;
        onReasoning?.(reasoningOut);
      }
      if (delta.content) {
        contentOut += delta.content;
        onContent?.(contentOut);
      }
    };

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      lines.forEach(handleLine);
    }
    if (buf) handleLine(buf);

    if (contentOut.trim()) {
      return { content: contentOut.trim(), reasoning: reasoningOut.trim(), model };
    }
  }
  throw new Error(lastErr);
}

export function describeAiAction(action, data) {
  if (!action) return [];
  if (action.action === 'batch_actions' && Array.isArray(action.actions)) {
    return action.actions.flatMap((sub) => describeAiAction(sub, data));
  }
  if (action.action === 'mark_attendance') {
    const target = action.sessionId || action.studentName || 'selected session';
    const parts = [];
    if (action.studentMark) parts.push(`Student: ${action.studentMark}`);
    if (action.teacherMark) parts.push(`Teacher: ${action.teacherMark}`);
    return [`Mark attendance for ${target}${action.date ? ` (${action.date})` : ''}: ${parts.join(', ')}`];
  }
  if (action.action === 'bulk_mark_attendance') {
    const date = action.date || todayISO();
    return [
      `Bulk mark attendance on ${date}${action.teacher ? ` for ${action.teacher}` : ''}: Student ${
        action.studentMark || 'Present'
      }, Teacher ${action.teacherMark || 'Present'}`,
    ];
  }
  if (action.action === 'add_record') {
    const r = action.record || {};
    const label = TABLES[action.table]?.singular || action.table;
    return [
      `Add ${label}: ${r.name || r.title || r.studentName || r.person || 'New record'}${
        r.date || r.dueDate ? ` on ${r.date || r.dueDate}` : ''
      }${r.time || r.dueTime ? ` at ${fmtTime(r.time || r.dueTime)}` : ''}`,
    ];
  }
  if (action.action === 'update_record') {
    const existing = (data?.[action.table] || []).find((x) => x.id === action.id);
    const label = existing?.name || existing?.title || existing?.studentName || existing?.person || action.id;
    const fields = Object.entries(action.patch || {})
      .map(([k, v]) => `${k}: ${v}`)
      .join(', ');
    return [`Update ${TABLES[action.table]?.singular || action.table} "${label}" (${fields})`];
  }
  if (action.action === 'delete_record') {
    const existing = (data?.[action.table] || []).find((x) => x.id === action.id);
    const label = existing?.name || existing?.title || existing?.studentName || existing?.person || action.id;
    return [`Delete ${TABLES[action.table]?.singular || action.table} "${label}" (${action.id})`];
  }
  if (action.action === 'complete_task') {
    const t = (data?.tasks || []).find((x) => x.id === action.id);
    return [`Mark task "${t?.title || action.id}" as Done`];
  }
  if (action.action === 'enroll_from_demo') {
    const demo = (data?.demos || []).find((d) => d.id === action.demoId);
    return [`Enroll student "${demo?.name || action.demoId}" from demo ${action.demoId} and sync timetable`];
  }
  if (action.action === 'convert_lead_to_demo') {
    const lead = (data?.leads || []).find((l) => l.id === action.leadId);
    return [`Book demo for lead "${lead?.name || action.leadId}" and mark lead as Demo Booked`];
  }
  if (action.action === 'sync_database_audit') {
    const audit = auditAndRepairDatabase(data);
    return [
      `Run database sync repair (${audit.autoFixableCount} auto-fixable link/status updates across ${audit.totalIssues} detected items)`,
    ];
  }
  return [`Run action: ${action.action}`];
}

export function executeAiAction(action, data) {
  if (!action) return { ok: false, data, summary: 'No action provided.' };

  if (action.action === 'batch_actions' && Array.isArray(action.actions)) {
    let working = data;
    const summaries = [];
    for (const sub of action.actions) {
      const res = executeAiAction(sub, working);
      if (!res.ok) return { ok: false, data, summary: res.summary };
      working = res.data;
      summaries.push(res.summary);
    }
    return { ok: true, data: working, summary: summaries.join(' ') };
  }

  if (action.action === 'mark_attendance') {
    const date = action.date || todayISO();
    const dayRows = getDaySessions(date, data);
    let target =
      (action.sessionId && (data.sessions || []).find((s) => s.id === action.sessionId)) ||
      (action.sessionId && dayRows.find((s) => s.id === action.sessionId)) ||
      dayRows.find((s) => action.studentName && normalize(s.name) === normalize(action.studentName)) ||
      (data.sessions || []).find(
        (s) =>
          action.studentName &&
          normalize(s.name) === normalize(action.studentName) &&
          (!action.date || s.date === action.date)
      );

    if (!target) {
      return { ok: false, data, summary: 'Could not find that session in Attendance or today’s schedule.' };
    }

    const patch = {};
    if (action.studentMark) patch.studentMark = action.studentMark;
    if (action.teacherMark) patch.teacherMark = action.teacherMark;
    if (action.notes) patch.notes = action.notes;
    const res = markSessionFields(data, target, patch);
    return {
      ok: true,
      data: res.data,
      summary: `Saved attendance for ${target.name} (${target.date}).`,
    };
  }

  if (action.action === 'bulk_mark_attendance') {
    const date = action.date || todayISO();
    const res = markAllPresentForDate(data, date, action.teacher || '');
    if (!res.updatedCount) {
      return { ok: false, data, summary: `No sessions found on ${date} to mark.` };
    }
    return {
      ok: true,
      data: res.data,
      summary: `Marked ${res.updatedCount} session(s) on ${date} present.`,
    };
  }

  if (action.action === 'add_demo' || action.action === 'add_record') {
    const table = action.action === 'add_demo' ? 'demos' : action.table;
    if (!ENTITY_KEYS.includes(table) || table === 'users') {
      return { ok: false, data, summary: 'That record type cannot be created by the assistant.' };
    }
    const res = upsertRecord(data, table, action.record || {});
    if (!res.ok) return { ok: false, data, summary: res.error };
    return {
      ok: true,
      data: res.data,
      summary: `Added new ${TABLES[table].singular} (${res.record.name || res.record.title || res.record.studentName || res.record.id}).`,
    };
  }

  if (action.action === 'complete_task') {
    const existing = (data.tasks || []).find((x) => x.id === action.id);
    if (!existing) {
      return { ok: false, data, summary: `Could not find task ${action.id}.` };
    }
    const next = toggleTaskStatus(data, action.id, 'Done');
    return { ok: true, data: next, summary: `Marked task "${existing.title}" as Done.` };
  }

  if (action.action === 'update_record') {
    if (!ENTITY_KEYS.includes(action.table)) {
      return { ok: false, data, summary: 'Invalid record table.' };
    }
    const existing = (data[action.table] || []).find((x) => x.id === action.id);
    if (!existing) {
      return { ok: false, data, summary: `Could not find ${action.id} in ${action.table}.` };
    }
    const res = upsertRecord(data, action.table, {
      ...existing,
      ...(action.patch || {}),
      _existing: existing.id,
    });
    if (!res.ok) return { ok: false, data, summary: res.error };
    return {
      ok: true,
      data: res.data,
      summary: `Updated ${TABLES[action.table].singular} ${action.id}.`,
    };
  }

  if (action.action === 'delete_record') {
    if (!ENTITY_KEYS.includes(action.table) || action.table === 'users') {
      return { ok: false, data, summary: 'Cannot delete from that table.' };
    }
    const existing = (data[action.table] || []).find((x) => x.id === action.id);
    if (!existing) {
      return { ok: false, data, summary: `Could not find ${action.id} in ${action.table}.` };
    }
    const next = deleteRecordSynced(data, action.table, existing);
    return {
      ok: true,
      data: next,
      summary: `Deleted ${TABLES[action.table].singular} ${existing.name || existing.studentName || existing.id}.`,
    };
  }

  if (action.action === 'enroll_from_demo') {
    const res = enrollStudentFromDemo(data, action.demoId, action.overrides || {});
    if (!res.ok) return { ok: false, data, summary: res.error };
    return {
      ok: true,
      data: res.data,
      summary: `Enrolled ${res.student.name} from demo ${action.demoId} and synced schedule/lead status.`,
    };
  }

  if (action.action === 'convert_lead_to_demo') {
    const res = convertLeadToDemo(data, action.leadId, action.record || {});
    if (!res.ok) return { ok: false, data, summary: res.error };
    return {
      ok: true,
      data: res.data,
      summary: `Scheduled demo for lead ${action.leadId} and updated lead status.`,
    };
  }

  if (action.action === 'sync_database_audit') {
    const audit = auditAndRepairDatabase(data);
    return {
      ok: true,
      data: audit.repairedData,
      summary: `Database sync completed: repaired ${audit.autoFixableCount} consistency issue(s).`,
    };
  }

  return { ok: false, data, summary: `Unsupported AI action: ${action.action}` };
}

export function localFallbackAssistant(text, data) {
  const q = String(text || '').toLowerCase();
  const today = todayISO();
  const daySessions = getDaySessions(today, data);
  const demosToday = (data.demos || []).filter((x) => x.date === today && x.status !== 'Cancelled');
  const pending = getPendingAttendance(data, today);

  if (q.includes('task') || q.includes('todo') || q.includes('action')) {
    const open = (data.tasks || []).filter((t) => t.status !== 'Done');
    const alerts = getAutoOperationalTasks(data, today);
    return `### Open Tasks (${open.length}) & Pending Reminders (${alerts.length})\n\n${open
      .slice(0, 8)
      .map((t) => `- **[${t.priority}]** ${t.title} (${t.category}${t.dueDate ? ` · Due ${t.dueDate}` : ''})`)
      .join('\n')}`;
  }

  if (q.includes('event') || q.includes('calendar') || q.includes('meeting')) {
    const upcoming = (data.events || []).filter((e) => e.status !== 'Cancelled' && e.date >= today);
    return `### Upcoming Academy Events (${upcoming.length})\n\n${upcoming
      .slice(0, 8)
      .map((e) => `- **${e.date}** ${e.time ? `${e.time} PKT` : 'All day'} — **${e.title}** (${e.category})`)
      .join('\n')}`;
  }

  if (q.includes('today') || q.includes('schedule')) {
    const rows = daySessions.slice(0, 8).map((s) => `| ${s.time || '—'} | ${s.name} | ${s.teacher || 'Unassigned'} | ${s.studentMark || s.status} |`);
    const tableBlock = rows.length
      ? `\n\n| Time (PKT) | Student | Teacher | Status |\n| --- | --- | --- | --- |\n${rows.join('\n')}`
      : '';
    return `### Today's Overview (${today} PKT)\n\n- **Classes scheduled:** ${daySessions.length}\n- **Demos scheduled:** ${demosToday.length}\n- **Pending attendance:** ${pending.length}${tableBlock}`;
  }

  if (q.includes('pending') || q.includes('overdue') || q.includes('attendance')) {
    return `### Attendance Summary\n\nThere are currently **${pending.length}** sessions needing attendance marks (including **${getOverdueSessions(data, today).length}** overdue). Open **Attendance** to mark them directly.`;
  }

  if (q.includes('enroll') || q.includes('student')) {
    const enrolled = (data.students || []).filter((s) => s.status === 'Enrolled');
    return `### Enrolled Students (${enrolled.length})\n\n${enrolled
      .slice(0, 10)
      .map((s) => `- **${s.name}** — ${s.course || 'Course TBD'} (${s.teacher || 'No teacher assigned'})`)
      .join('\n')}`;
  }

  return `### Academy AI is currently offline\n\nLive AI responses are unavailable right now. Please contact your administrator to check the AI service status.`;
}
