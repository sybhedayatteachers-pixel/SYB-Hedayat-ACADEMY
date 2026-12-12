/**
 * Extracts readable text or media caption from an incoming Baileys message.
 * Returns null when no text content is present.
 */
export function extractMessageText(msg) {
  const content = msg?.message;
  if (!content) return null;

  const rawText =
    content.conversation ??
    content.extendedTextMessage?.text ??
    content.imageMessage?.caption ??
    content.videoMessage?.caption ??
    null;

  if (typeof rawText !== "string") return null;

  const trimmed = rawText.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Determines whether the bot should reply to an incoming WhatsApp message.
 * Ignores self-messages, status broadcasts, newsletters, empty payloads, and groups (unless enabled).
 */
export function shouldReplyToMessage(msg, { allowGroups = false } = {}) {
  if (!msg?.message) return false;
  if (msg.key?.fromMe) return false;

  const remoteJid = msg.key?.remoteJid;
  if (!remoteJid || typeof remoteJid !== "string") return false;
  if (remoteJid === "status@broadcast") return false;
  if (remoteJid.endsWith("@newsletter")) return false;
  if (remoteJid.endsWith("@g.us") && !allowGroups) return false;

  return extractMessageText(msg) !== null;
}
