import makeWASocket, {
  DisconnectReason,
  downloadMediaMessage,
  fetchLatestBaileysVersion,
  getContentType,
  useMultiFileAuthState
} from "@whiskeysockets/baileys";
import { rm, readdir } from "node:fs/promises";
import { join } from "node:path";
import { Boom } from "@hapi/boom";
import pino from "pino";
import qrcode from "qrcode-terminal";
import { generateAiReply } from "./ai-client.js";
import { createMemoryStore } from "./memory.js";
import { extractMessageText, shouldReplyToMessage } from "./message-filter.js";

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const EXT_BY_MIME = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "audio/ogg": "ogg",
  "audio/mp4": "m4a",
  "audio/mpeg": "mp3",
  "video/mp4": "mp4",
  "application/pdf": "pdf"
};

function extFor(mime, fallback = "bin") {
  const clean = String(mime || "").split(";")[0].trim().toLowerCase();
  return EXT_BY_MIME[clean] || fallback;
}

function describeMessage(msg) {
  const m = msg?.message || {};
  const rawType = getContentType(m) || "unknown";
  const content = m[rawType] || {};
  const map = {
    conversation: "text",
    extendedTextMessage: "text",
    imageMessage: "image",
    videoMessage: "video",
    ptvMessage: "video",
    audioMessage: "audio",
    documentMessage: "document",
    stickerMessage: "sticker",
    locationMessage: "location",
    contactMessage: "contact",
    contactsArrayMessage: "contact",
    reactionMessage: "reaction"
  };
  const type = map[rawType] || "other";
  let text = "";
  if (rawType === "conversation") text = m.conversation || "";
  else if (rawType === "extendedTextMessage") text = content.text || "";
  else if (content.caption) text = content.caption;
  else if (type === "audio") text = content.ptt ? "Voice message" : "Audio";
  else if (type === "image") text = "Photo";
  else if (type === "video") text = "Video";
  else if (type === "document") text = content.fileName || "Document";
  else if (type === "sticker") text = "Sticker";
  else if (type === "location") text = content.name || "Location";
  else if (type === "reaction") text = content.text || "";
  else text = `[${rawType.replace("Message", "")}]`;
  return {
    rawType,
    type,
    text,
    isMedia: ["image", "video", "audio", "document", "sticker"].includes(type),
    mime: content.mimetype || "",
    fileName: content.fileName || ""
  };
}

/**
 * Starts the WhatsApp Business socket client, records every chat/message for
 * the web inbox, and answers incoming text messages with the AI assistant.
 * @param {object} config
 * @param {object} [botState] - optional dashboard status/log state
 * @param {object} [store] - persistent chat store (from createWhatsAppStore)
 * @returns {Promise<object>} control handle
 */
export async function startWhatsAppBot(config, botState, store) {
  const memory = createMemoryStore(config.maxHistoryMessages);
  const perChatQueues = new Map();
  const logger = pino({ level: "silent" });
  let currentSock = null;
  let shouldReconnect = true;

  const log = (level, msg) => {
    if (botState) botState.addLog(level, msg);
    else if (level === "error") console.error(msg);
    else console.log(msg);
  };

  const jidToNumber = (jid) => {
    const s = String(jid || "");
    if (s.endsWith("@g.us")) return s.replace(/@g\.us$/, "");
    return s.replace(/@s\.whatsapp\.net$/, "").replace(/@lid$/, "").replace(/@c\.us$/, "");
  };

  const numberToJid = (input) => {
    const raw = String(input || "").trim();
    if (!raw) return "";
    if (raw.includes("@")) return raw;
    const digits = raw.replace(/[^0-9]/g, "");
    if (!digits) return "";
    return `${digits}@s.whatsapp.net`;
  };

  async function storeMedia(sock, msg, id, mime) {
    if (!store) return "";
    try {
      const buffer = await downloadMediaMessage(
        msg,
        "buffer",
        {},
        { logger, reuploadRequest: sock.updateMediaMessage }
      );
      if (!buffer) return "";
      const fileName = `${String(id || Date.now()).replace(/[^a-zA-Z0-9_-]/g, "")}.${extFor(mime)}`;
      store.saveMedia(fileName, buffer);
      return fileName;
    } catch (err) {
      log("error", `[MEDIA] Could not download media: ${err.message}`);
      return "";
    }
  }

  async function recordMessage(sock, msg, { download = false, read = false } = {}) {
    if (!store) return;
    const jid = msg?.key?.remoteJid;
    if (!jid || jid === "status@broadcast" || jid.endsWith("@newsletter")) return;
    const info = describeMessage(msg);
    if (info.type === "reaction") return;
    const id = msg.key?.id || "";
    const fromMe = Boolean(msg.key?.fromMe);
    const rawTs = msg.messageTimestamp?.toNumber ? msg.messageTimestamp.toNumber() : Number(msg.messageTimestamp);
    const ts = (Number(rawTs) || Math.floor(Date.now() / 1000)) * 1000;
    let media = "";
    if (info.isMedia && download) {
      media = await storeMedia(sock, msg, id, info.mime);
    }
    store.addMessage({
      jid,
      id,
      fromMe,
      ts,
      type: info.type,
      text: info.text,
      sender: fromMe ? "You" : msg.pushName || "",
      pushName: !fromMe && msg.pushName ? msg.pushName : "",
      media,
      mediaMime: info.mime,
      fileName: info.fileName,
      read
    });
  }

  async function handleIncomingMessage(sock, msg) {
    if (!shouldReplyToMessage(msg, { allowGroups: config.allowGroups })) {
      return;
    }

    const jid = msg.key.remoteJid;
    const text = extractMessageText(msg);
    if (!text) return;

    const previousTask = perChatQueues.get(jid) || Promise.resolve();
    const currentTask = previousTask
      .then(async () => {
        log("info", `[IN] ${jid}: ${text}`);
        await sock.sendPresenceUpdate("composing", jid);

        if (config.replyDelayMs > 0) {
          await delay(config.replyDelayMs);
        }

        const history = memory.getHistory(jid);
        const reply = await generateAiReply({
          config,
          history,
          userMessage: text
        });

        memory.appendExchange(jid, text, reply);
        const sent = await sock.sendMessage(jid, { text: reply }, { quoted: msg });
        await sock.sendPresenceUpdate("paused", jid);
        log("info", `[OUT] ${jid}: ${reply}`);
        if (store && sent) {
          store.addMessage({
            jid,
            id: sent.key?.id,
            fromMe: true,
            ts: Date.now(),
            type: "text",
            text: reply,
            sender: "Bot",
            read: true
          });
        }
      })
      .catch(async (err) => {
        log("error", `[ERROR] Failed replying to ${jid}: ${err.message}`);
        try {
          await sock.sendPresenceUpdate("paused", jid);
        } catch {
          // Ignore presence reset failures when socket is closing.
        }
      })
      .finally(() => {
        if (perChatQueues.get(jid) === currentTask) {
          perChatQueues.delete(jid);
        }
      });

    perChatQueues.set(jid, currentTask);
    await currentTask;
  }

  async function connect() {
    const { state, saveCreds } = await useMultiFileAuthState("auth_info_baileys");
    const { version } = await fetchLatestBaileysVersion();

    const sock = makeWASocket({
      version,
      auth: state,
      logger,
      printQRInTerminal: false,
      syncFullHistory: true,
      markOnlineOnConnect: false
    });
    currentSock = sock;
    botState?.setStatus("connecting", { qr: null, lastError: null });

    sock.ev.on("creds.update", saveCreds);

    sock.ev.on("connection.update", (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        log("info", "QR code received. Scan with WhatsApp Business -> Linked Devices.");
        console.log("\nScan this QR code with WhatsApp Business -> Linked Devices -> Link a Device:\n");
        qrcode.generate(qr, { small: true });
        if (botState) botState.setQr(qr);
      }

      if (connection === "open") {
        log("info", "WhatsApp Business AI bot is connected and listening for messages.");
        botState?.setStatus("connected", { qr: null, lastError: null });
      }

      if (connection === "close") {
        const statusCode = new Boom(lastDisconnect?.error)?.output?.statusCode;
        const isLoggedOut = statusCode === DisconnectReason.loggedOut;

        if (isLoggedOut) {
          log("error", "Session logged out. Delete 'auth_info_baileys' and restart to scan a new QR code.");
          botState?.setStatus("logged_out", { qr: null, lastError: "Session logged out" });
          shouldReconnect = false;
          return;
        }

        const reason = lastDisconnect?.error?.message || "unknown";
        log("info", `Connection closed (${reason}). Reconnecting in 3 seconds...`);
        botState?.setStatus("disconnected", { lastError: reason });
        if (!shouldReconnect) return;
        setTimeout(() => {
          connect().catch((err) => {
            log("error", `Reconnect failed: ${err.message}`);
            botState?.setStatus("error", { lastError: err.message });
          });
        }, 3000);
      }
    });

    // Contacts and chat names (live + history sync).
    const applyContacts = (list) => {
      for (const c of list || []) {
        const name = c.name || c.verifiedName || c.notify || "";
        if (c.id && name) store?.setContactName(c.id, name);
      }
    };
    sock.ev.on("contacts.upsert", applyContacts);
    sock.ev.on("contacts.update", applyContacts);
    sock.ev.on("groups.upsert", (groups) => {
      for (const g of groups || []) if (g.id && g.subject) store?.setContactName(g.id, g.subject);
    });
    sock.ev.on("groups.update", (groups) => {
      for (const g of groups || []) if (g.id && g.subject) store?.setContactName(g.id, g.subject);
    });

    sock.ev.on("messaging-history.set", async ({ chats, contacts, messages }) => {
      applyContacts(contacts);
      for (const c of chats || []) {
        const name = c.name || c.subject || "";
        if (c.id && name) store?.setContactName(c.id, name);
      }
      let count = 0;
      for (const msg of messages || []) {
        if (msg.key?.remoteJid === "status@broadcast") continue;
        await recordMessage(sock, msg, { download: false, read: true });
        count += 1;
      }
      log("info", `[HISTORY] Synced ${count} old message(s) from phone`);
      store?.saveNow();
    });

    sock.ev.on("messages.upsert", async ({ messages, type }) => {
      if (!Array.isArray(messages)) return;

      for (const msg of messages) {
        if (!msg?.message || msg.key?.remoteJid === "status@broadcast") continue;
        // Live messages are downloaded (media) and unread; history is marked read.
        await recordMessage(sock, msg, { download: type === "notify", read: type !== "notify" });

        if (type !== "notify") continue;
        handleIncomingMessage(sock, msg);
      }
    });

    sock.ev.on("messages.update", (updates) => {
      for (const u of updates || []) {
        const jid = u.key?.remoteJid;
        const id = u.key?.id;
        const code = u.update?.status;
        if (!jid || !id || code == null) continue;
        const label = code >= 4 ? "read" : code >= 3 ? "delivered" : code >= 2 ? "sent" : "";
        if (label) store?.setMessageStatus(jid, id, label);
      }
    });
  }

  await connect();

  return {
    async logout() {
      shouldReconnect = false;
      try {
        if (currentSock) {
          await currentSock.logout();
        }
      } finally {
        botState?.setStatus("logged_out", { qr: null, lastError: "Logged out by user" });
      }
    },
    async sendMessage(jid, text) {
      if (!currentSock) throw new Error("WhatsApp is not connected yet.");
      if (botState?.getStatus?.() !== "connected") {
        throw new Error("WhatsApp is not connected. Scan the QR code first.");
      }
      const cleanText = String(text || "").trim();
      if (!cleanText) throw new Error("Message cannot be empty.");
      const sent = await currentSock.sendMessage(jid, { text: cleanText });
      if (store) {
        store.addMessage({
          jid,
          id: sent?.key?.id,
          fromMe: true,
          ts: Date.now(),
          type: "text",
          text: cleanText,
          sender: "You",
          read: true
        });
      }
      botState?.addLog("info", `[MANUAL OUT] ${jid}: ${cleanText}`);
      return { jid, sent: true };
    },
    async sendMedia(jid, { buffer, mimetype, fileName, caption }) {
      if (!currentSock) throw new Error("WhatsApp is not connected yet.");
      if (botState?.getStatus?.() !== "connected") {
        throw new Error("WhatsApp is not connected. Scan the QR code first.");
      }
      const mime = String(mimetype || "application/octet-stream");
      const payload = {};
      let type = "document";
      if (mime.startsWith("image/")) {
        type = "image";
        payload.image = buffer;
      } else if (mime.startsWith("video/")) {
        type = "video";
        payload.video = buffer;
      } else if (mime.startsWith("audio/")) {
        type = "audio";
        payload.audio = buffer;
        payload.mimetype = mime;
      } else {
        payload.document = buffer;
        payload.fileName = fileName || "file";
        payload.mimetype = mime;
      }
      if (caption) payload.caption = caption;
      const sent = await currentSock.sendMessage(jid, payload);
      if (store) {
        const savedName = `${String(sent?.key?.id || Date.now()).replace(/[^a-zA-Z0-9_-]/g, "")}.${extFor(mime)}`;
        try {
          store.saveMedia(savedName, buffer);
        } catch {
          // Ignore media save failures; message is still sent.
        }
        store.addMessage({
          jid,
          id: sent?.key?.id,
          fromMe: true,
          ts: Date.now(),
          type,
          text: caption || fileName || "",
          sender: "You",
          media: savedName,
          mediaMime: mime,
          fileName: fileName || "",
          read: true
        });
      }
      botState?.addLog("info", `[MANUAL OUT] ${jid}: sent ${type}`);
      return { jid, sent: true };
    },
    markRead(jid) {
      store?.markRead(jid);
      return { ok: true };
    },
    async relink() {
      // Logs out and wipes the saved session, then reconnects so a fresh QR
      // appears. Scanning again triggers WhatsApp's full history sync.
      shouldReconnect = false;
      try {
        if (currentSock) await currentSock.logout();
      } catch {
        // Session may already be invalid.
      }
      try {
        currentSock?.end?.(undefined);
      } catch {
        // Ignore close errors.
      }
      await delay(1000);

      // auth_info_baileys is a Docker volume mount point, so only its
      // contents can be removed - never the directory itself.
      const authDir = "auth_info_baileys";
      for (let attempt = 0; attempt < 6; attempt += 1) {
        try {
          const entries = await readdir(authDir, { withFileTypes: true });
          if (!entries.length) break;
          for (const entry of entries) {
            await rm(join(authDir, entry.name), { recursive: true, force: true });
          }
        } catch (err) {
          log("error", `[RELINK] Could not clear session (attempt ${attempt + 1}): ${err.message}`);
        }
        await delay(800);
        const left = await readdir(authDir).catch(() => []);
        if (!left.length) break;
      }

      store?.reset?.();
      botState?.setStatus("connecting", { qr: null, lastError: null });
      shouldReconnect = true;
      connect().catch((err) => {
        log("error", `[RELINK] Reconnect failed: ${err.message}`);
        botState?.setStatus("error", { lastError: err.message });
      });
      return { ok: true, message: "Session cleared. Scan the new QR code to import chats." };
    },
    jidToNumber,
    numberToJid
  };
}
