import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const DATA_DIR = process.env.DATA_DIR || "/app/data";
const MEDIA_DIR = join(DATA_DIR, "media");
const STORE_FILE = join(DATA_DIR, "store.json");

const MAX_MESSAGES_PER_CHAT = 300;
const MAX_CHATS = 300;
const MAX_TOTAL_MESSAGES = 12000;

const PLACEHOLDER_RE = /^\[[a-z]+\]$/i;

function isUsableMessage(m) {
  if (!m) return false;
  const text = String(m.text || "").trim();
  if (text && !PLACEHOLDER_RE.test(text)) return true;
  // Media without caption is still usable.
  if (m.media) return true;
  if (["image", "video", "audio", "document", "sticker"].includes(m.type) && text) return true;
  return false;
}

function digitsOf(jid) {
  return String(jid || "").replace(/[^0-9]/g, "");
}

function isLidJid(jid) {
  return String(jid || "").endsWith("@lid");
}

function isPnJid(jid) {
  return String(jid || "").endsWith("@s.whatsapp.net");
}

/**
 * Persistent WhatsApp chat/message store used by the web inbox.
 * Keeps a capped amount of history in memory and saves it to disk (debounced)
 * so chats survive container restarts. Also resolves LID chats to phone
 * numbers/names, keeps recent messages for the bot page, and holds pending
 * WhatsApp demo bookings until the admin adds them in the website.
 */
export function createWhatsAppStore(logger = console) {
  mkdirSync(DATA_DIR, { recursive: true });
  mkdirSync(MEDIA_DIR, { recursive: true });

  /** @type {Map<string, {jid: string, name: string, unread: number, lastTs: number, messages: any[]}>} */
  const chats = new Map();
  const contacts = new Map();
  /** @type {Map<string, string>} lid jid -> pn jid */
  const lidNumbers = new Map();
  /** @type {Map<string, number>} chat jid -> paused until (ms). A human is handling it. */
  const pausedChats = new Map();
  let pendingBookings = [];
  let saveTimer = null;
  let dirty = false;

  function load() {
    try {
      if (!existsSync(STORE_FILE)) return;
      const raw = JSON.parse(readFileSync(STORE_FILE, "utf8"));
      for (const [jid, name] of raw.contacts || []) contacts.set(jid, name);
      for (const [lid, pn] of raw.lidNumbers || []) lidNumbers.set(lid, pn);
      pendingBookings = Array.isArray(raw.pendingBookings) ? raw.pendingBookings : [];
      for (const [jid, until] of raw.pausedChats || []) {
        const ts = Number(until);
        if (jid && ts > Date.now()) pausedChats.set(jid, ts);
      }
      let purged = 0;
      for (const c of raw.chats || []) {
        if (!c?.jid) continue;
        const messages = (Array.isArray(c.messages) ? c.messages : []).filter((m) => {
          if (isUsableMessage(m)) return true;
          purged += 1;
          return false;
        });
        if (!messages.length) continue;
        const last = messages[messages.length - 1];
        chats.set(c.jid, {
          jid: c.jid,
          name: c.name || "",
          unread: Number(c.unread) || 0,
          lastTs: Number(c.lastTs) || (last ? Number(last.ts) || 0 : 0),
          messages,
        });
      }
      for (const [lid, pn] of Array.from(lidNumbers.entries())) mergeLidChat(lid, pn);
      if (purged > 0 || chats.size !== (raw.chats || []).length) dirty = true;
      logger.log?.(`[store] Loaded ${chats.size} chat(s) from disk${purged ? ` (removed ${purged} empty/system entries)` : ""}`);
    } catch (err) {
      logger.error?.(`[store] Could not load store: ${err.message}`);
    }
  }

  function serialize() {
    return JSON.stringify({
      version: 2,
      savedAt: new Date().toISOString(),
      contacts: Array.from(contacts.entries()),
      lidNumbers: Array.from(lidNumbers.entries()),
      pausedChats: Array.from(pausedChats.entries()),
      pendingBookings,
      chats: Array.from(chats.values()).map((c) => ({
        jid: c.jid,
        name: c.name,
        unread: c.unread,
        lastTs: c.lastTs,
        messages: c.messages,
      })),
    });
  }

  function saveNow() {
    if (!dirty) return;
    dirty = false;
    try {
      const tmp = `${STORE_FILE}.tmp`;
      writeFileSync(tmp, serialize());
      renameSync(tmp, STORE_FILE);
    } catch (err) {
      logger.error?.(`[store] Could not save store: ${err.message}`);
    }
  }

  function scheduleSave() {
    dirty = true;
    if (saveTimer) return;
    saveTimer = setTimeout(() => {
      saveTimer = null;
      saveNow();
    }, 1500);
    saveTimer.unref?.();
  }

  function getChat(jid) {
    let chat = chats.get(jid);
    if (!chat) {
      chat = { jid, name: contacts.get(jid) || "", unread: 0, lastTs: 0, messages: [] };
      chats.set(jid, chat);
      trimChats();
    }
    return chat;
  }

  function trimChats() {
    if (chats.size <= MAX_CHATS) return;
    const sorted = Array.from(chats.values()).sort((a, b) => a.lastTs - b.lastTs);
    for (const c of sorted.slice(0, chats.size - MAX_CHATS)) chats.delete(c.jid);
  }

  function totalMessages() {
    let n = 0;
    for (const c of chats.values()) n += c.messages.length;
    return n;
  }

  function trimMessages() {
    for (const c of chats.values()) {
      if (c.messages.length > MAX_MESSAGES_PER_CHAT) {
        c.messages.splice(0, c.messages.length - MAX_MESSAGES_PER_CHAT);
      }
    }
    let total = totalMessages();
    if (total <= MAX_TOTAL_MESSAGES) return;
    const sorted = Array.from(chats.values()).sort((a, b) => a.lastTs - b.lastTs);
    for (const c of sorted) {
      if (total <= MAX_TOTAL_MESSAGES) break;
      const excess = Math.min(c.messages.length, total - MAX_TOTAL_MESSAGES);
      c.messages.splice(0, excess);
      total -= excess;
    }
  }

  function setContactName(jid, name) {
    const clean = String(name || "").trim();
    if (!jid || !clean) return false;
    if (contacts.get(jid) === clean) return false;
    contacts.set(jid, clean);
    const chat = chats.get(jid);
    if (chat) chat.name = clean;
    scheduleSave();
    return true;
  }

  function getContactName(jid) {
    return contacts.get(jid) || chats.get(jid)?.name || "";
  }

  function setLidNumber(lidJid, pnJid) {
    const lid = String(lidJid || "").trim();
    const pn = String(pnJid || "").trim();
    if (!lid || !pn || !isLidJid(lid) || !isPnJid(pn)) return false;
    if (lidNumbers.get(lid) === pn) return false;
    lidNumbers.set(lid, pn);
    mergeLidChat(lid, pn);
    scheduleSave();
    return true;
  }

  function mergeLidChat(lidJid, pnJid) {
    const lidChat = chats.get(lidJid);
    if (!lidChat) return;
    let pnChat = chats.get(pnJid);
    if (!pnChat) {
      pnChat = { jid: pnJid, name: lidChat.name || contacts.get(pnJid) || "", unread: 0, lastTs: 0, messages: [] };
      chats.set(pnJid, pnChat);
    }
    const seen = new Set(pnChat.messages.map((m) => m.id).filter(Boolean));
    for (const m of lidChat.messages) {
      if (m.id && seen.has(m.id)) continue;
      pnChat.messages.push(m);
      if (m.id) seen.add(m.id);
    }
    pnChat.messages.sort((a, b) => Number(a.ts) - Number(b.ts));
    pnChat.unread = Number(pnChat.unread) + Number(lidChat.unread);
    pnChat.lastTs = Math.max(Number(pnChat.lastTs) || 0, Number(lidChat.lastTs) || 0);
    if (!pnChat.name) pnChat.name = lidChat.name || contacts.get(pnJid) || "";
    if (lidChat.name && !contacts.has(lidJid)) contacts.set(lidJid, lidChat.name);
    chats.delete(lidJid);
    trimMessages();
  }

  function resolveNumberJid(jid) {
    if (!jid) return "";
    if (isPnJid(jid)) return jid;
    return lidNumbers.get(jid) || "";
  }

  function resolveDigits(jid) {
    const pn = resolveNumberJid(jid);
    if (pn) return digitsOf(pn);
    if (isPnJid(jid)) return digitsOf(jid);
    return "";
  }

  function resolveName(jid) {
    if (!jid) return "";
    const pn = resolveNumberJid(jid);
    return (
      contacts.get(jid) ||
      (pn ? contacts.get(pn) : "") ||
      chats.get(jid)?.name ||
      (pn ? chats.get(pn)?.name : "") ||
      ""
    );
  }

  function listLidJids() {
    return Array.from(chats.keys()).filter((j) => isLidJid(j) && !lidNumbers.has(j));
  }

  function hasMessage(jid, id) {
    if (!id) return false;
    const chat = chats.get(jid);
    if (chat && chat.messages.some((m) => m.id === id)) return true;
    const pn = resolveNumberJid(jid);
    if (pn && pn !== jid) {
      const alt = chats.get(pn);
      return Boolean(alt && alt.messages.some((m) => m.id === id));
    }
    return false;
  }

  function addMessage(msg) {
    const jid = msg.jid;
    if (!jid) return false;
    if (msg.id && hasMessage(jid, msg.id)) return false;
    if (!isUsableMessage(msg)) return false;
    const chat = getChat(jid);
    const ts = Number(msg.ts) || Date.now();
    chat.messages.push({
      id: msg.id || `local-${ts}-${Math.random().toString(36).slice(2, 7)}`,
      fromMe: Boolean(msg.fromMe),
      ts,
      type: msg.type || "text",
      text: String(msg.text || "").slice(0, 4000),
      sender: String(msg.sender || "").slice(0, 120),
      media: msg.media || "",
      mediaMime: msg.mediaMime || "",
      fileName: msg.fileName || "",
      status: msg.status || "",
    });
    chat.lastTs = Math.max(chat.lastTs || 0, ts);
    if (!msg.fromMe && !msg.read) chat.unread += 1;
    if (msg.pushName) setContactName(jid, msg.pushName);
    trimMessages();
    scheduleSave();
    return true;
  }

  function setMessageStatus(jid, id, status) {
    const candidates = [jid, resolveNumberJid(jid)].filter(Boolean);
    for (const target of candidates) {
      const chat = chats.get(target);
      if (!chat || !id) continue;
      const m = chat.messages.find((x) => x.id === id);
      if (m && m.status !== status) {
        m.status = status;
        scheduleSave();
        return;
      }
    }
  }

  function markRead(jid) {
    const candidates = [jid, resolveNumberJid(jid)].filter(Boolean);
    let changed = false;
    for (const target of candidates) {
      const chat = chats.get(target);
      if (chat && chat.unread) {
        chat.unread = 0;
        changed = true;
      }
    }
    if (changed) scheduleSave();
  }

  // ---- Human takeover: while a chat is paused the bot stays quiet there ----
  const PAUSE_DEFAULT_MINUTES = 30;

  function pauseKeys(jid) {
    const raw = String(jid || "").trim();
    const pn = resolveNumberJid(raw);
    return Array.from(new Set([raw, pn].filter(Boolean)));
  }

  function pauseChat(jid, minutes = PAUSE_DEFAULT_MINUTES) {
    const keys = pauseKeys(jid);
    if (!keys.length) return null;
    const mins = Math.min(Math.max(Number(minutes) || PAUSE_DEFAULT_MINUTES, 1), 24 * 60);
    const until = Date.now() + mins * 60000;
    for (const key of keys) pausedChats.set(key, until);
    scheduleSave();
    return { jid: keys[keys.length - 1], until, minutes: mins };
  }

  function resumeChat(jid) {
    let changed = false;
    for (const key of pauseKeys(jid)) {
      if (pausedChats.delete(key)) changed = true;
    }
    if (changed) scheduleSave();
    return changed;
  }

  function isChatPaused(jid) {
    let paused = false;
    let changed = false;
    for (const key of pauseKeys(jid)) {
      const until = pausedChats.get(key);
      if (!until) continue;
      if (until > Date.now()) paused = true;
      else {
        pausedChats.delete(key);
        changed = true;
      }
    }
    if (changed) scheduleSave();
    return paused;
  }

  function listPausedChats() {
    const now = Date.now();
    let changed = false;
    const list = [];
    for (const [jid, until] of pausedChats.entries()) {
      if (until <= now) {
        pausedChats.delete(jid);
        changed = true;
        continue;
      }
      list.push({ jid, name: resolveName(jid), number: resolveDigits(jid), until });
    }
    if (changed) scheduleSave();
    return list.sort((a, b) => a.until - b.until);
  }

  function reset() {
    chats.clear();
    contacts.clear();
    lidNumbers.clear();
    pausedChats.clear();
    dirty = true;
    saveNow();
  }

  // Drops every saved chat/message (used on logout so a closed session never
  // keeps showing old messages in the inbox). Contacts and pending demo
  // bookings are kept - they are not chat content.
  function clearChats() {
    if (!chats.size) return false;
    chats.clear();
    dirty = true;
    saveNow();
    return true;
  }

  function getChats() {
    return Array.from(chats.values())
      .map((c) => {
        const last = c.messages[c.messages.length - 1];
        return {
          jid: c.jid,
          name: resolveName(c.jid),
          number: resolveDigits(c.jid),
          unread: c.unread,
          lastTs: c.lastTs,
          lastText: last ? last.text || `[${last.type}]` : "",
          lastDirection: last?.fromMe ? "out" : "in",
          lastType: last?.type || "",
          count: c.messages.length,
        };
      })
      .filter((c) => c.count > 0)
      .sort((a, b) => b.lastTs - a.lastTs);
  }

  function getMessages(jid, limit = 300) {
    const chat = chats.get(jid) || chats.get(resolveNumberJid(jid));
    if (!chat) return [];
    const n = Math.min(Math.max(Number(limit) || 300, 1), MAX_MESSAGES_PER_CHAT);
    return chat.messages.slice(-n);
  }

  function getRecentMessages(limit = 30) {
    const n = Math.min(Math.max(Number(limit) || 30, 1), 100);
    const all = [];
    for (const c of chats.values()) {
      const name = resolveName(c.jid);
      const number = resolveDigits(c.jid);
      for (const m of c.messages) {
        all.push({
          ...m,
          jid: c.jid,
          chatName: name,
          chatNumber: number,
          direction: m.fromMe ? "out" : "in",
        });
      }
    }
    all.sort((a, b) => Number(b.ts) - Number(a.ts));
    return all.slice(0, n);
  }

  function getCounts() {
    return {
      chats: chats.size,
      messages: totalMessages(),
      contacts: contacts.size,
      pendingBookings: pendingBookings.length,
    };
  }

  function addPendingBooking(record) {
    const booking = {
      id: `WB-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      status: "pending",
      createdAt: new Date().toISOString(),
      ...record,
    };
    pendingBookings.unshift(booking);
    pendingBookings = pendingBookings.slice(0, 50);
    scheduleSave();
    return booking;
  }

  function listPendingBookings() {
    return pendingBookings.filter((b) => b.status === "pending");
  }

  function markBookingSynced(id) {
    const before = pendingBookings.length;
    pendingBookings = pendingBookings.filter((b) => b.id !== id);
    if (pendingBookings.length !== before) scheduleSave();
    return pendingBookings.length !== before;
  }

  function mediaPath(fileName) {
    const safe = String(fileName || "").replace(/[^a-zA-Z0-9._-]/g, "");
    return join(MEDIA_DIR, safe);
  }

  function saveMedia(fileName, buffer) {
    const path = mediaPath(fileName);
    writeFileSync(path, buffer);
    return fileName;
  }

  load();
  if (dirty) saveNow();

  return {
    DATA_DIR,
    MEDIA_DIR,
    setContactName,
    getContactName,
    setLidNumber,
    resolveNumberJid,
    resolveDigits,
    resolveName,
    listLidJids,
    addMessage,
    setMessageStatus,
    markRead,
    pauseChat,
    resumeChat,
    isChatPaused,
    listPausedChats,
    reset,
    clearChats,
    getChats,
    getMessages,
    getRecentMessages,
    getCounts,
    addPendingBooking,
    listPendingBookings,
    markBookingSynced,
    mediaPath,
    saveMedia,
    saveNow,
  };
}
