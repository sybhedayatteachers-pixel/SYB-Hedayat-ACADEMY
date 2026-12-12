import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState
} from "@whiskeysockets/baileys";
import { Boom } from "@hapi/boom";
import pino from "pino";
import qrcode from "qrcode-terminal";
import { generateAiReply } from "./ai-client.js";
import { createMemoryStore } from "./memory.js";
import { extractMessageText, shouldReplyToMessage } from "./message-filter.js";

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Starts the WhatsApp Business socket client and handles incoming messages with AI replies.
 * @param {object} config
 * @param {object} [botState] - optional dashboard state (from createBotState)
 * @returns {Promise<{ logout: () => Promise<void>, sendMessage: (jid: string, text: string) => Promise<void> }>} control handle
 */
export async function startWhatsAppBot(config, botState) {
  const memory = createMemoryStore(config.maxHistoryMessages);
  const perChatQueues = new Map();
  let currentSock = null;
  let shouldReconnect = true;

  const log = (level, msg) => {
    if (botState) botState.addLog(level, msg);
    else if (level === "error") console.error(msg);
    else console.log(msg);
  };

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
        await sock.sendMessage(jid, { text: reply }, { quoted: msg });
        await sock.sendPresenceUpdate("paused", jid);
        log("info", `[OUT] ${jid}: ${reply}`);
        botState?.addMessage("out", jid, reply);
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
      logger: pino({ level: "silent" }),
      printQRInTerminal: false
    });
    currentSock = sock;
    botState?.setStatus("connecting", { qr: null, lastError: null });

    sock.ev.on("creds.update", saveCreds);

    sock.ev.on("connection.update", (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        log("info", "QR code received. Scan with WhatsApp Business -> Linked Devices.");
        // Still print to terminal for local use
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

    sock.ev.on("messages.upsert", async ({ messages, type }) => {
      if (!Array.isArray(messages)) return;

      for (const msg of messages) {
        if (!msg?.message || msg.key?.remoteJid === "status@broadcast") continue;
        const jid = msg.key?.remoteJid;
        if (!jid) continue;

        // Record every message (incl. own + groups + media) for the web inbox.
        const caption = extractMessageText(msg);
        const msgType = Object.keys(msg.message || {})[0] || "message";
        const text = caption || (msgType === "conversation" ? "" : `[${msgType.replace("Message", "")}]`);
        const sender = msg.key?.fromMe ? "SYB Hedayat" : "";
        if (text) botState?.addMessage(msg.key?.fromMe ? "out" : "in", jid, text, sender);

        if (type !== "notify") {
          // History sync messages must not trigger AI auto-replies.
          continue;
        }
        handleIncomingMessage(sock, msg);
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
      await currentSock.sendMessage(jid, { text: cleanText });
      botState?.addMessage("out", jid, cleanText);
      botState?.addLog("info", `[MANUAL OUT] ${jid}: ${cleanText}`);
      return { jid, sent: true };
    }
  };
}
