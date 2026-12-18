/**
 * Academy working hours in Pakistan time (PKT, Asia/Karachi).
 * The bot always replies - this only tells the assistant to set the right
 * expectation outside hours (the team confirms final details later).
 */

function minutesOf(hhmm) {
  const m = String(hhmm || "").trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const hours = Number(m[1]);
  const minutes = Number(m[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

export function pktMinutes(date = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Karachi",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(date);
    const hour = Number(parts.find((p) => p.type === "hour")?.value || 0) % 24;
    const minute = Number(parts.find((p) => p.type === "minute")?.value || 0);
    return hour * 60 + minute;
  } catch {
    const d = new Date(date);
    return d.getHours() * 60 + d.getMinutes();
  }
}

/** True when the time is inside start-end. Handles overnight ranges (21:00-09:00). Unset = always open. */
export function isWithinBusinessHours(date, start, end) {
  const from = minutesOf(start);
  const to = minutesOf(end);
  if (from == null || to == null) return true;
  const now = pktMinutes(date);
  if (from === to) return true;
  return from < to ? now >= from && now < to : now >= from || now < to;
}

/** Prompt line for outside working hours; empty when inside or not configured. */
export function businessHoursNote(start, end, date = new Date()) {
  if (isWithinBusinessHours(date, start, end)) return "";
  return `WORKING HOURS: It is currently outside the academy's working hours (${start} - ${end} PKT). Still reply normally and kindly, but tell them the team will confirm final teacher/schedule details during working hours.`;
}
