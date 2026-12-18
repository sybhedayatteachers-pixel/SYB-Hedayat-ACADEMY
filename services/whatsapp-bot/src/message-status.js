/**
 * Maps Baileys' numeric message/receipt status codes to the labels the web
 * inbox understands (single tick -> double tick -> blue double tick).
 * 0 error, 1 pending, 2 server ack (sent), 3 delivery ack, 4 read, 5 played.
 */
export function statusLabel(code) {
  const n = Number(code);
  if (!Number.isFinite(n)) return "";
  if (n >= 4) return "read";
  if (n >= 3) return "delivered";
  if (n >= 2) return "sent";
  return "";
}
