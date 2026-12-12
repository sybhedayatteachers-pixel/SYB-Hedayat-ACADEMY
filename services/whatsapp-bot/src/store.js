import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const DATA_DIR = process.env.DATA_DIR || "/app/data";
const MEDIA_DIR = join(DATA_DIR, "media");
const STORE_FILE = join(DATA_DIR, "store.json");

const MAX_MESSAGES_PER_CHAT = 300;
const MAX_CHATS = 300;
const MAX_TOTAL_MESSAGES = 12000;

/**
 * Persistent WhatsApp chat/message store used by the web inbox.
 * Keeps a capped amount of history in memory and saves it to disk (debounced)
 * so chats survive container restarts.
 */
export function createWhatsAppStore(logger = console) {
  mkdirSync(DATA_DIR, { recursive: true });
  mkdirSync(MEDIA_DIR, { recursive: true });

  /** @type {Map<string, {jid: string, name: string, unread: number, lastTs: number, messages: any[]}>} */
  const chats = new Map();
  const contacts = new Map();
  let saveTimer = null;
  let dirty = false;

  function load() {
    try {
      if (!existsSync(STORE_FILE)) return;
      const raw = JSON.parse(readFileSync(STORE_FILE, "utf8"));
      for (const c of raw.chats || []) {
        if (!c?.jid) continue;
        chats.set(c.jid, {
          jid: c.jid,
          name: c.name || "",
          unread: Number(c.unread) || 0,
          lastTs: Number(c.lastTs) || 0,
          messages: Array.isArray(c.messages) ? c.messages : [],
        });
      }
      for (const [jid, name] of raw.contacts || []) contacts.set(jid, name);
      logger.log?.(`[store] Loaded ${chats.size} chat(s) from disk`);
    } catch (err) {
      logger.error?.(`[store] Could not load store: ${err.message}`);
    }
  }

  function serialize() {
    return JSON.stringify({
      version: 1,
      savedAt: new Date().toISOString(),
      contacts: Array.from(contacts.entries()),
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
    // Global cap: drop oldest messages from oldest chats first.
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

  function hasMessage(jid, id) {
    if (!id) return false;
    const chat = chats.get(jid);
    return Boolean(chat && chat.messages.some((m) => m.id === id));
  }

  function addMessage(msg) {
    const jid = msg.jid;
    if (!jid) return false;
    if (msg.id && hasMessage(jid, msg.id)) return false;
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
    const chat = chats.get(jid);
    if (!chat || !id) return;
    const m = chat.messages.find((x) => x.id === id);
    if (m && m.status !== status) {
      m.status = status;
      scheduleSave();
    }
  }

  function markRead(jid) {
    const chat = chats.get(jid);
    if (!chat || !chat.unread) return;
    chat.unread = 0;
    scheduleSave();
  }

  function reset() {
    chats.clear();
    contacts.clear();
    dirty = true;
    saveNow();
  }

  function getChats() {
    return Array.from(chats.values())
      .map((c) => {
        const last = c.messages[c.messages.length - 1];
        return {
          jid: c.jid,
          name: c.name || contacts.get(c.jid) || "",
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
    const chat = chats.get(jid);
    if (!chat) return [];
    const n = Math.min(Math.max(Number(limit) || 300, 1), MAX_MESSAGES_PER_CHAT);
    return chat.messages.slice(-n);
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

  return {
    DATA_DIR,
    MEDIA_DIR,
    setContactName,
    getContactName,
    addMessage,
    setMessageStatus,
    markRead,
    reset,
    getChats,
    getMessages,
    mediaPath,
    saveMedia,
    saveNow,
  };
}
