const EMOJI_RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{1F1E6}-\u{1F1FF}]/gu;

/**
 * Cleans an AI reply for WhatsApp: drops markdown headings, converts markdown
 * bold/code to WhatsApp style, removes every emoji, and collapses extra blank
 * lines. Keeping this pure makes it testable without the WhatsApp socket.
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
  return text
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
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
