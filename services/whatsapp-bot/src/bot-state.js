/**
 * Simple in-memory bot state for the dashboard/UI.
 */
export function createBotState() {
  let status = "starting"; // starting | qr | connecting | connected | disconnected | logged_out | error
  let qr = null;
  let lastError = null;
  let connectedAt = null;
  let autoReplyEnabled = true;
  let queueStats = { queued: 0, active: 0, done: 0, failed: 0 };
  const logs = [];
  const recentMessages = [];
  const listeners = new Set();
  const MAX_LOGS = 200;
  const MAX_MESSAGES = 2000;

  function snapshot() {
    return {
      status,
      qr,
      lastError,
      connectedAt,
      logs: logs.slice(-50),
      recentMessages: recentMessages.slice(-40),
      autoReplyEnabled,
      queue: queueStats,
      updatedAt: new Date().toISOString()
    };
  }

  function emit() {
    const data = snapshot();
    for (const fn of listeners) {
      try { fn(data); } catch { /* ignore listener errors */ }
    }
  }

  function addLog(level, message) {
    const entry = { ts: new Date().toISOString(), level, message: String(message) };
    logs.push(entry);
    if (logs.length > MAX_LOGS) logs.splice(0, logs.length - MAX_LOGS);
    // Also mirror to console for local runs.
    const line = `[${entry.ts}] [${level.toUpperCase()}] ${entry.message}`;
    if (level === "error") console.error(line);
    else console.log(line);
    emit();
  }

  function setStatus(next, extra = {}) {
    status = next;
    if (Object.prototype.hasOwnProperty.call(extra, "qr")) qr = extra.qr;
    if (Object.prototype.hasOwnProperty.call(extra, "lastError")) lastError = extra.lastError;
    if (next === "connected") connectedAt = new Date().toISOString();
    if (next !== "connected" && next !== "connecting") connectedAt = connectedAt;
    emit();
  }

  function setQr(nextQr) {
    qr = nextQr;
    status = "qr";
    emit();
  }

  function addMessage(direction, jid, text, name = "") {
    recentMessages.push({
      ts: new Date().toISOString(),
      direction,
      jid,
      name: String(name || ""),
      text: String(text).slice(0, 1000)
    });
    if (recentMessages.length > MAX_MESSAGES) {
      recentMessages.splice(0, recentMessages.length - MAX_MESSAGES);
    }
    emit();
  }

  function getChats() {
    const map = new Map();
    for (const m of recentMessages) {
      const jid = m.jid || "unknown";
      const prev = map.get(jid) || { jid, name: "", lastText: "", lastTs: "", lastDirection: "in", unread: 0, messages: [] };
      prev.lastText = m.text;
      prev.lastTs = m.ts;
      prev.lastDirection = m.direction;
      if (m.name) prev.name = m.name;
      if (m.direction === "in") prev.unread += 1;
      prev.messages.push(m);
      map.set(jid, prev);
    }
    return Array.from(map.values())
      .map((c) => ({ ...c, messages: c.messages.slice(-200) }))
      .sort((a, b) => String(b.lastTs).localeCompare(String(a.lastTs)));
  }

  function getMessages(jid, limit = 300) {
    const cleanJid = String(jid || "").trim();
    if (!cleanJid) return [];
    return recentMessages
      .filter((m) => m.jid === cleanJid)
      .slice(-Math.min(Math.max(Number(limit) || 300, 1), 500));
  }

  function clearMessages() {
    if (!recentMessages.length) return false;
    recentMessages.splice(0, recentMessages.length);
    emit();
    return true;
  }

  function setAutoReply(enabled) {
    autoReplyEnabled = Boolean(enabled);
    emit();
    return autoReplyEnabled;
  }

  function getAutoReply() {
    return autoReplyEnabled;
  }

  function setQueueStats(next) {
    queueStats = {
      queued: Number(next?.queued) || 0,
      active: Number(next?.active) || 0,
      done: Number(next?.done) || 0,
      failed: Number(next?.failed) || 0,
    };
    emit();
  }

  function subscribe(fn) {
    listeners.add(fn);
    try { fn(snapshot()); } catch { /* ignore */ }
    return () => listeners.delete(fn);
  }

  return {
    snapshot,
    addLog,
    setStatus,
    setQr,
    addMessage,
    getChats,
    getMessages,
    clearMessages,
    setAutoReply,
    getAutoReply,
    setQueueStats,
    subscribe,
    getStatus: () => status,
    getQr: () => qr
  };
}
