const EMOJI_RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{1F1E6}-\u{1F1FF}]/gu;

/**
 * Last line of defence against leaking credentials: the academy's logins,
 * keys and tokens must never reach a WhatsApp chat, even if an admin once
 * pasted them into the conversation. The prompt forbids it; this removes any
 * that still slip through.
 */
export function redactSensitive(raw) {
  let text = String(raw || "");
  text = text.replace(/((?:password|passcode|pwd)\s*[:=]\s*)\S+/gi, "$1[hidden]");
  text = text.replace(/((?:api[\s_-]?key|secret|token|service[\s_-]?role(?:[\s_-]?key)?|access[\s_-]?key)\s*[:=]\s*)\S+/gi, "$1[hidden]");
  text = text.replace(/\beyJ[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]{8,}){2}\b/g, "[hidden-token]");
  text = text.replace(/\b(sb_secret_|sbp_|sk-)[A-Za-z0-9_-]{10,}/g, "$1[hidden]");
  // A line that mixes an email address with a password/login word is a credential line.
  text = text
    .split("\n")
    .map((line) => (
      /\S+@\S+\.\S+/.test(line) && /(pass(word)?|pwd|login|credential)/i.test(line)
        ? "[hidden - credentials are never shared on WhatsApp]"
        : line
    ))
    .join("\n");
  return text;
}

/**
 * True when a reply reads like a demo was confirmed (demo + booking words +
 * a date/time, not a question). Used as a safety net: if no booking block was
 * attached, the admin is still alerted instead of the lead being left hanging.
 */
export function looksLikeDemoConfirmation(raw) {
  const text = String(raw || "").toLowerCase();
  if (!text.includes("demo")) return false;
  if (/\?\s*$/.test(text.trim())) return false;
  const committed = /(book(ed)?|confirm(ed)?|schedul(ed|e)|done|final)/.test(text);
  const hasTime = /\b\d{1,2}(?::\d{2})?\s*(?:am|pm)\b/.test(text) || /\b\d{1,2}:\d{2}\b/.test(text) || /\b\d{4}-\d{2}-\d{2}\b/.test(text);
  return committed && hasTime;
}

/**
 * Cleans an AI reply for WhatsApp: drops markdown headings, converts markdown
 * bold/code to WhatsApp style, removes every emoji, collapses extra blank
 * lines, and redacts credentials. Keeping this pure makes it testable without
 * the WhatsApp socket.
 */
export function cleanReplyText(raw) {
  let text = String(raw || "");
  // Headings -> plain lines (WhatsApp has no markdown headings).
  text = text.replace(/^#{1,6}\s+/gm, "");
  // Markdown bold -> WhatsApp bold (single asterisks).
  text = text.replace(/\*\*(.+?)\*\*/g, "*$1*");
  // Inline code -> plain text.
  text = text.replace(/`([^`\n]+)`/g, "$1");
  // No emojis anywhere in bot replies.
  text = text.replace(EMOJI_RE, "");
  const cleaned = text
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return redactSensitive(cleaned);
}

/**
 * Splits one AI reply into separate WhatsApp messages. The assistant puts a
 * line containing only "---" between distinct messages (used for the 4-part
 * new-lead introduction), so each part is delivered as its own message.
 */
export function splitReplyMessages(raw) {
  return String(raw || "")
    .split(/^\s*---\s*$/m)
    .map((part) => part.trim())
    .filter(Boolean);
}

/**
 * Splits an AI reply into the text the visitor sees and an optional
 * ```academy-booking``` JSON block the bot uses to create the demo.
 * A malformed block is ignored (the visible reply is still returned).
 */
export function extractBookingBlock(raw) {
  const text = String(raw || "");
  const match = text.match(/```academy-booking\s*([\s\S]*?)```/i);
  if (!match) return { visible: text, booking: null };
  const visible = text.replace(match[0], "").trim();
  try {
    const parsed = JSON.parse(match[1].trim());
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return { visible, booking: parsed };
    }
  } catch {
    // Malformed booking block - ignore it and keep the visible reply.
  }
  return { visible, booking: null };
}
