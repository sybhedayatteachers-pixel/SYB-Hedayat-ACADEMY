import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Settings an admin can change from the bot dashboard without editing .env or
 * restarting: the WhatsApp numbers that get demo-booking alerts and the reply
 * delay. Saved next to the chat store so they survive restarts.
 *
 * Values are empty by default, which means "use the .env value".
 */
export function createRuntimeSettings(dataDir, logger = console) {
  const dir = String(dataDir || ".").trim() || ".";
  const file = join(dir, "runtime-settings.json");
  let values = { adminNotifyNumbers: [], replyDelayMs: null };

  try {
    const raw = JSON.parse(readFileSync(file, "utf8"));
    if (Array.isArray(raw?.adminNotifyNumbers)) {
      values.adminNotifyNumbers = raw.adminNotifyNumbers
        .map((n) => String(n).replace(/[^0-9]/g, ""))
        .filter(Boolean);
    }
    if (raw?.replyDelayMs != null && Number.isFinite(Number(raw.replyDelayMs))) {
      values.replyDelayMs = Number(raw.replyDelayMs);
    }
  } catch {
    // First run (or unreadable file) - keep the defaults.
  }

  function get() {
    return {
      adminNotifyNumbers: [...values.adminNotifyNumbers],
      replyDelayMs: values.replyDelayMs,
    };
  }

  function update(patch = {}) {
    if (Array.isArray(patch.adminNotifyNumbers)) {
      values.adminNotifyNumbers = Array.from(
        new Set(
          patch.adminNotifyNumbers
            .map((n) => String(n).replace(/[^0-9]/g, ""))
            .filter((n) => n.length >= 8 && n.length <= 15)
        )
      ).slice(0, 10);
    }
    if (Object.prototype.hasOwnProperty.call(patch, "replyDelayMs")) {
      const raw = patch.replyDelayMs;
      // null / "" clears the override back to the .env value.
      const n = Number(raw);
      values.replyDelayMs =
        raw != null && raw !== "" && Number.isFinite(n) && n >= 0 && n <= 60000 ? Math.round(n) : null;
    }
    try {
      mkdirSync(dir, { recursive: true });
      writeFileSync(file, JSON.stringify(values, null, 2));
    } catch (err) {
      logger.warn?.(`[settings] Could not save runtime settings: ${err.message}`);
    }
    return get();
  }

  return { get, update, file };
}
