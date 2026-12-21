import makeWASocket, {
  DisconnectReason,
  downloadMediaMessage,
  fetchLatestBaileysVersion,
  getContentType,
  useMultiFileAuthState
} from "@whiskeysockets/baileys";
import { rm, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { Boom } from "@hapi/boom";
import pino from "pino";
import qrcode from "qrcode-terminal";
import { generateAiReply } from "./ai-client.js";
import { extractMessageText, shouldReplyToMessage, unwrapMessageContent } from "./message-filter.js";
import { buildAssistantInstructions } from "./academy-knowledge.js";
import { createMessageQueue } from "./message-queue.js";
import { cleanReplyText, extractBookingBlock, looksLikeDemoConfirmation, splitReplyMessages } from "./reply-format.js";
import { statusLabel } from "./message-status.js";
import { businessHoursNote } from "./business-hours.js";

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
  const m = unwrapMessageContent(msg?.message || {}) || {};
  const rawType = getContentType(m) || "unknown";
  // System/protocol payloads are not conversation messages - never store them.
  if (
    rawType === "protocolMessage" ||
    rawType === "senderKeyDistributionMessage" ||
    rawType === "messageContextInfo"
  ) {
    return null;
  }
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
    reactionMessage: "reaction",
    buttonsResponseMessage: "text",
    listResponseMessage: "text",
    interactiveResponseMessage: "text",
    templateButtonReplyMessage: "text"
  };
  const type = map[rawType] || "other";
  let text = "";
  if (rawType === "conversation") text = m.conversation || "";
  else if (rawType === "extendedTextMessage") text = content.text || "";
  else if (rawType === "buttonsResponseMessage") text = content.selectedDisplayText || "";
  else if (rawType === "listResponseMessage") {
    text = content.singleSelectReply?.selectedRowId || content.title || content.description || "";
  } else if (rawType === "interactiveResponseMessage") {
    text = content.body?.text || content.nativeFlowResponseMessage?.name || "";
  } else if (rawType === "templateButtonReplyMessage") text = content.selectedDisplayText || "";
  else if (content.caption) text = content.caption;
  else if (type === "audio") text = content.ptt ? "Voice message" : "Audio";
  else if (type === "image") text = "Photo";
  else if (type === "video") text = "Video";
  else if (type === "document") text = content.fileName || "Document";
  else if (type === "sticker") text = "Sticker";
  else if (type === "location") text = content.name || "Location";
  else if (type === "reaction") text = content.text || "";
  else if (type === "text") text = "";
  else text = "";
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
export async function startWhatsAppBot(config, botState, store, academySync = null, runtimeSettings = null) {
  const processedMessageIds = new Set();
  // Profile picture URLs change rarely; cache them (including "no picture")
  // so the inbox can poll avatars without hitting WhatsApp for every chat.
  const avatarCache = new Map(); // jid -> { url, at }
  const AVATAR_TTL_MS = 10 * 60 * 1000;
  botState?.setAutoReply?.(config.autoReply !== false);
  const logger = pino({ level: "silent" });
  let currentSock = null;
  let shouldReconnect = true;
  let reconnectTimer = null;

  const log = (level, msg) => {
    if (botState) botState.addLog(level, msg);
    else if (level === "error") console.error(msg);
    else console.log(msg);
  };

  // One shared queue for every chat: a burst of messages is answered one by
  // one, in order per chat, and nothing is ever dropped. Other chats keep
  // moving while a busy chat waits its turn.
  const messageQueue = createMessageQueue({
    concurrency: Math.max(1, Number(config.queueConcurrency) || 2),
    onError: (err) => log("error", `[QUEUE] ${err?.message || err}`),
    onStats: (stats) => botState?.setQueueStats?.(stats),
  });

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

  function pnJidOf(key) {
    const candidates = [key?.remoteJidAlt, key?.participantAlt, key?.remoteJid, key?.participant];
    for (const c of candidates) {
      if (typeof c === "string" && c.endsWith("@s.whatsapp.net")) return c;
    }
    return "";
  }

  async function pnForLid(sock, lidJid) {
    const mapping = sock?.signalRepository?.lidMapping;
    const digits = String(lidJid || "").replace(/@lid$/, "");
    const tries = [mapping?.getPNForLID, mapping?.getNumberForLID];
    for (const fn of tries) {
      if (typeof fn !== "function") continue;
      try {
        const num = await fn.call(mapping, digits);
        if (num) {
          const pn = typeof num === "string" && num.includes("@") ? num : `${String(num).replace(/[^0-9]/g, "")}@s.whatsapp.net`;
          if (pn.endsWith("@s.whatsapp.net")) return pn;
        }
      } catch {
        // Best-effort.
      }
    }
    return "";
  }

  async function seedLidMappingsFromFiles() {
    if (!store?.setLidNumber) return;
    try {
      const entries = await readdir("auth_info_baileys");
      let seeded = 0;
      for (const name of entries) {
        const reverse = name.match(/^lid-mapping-(\d+)_reverse\.json$/);
        const forward = name.match(/^lid-mapping-(\d+)\.json$/);
        try {
          if (reverse) {
            const content = (await readFile(join("auth_info_baileys", name), "utf8")).trim().replace(/^"|"$/g, "").replace(/[^0-9]/g, "");
            if (content && store.setLidNumber(`${reverse[1]}@lid`, `${content}@s.whatsapp.net`)) seeded += 1;
          } else if (forward) {
            const content = (await readFile(join("auth_info_baileys", name), "utf8")).trim().replace(/^"|"$/g, "").replace(/[^0-9]/g, "");
            if (content && store.setLidNumber(`${content}@lid`, `${forward[1]}@s.whatsapp.net`)) seeded += 1;
          }
        } catch {
          // Best-effort per file.
        }
      }
      if (seeded) log("info", `[LID] Seeded ${seeded} number mapping(s) from session files`);
    } catch {
      // Auth dir may not exist yet (first pairing).
    }
  }

  async function resolveCanonicalJid(sock, msg) {
    const key = msg?.key || {};
    const remote = key.remoteJid || "";
    if (!remote) return "";
    const altPn = pnJidOf(key);
    if (altPn) {
      if (remote.endsWith("@lid")) store?.setLidNumber?.(remote, altPn);
      return altPn;
    }
    if (remote.endsWith("@lid")) {
      const pn = await pnForLid(sock, remote);
      if (pn) {
        store?.setLidNumber?.(remote, pn);
        return pn;
      }
    }
    return remote;
  }

  function dedupeKey(msg) {
    const key = msg?.key || {};
    return key.id ? `${key.remoteJid || ""}:${key.id}` : null;
  }

  function markProcessed(msg) {
    const key = dedupeKey(msg);
    if (!key) return;
    processedMessageIds.add(key);
    if (processedMessageIds.size > 800) {
      const oldest = processedMessageIds.values().next().value;
      processedMessageIds.delete(oldest);
    }
  }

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
    const remoteJid = msg?.key?.remoteJid;
    if (!remoteJid || remoteJid === "status@broadcast" || remoteJid.endsWith("@newsletter")) return;
    const info = describeMessage(msg);
    if (!info || info.type === "reaction") return;
    const jid = await resolveCanonicalJid(sock, msg);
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
      status: fromMe ? statusLabel(msg.status) : "",
      read
    });
  }

  async function buildConversationContext(sock, msg, canonicalJid) {
    const limit = Math.max(2, Number(config.maxHistoryMessages) || 30);
    let history = [];
    if (store) {
      // Old messages of this same chat, oldest first. The message being
      // answered right now is removed (it is sent separately as the new user
      // message), and messages that arrived while this one waited in the
      // queue are still useful context.
      const currentId = msg?.key?.id || "";
      const stored = store.getMessages(canonicalJid, limit + 10);
      history = stored
        .filter((m) => (currentId ? m.id !== currentId : true))
        .filter((m) => String(m.text || "").trim())
        .slice(-limit)
        .map((m) => ({ role: m.fromMe ? "assistant" : "user", text: String(m.text) }));
    }
    let personContext = "";
    const phone = canonicalJid && canonicalJid.endsWith("@s.whatsapp.net")
      ? canonicalJid.replace(/@s\.whatsapp\.net$/, "")
      : jidToNumber(msg?.key?.remoteJid);
    if (academySync?.enabled && phone) {
      try {
        const person = await academySync.findPersonByPhone(phone);
        if (person) {
          personContext =
            "\n\nPERSON CONTEXT (this person's own record only - use it to know who they are and reply to their kind, never share it with anyone else): " +
            JSON.stringify(person) +
            "\nReply to them according to their kind (" +
            person.kind +
            "). Do not send the new-lead course/fee intro to an existing student, demo, lead, teacher or staff member.";
        }
      } catch {
        personContext = "";
      }
    }
    let summaryContext = "";
    if (academySync?.enabled) {
      try {
        summaryContext = "\n\nACADEMY PUBLIC FACTS (safe to share - no internal numbers): " + await academySync.getSummaryForPrompt();
      } catch {
        summaryContext = "";
      }
    }
    const composedPrompt = [
      String(config.systemPrompt || ""),
      buildAssistantInstructions(),
      personContext,
      summaryContext,
      businessHoursNote(config.businessHoursStart, config.businessHoursEnd),
    ].filter(Boolean).join("\n\n");
    return { history, composedPrompt };
  }

  async function notifyAdmins(sock, lines) {
    // Dashboard settings win; otherwise the .env numbers are used.
    const runtimeNumbers = runtimeSettings?.get?.().adminNotifyNumbers || [];
    const numbers = runtimeNumbers.length
      ? runtimeNumbers
      : Array.isArray(config.adminNotifyNumbers)
        ? config.adminNotifyNumbers
        : [];
    if (!numbers.length || !sock) {
      log("info", "[NOTIFY] No admin number configured (ADMIN_NOTIFY_NUMBERS) - no WhatsApp alert sent.");
      return;
    }
    const text = lines.filter(Boolean).join("\n");
    for (const number of numbers) {
      try {
        const jid = numberToJid(number);
        if (jid) await sock.sendMessage(jid, { text });
      } catch (err) {
        log("error", `[NOTIFY] Could not alert admin ${number}: ${err.message}`);
      }
    }
  }

  async function handleBooking(sock, booking, canonicalJid) {
    const phone = jidToNumber(canonicalJid) || "";
    const record = {
      name: String(booking.name || "").trim(),
      age: String(booking.age || "").trim(),
      course: String(booking.course || "").trim(),
      teacherPreference: String(booking.teacherPreference || "").trim(),
      date: String(booking.date || "").trim(),
      time: String(booking.time || "").trim(),
      country: String(booking.country || "").trim(),
      timezone: String(booking.timezone || "").trim(),
      plan: String(booking.plan || "").trim(),
      notes: String(booking.notes || "").trim(),
      contact: phone,
      whatsapp: phone,
      source: "WhatsApp Bot",
    };
    if (!record.name || !record.date) {
      // Never stay silent: keep the request and tell the admin to review it.
      log("error", "[BOOKING] Booking block without name/date - the admin must review it");
      if (store) store.addPendingBooking({ ...record, syncIssue: "missing_name_or_date" });
      await notifyAdmins(sock, [
        "Incomplete demo request on WhatsApp",
        `- Name: ${record.name || "Not given"}`,
        record.course ? `- Course: ${record.course}` : "",
        record.date ? `- Requested: ${record.date}${record.time ? ` at ${record.time} PKT` : ""}` : "- Date/time: not given",
        phone ? `- WhatsApp: ${phone}` : "",
        "- Nothing was added to Demos. Open the chat and get the missing details.",
      ]);
      await academySync?.createBookingReviewTask?.({
        name: record.name,
        phone,
        reason: "The WhatsApp demo request was incomplete (missing name or date).",
        details: [record.course, record.date, record.time].filter(Boolean).join(" "),
      });
      return;
    }
    const demoLine = `- ${record.name}${record.course ? ` - ${record.course}` : ""} on ${record.date}${record.time ? ` at ${record.time} PKT` : ""}${record.plan ? ` (${record.plan})` : ""}`;

    let saved = null;
    let issue = "";
    let conflict = null;
    if (academySync?.enabled) {
      try {
        const res = await academySync.createLeadAndDemo(record, { note: "Booked on WhatsApp" });
        if (res?.ok) {
          saved = res;
        } else {
          issue = res?.reason || "unknown";
          conflict = res?.conflict || null;
          if (issue === "duplicate_demo") {
            const existing = res.demo || {};
            await notifyAdmins(sock, [
              "WhatsApp demo request - already booked",
              demoLine,
              phone ? `- WhatsApp: ${phone}` : "",
              `- Existing demo: ${existing.name || record.name} on ${existing.date || "?"}${existing.time ? ` at ${existing.time} PKT` : ""}. No new demo was created.`,
            ]);
            log("info", `[BOOKING] ${record.name} already has a scheduled demo - no duplicate created`);
            return;
          }
          log("error", `[BOOKING] Academy save failed: ${issue}`);
        }
      } catch (err) {
        issue = "save_error";
        log("error", `[BOOKING] Academy save failed: ${err.message}`);
      }
    }
    if (!saved && store) {
      const pending = store.addPendingBooking({ ...record, syncIssue: issue });
      saved = { pending: true, demo: { id: pending.id } };
    }

    const issueLine =
      issue === "teacher_conflict" && conflict
        ? `- Teacher is busy: ${conflict.name || "another class"} on ${conflict.date || record.date} at ${conflict.time || "?"} - please offer another time.`
        : issue === "past_date"
          ? "- The requested date is in the past - please confirm a future date with the person."
          : issue === "invalid_date"
            ? "- The demo date was not clear - please confirm the exact date with the person."
            : issue && issue !== "not_configured"
              ? `- Needs review (${issue}).`
              : "";

    if (issue && issue !== "not_configured" && issue !== "duplicate_demo") {
      await academySync?.createBookingReviewTask?.({
        name: record.name,
        phone,
        reason: `WhatsApp demo needs review (${issue}).`,
        details: [record.course, record.date, record.time].filter(Boolean).join(" "),
      });
    }

    await notifyAdmins(sock, [
      "New demo booking on WhatsApp",
      demoLine,
      phone ? `- WhatsApp: ${phone}` : "",
      record.teacherPreference ? `- Teacher preference: ${record.teacherPreference}` : "",
      record.country ? `- Country: ${record.country}${record.timezone ? ` (${record.timezone})` : ""}` : "",
      issueLine,
      saved?.pending
        ? "Waiting in WhatsApp Bot pending bookings - add it to Demos from the website."
        : saved
          ? "Saved in Demos on the website."
          : "Could not save automatically - please add it to Demos from the website.",
    ]);
    log("info", `[BOOKING] ${record.name} demo captured (${saved?.pending ? "pending" : saved ? "saved" : "not saved"})`);
  }

  async function handleIncomingMessage(sock, msg) {
    if (!shouldReplyToMessage(msg, { allowGroups: config.allowGroups })) {
      return;
    }
    if (botState?.getAutoReply && !botState.getAutoReply()) {
      return;
    }

    const remoteJid = msg.key.remoteJid;
    const text = extractMessageText(msg);
    if (!text) return;

    const dedupe = dedupeKey(msg);
    if (dedupe && processedMessageIds.has(dedupe)) return;
    markProcessed(msg);

    const canonicalJid = await resolveCanonicalJid(sock, msg);
    const queueJid = canonicalJid || remoteJid;

    const setPresence = async (state) => {
      try {
        await sock.sendPresenceUpdate(state, remoteJid);
      } catch {
        // Presence is cosmetic; never let it stop a reply.
      }
    };

    // Every message goes through the shared queue. Nothing is dropped: even a
    // burst of a hundred messages is answered one after another, in order per
    // chat, while other chats keep moving.
    const stats = messageQueue.enqueue(queueJid, async () => {
      try {
        // A team member may have taken over this chat (manually replied, or
        // paused it on purpose): then the bot stays quiet and the human handles it.
        if (store?.isChatPaused?.(queueJid)) {
          log("info", `[PAUSED] ${remoteJid}: a team member is handling this chat, bot did not reply.`);
          return;
        }

        log("info", `[IN] ${remoteJid}: ${text}`);
        await setPresence("composing");

        const replyDelayMs = runtimeSettings?.get?.().replyDelayMs ?? config.replyDelayMs;
        if (replyDelayMs > 0) {
          await delay(replyDelayMs);
        }

        const { history, composedPrompt } = await buildConversationContext(sock, msg, queueJid);
        const requestConfig = { ...config, systemPrompt: composedPrompt };

        let reply = null;
        let lastError = null;
        for (let attempt = 0; attempt < 2 && !reply; attempt += 1) {
          try {
            reply = await generateAiReply({
              config: requestConfig,
              history,
              userMessage: text
            });
          } catch (err) {
            lastError = err;
            if (attempt === 0) await delay(1500);
          }
        }
        if (!reply) {
          throw lastError || new Error("AI reply failed");
        }

        const { visible, booking } = extractBookingBlock(reply);
        // A reply may contain several separate WhatsApp messages (the 4-part
        // introduction) separated by a line with only "---".
        const parts = splitReplyMessages(visible)
          .map((part) => cleanReplyText(part))
          .filter(Boolean);
        if (!parts.length) return;

        for (let index = 0; index < parts.length; index += 1) {
          if (index > 0) {
            // Send each intro message separately, like a person typing.
            await delay(900);
            await setPresence("composing");
          }
          const partText = parts[index];
          const sent = await sock.sendMessage(
            remoteJid,
            { text: partText },
            index === 0 ? { quoted: msg } : undefined
          );
          log("info", `[OUT] ${remoteJid}: ${partText}`);
          if (store) {
            store.addMessage({
              jid: queueJid,
              id: sent?.key?.id,
              fromMe: true,
              ts: Date.now(),
              type: "text",
              text: partText,
              sender: "Bot",
              read: true
            });
          }
        }
        await setPresence("paused");

        // Safety net: the reply reads like a confirmed demo but no booking was
        // attached - the admin must still know about it.
        if (!booking && looksLikeDemoConfirmation(visible)) {
          log("error", "[BOOKING] Reply confirmed a demo but no booking block was attached");
          await notifyAdmins(sock, [
            "Demo confirmed on WhatsApp but NOT saved",
            `- Chat: ${remoteJid}`,
            "- The assistant's reply looks like a demo confirmation, but no demo was created.",
            "- Please open the chat and add the demo by hand.",
          ]);
          await academySync?.createBookingReviewTask?.({
            name: "",
            phone: jidToNumber(queueJid),
            reason: "The bot confirmed a demo but no booking block was saved.",
            details: String(visible || "").slice(0, 300),
          });
        }
        if (booking) {
          await handleBooking(sock, booking, queueJid);
        }
      } catch (err) {
        log("error", `[ERROR] Failed replying to ${remoteJid}: ${err.message}`);
        try {
          await sock.sendMessage(remoteJid, {
            text: "Assalamu Alaikum, *SYB Hedayat Academy* ki team aapka message dekh rahi hai. Humari team jald hi aapko guide kar degi, InshaAllah."
          });
        } catch {
          // Ignore fallback send failures (socket may be closing).
        }
        await setPresence("paused");
      }
    });
    if (stats.queued > 0 && stats.queued % 10 === 0) {
      log("info", `[QUEUE] ${stats.queued} message(s) waiting, ${stats.active} being answered - none will be skipped.`);
    }
  }

  async function connect() {
    // Exactly ONE socket may use the saved session at a time. Two sockets on
    // the same credentials make WhatsApp log the session out.
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    const previous = currentSock;
    currentSock = null;
    if (previous) {
      try {
        previous.end(undefined);
      } catch {
        // Already closed.
      }
    }

    await seedLidMappingsFromFiles();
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
    // Events from an older, replaced socket must never trigger another
    // reconnect loop (that is how sessions ended up logged out).
    const isCurrent = () => currentSock === sock;
    botState?.setStatus("connecting", { qr: null, lastError: null });

    sock.ev.on("creds.update", saveCreds);

    sock.ev.on("connection.update", (update) => {
      if (!isCurrent()) return;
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
        // Resolve phone numbers for chats still keyed by LID.
        (async () => {
          try {
            await seedLidMappingsFromFiles();
            if (!store?.listLidJids) return;
            for (const lidJid of store.listLidJids()) {
              const pn = await pnForLid(sock, lidJid);
              if (pn) store.setLidNumber(lidJid, pn);
            }
          } catch {
            // Best-effort.
          }
        })();
      }

      if (connection === "close") {
        const statusCode = new Boom(lastDisconnect?.error)?.output?.statusCode;
        const isLoggedOut = statusCode === DisconnectReason.loggedOut;

        if (isLoggedOut) {
          log("error", "Session logged out. Use Connect again on the WhatsApp page to scan a new QR code.");
          if (reconnectTimer) {
            clearTimeout(reconnectTimer);
            reconnectTimer = null;
          }
          // A closed session must not keep showing old chats/messages in the inbox.
          store?.clearChats?.();
          botState?.clearMessages?.();
          botState?.setStatus("logged_out", { qr: null, lastError: "Session logged out" });
          shouldReconnect = false;
          return;
        }

        const reason = lastDisconnect?.error?.message || "unknown";
        log("info", `Connection closed (${reason}). Reconnecting in 3 seconds...`);
        botState?.setStatus("disconnected", { lastError: reason });
        if (!shouldReconnect) return;
        if (reconnectTimer) return;
        reconnectTimer = setTimeout(() => {
          reconnectTimer = null;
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
        const pnJid = [c.phoneNumber, c.id].find((v) => typeof v === "string" && v.endsWith("@s.whatsapp.net")) || "";
        const lidJid = [c.lid, c.id].find((v) => typeof v === "string" && v.endsWith("@lid")) || "";
        if (lidJid && pnJid) store?.setLidNumber?.(lidJid, pnJid);
        if (pnJid && name) store?.setContactName(pnJid, name);
        if (c.id && name) store?.setContactName(c.id, name);
        if (lidJid && name) store?.setContactName(lidJid, name);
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
        const pnJid = [c.phoneNumber, c.id].find((v) => typeof v === "string" && v.endsWith("@s.whatsapp.net")) || "";
        const lidJid = [c.lid, c.id].find((v) => typeof v === "string" && v.endsWith("@lid")) || "";
        if (lidJid && pnJid) store?.setLidNumber?.(lidJid, pnJid);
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
        const label = statusLabel(u.update?.status);
        if (!jid || !id || !label) continue;
        store?.setMessageStatus(jid, id, label);
      }
    });

    // Delivery and read receipts arrive here, not on messages.update: this is
    // what turns the single tick into the double (delivered) and blue (read) ticks.
    sock.ev.on("message-receipt.update", (updates) => {
      for (const u of updates || []) {
        const jid = u.key?.remoteJid;
        const id = u.key?.id;
        if (!jid || !id) continue;
        const receipt = u.receipt || {};
        const label = receipt.readTimestamp || receipt.playedTimestamp
          ? "read"
          : receipt.receiptTimestamp
            ? "delivered"
            : "";
        if (label) store?.setMessageStatus(jid, id, label);
      }
    });
  }

  await connect();

  return {
    async logout() {
      shouldReconnect = false;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      try {
        if (currentSock) {
          await currentSock.logout();
        }
      } finally {
        // Clear the inbox right away - nothing from a logged-out session may stay visible.
        store?.clearChats?.();
        botState?.clearMessages?.();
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
          status: statusLabel(sent?.status) || "sent",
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
          status: statusLabel(sent?.status) || "sent",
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
    async getAvatar(jid) {
      const key = String(jid || "").trim();
      if (!key || !currentSock) return "";
      // While reconnecting, profilePictureUrl can fail - do not cache that as
      // "no picture", or the inbox would stay blank for the whole TTL.
      if ((botState?.getStatus?.() ?? "connected") !== "connected") return "";
      const hit = avatarCache.get(key);
      if (hit && Date.now() - hit.at < AVATAR_TTL_MS) return hit.url;
      let url = "";
      try {
        // profilePictureUrl can hang forever for unknown numbers - never let
        // one avatar request block the inbox.
        url = await Promise.race([
          currentSock.profilePictureUrl(key, "image").catch(() => ""),
          new Promise((resolve) => setTimeout(() => resolve(""), 8000)),
        ]);
      } catch {
        url = "";
      }
      avatarCache.set(key, { url: url || "", at: Date.now() });
      return url || "";
    },
    setAutoReply(enabled) {
      const value = Boolean(enabled);
      botState?.setAutoReply?.(value);
      log("info", `Auto-reply ${value ? "enabled" : "paused"}`);
      return { ok: true, autoReplyEnabled: value };
    },
    getAutoReply() {
      return botState?.getAutoReply ? botState.getAutoReply() : config.autoReply !== false;
    },
    async relink() {
      // Logs out and wipes the saved session, then reconnects so a fresh QR
      // appears. Scanning again triggers WhatsApp's full history sync.
      // WARNING: this disconnects every admin, not just the one who clicked.
      shouldReconnect = false;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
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
