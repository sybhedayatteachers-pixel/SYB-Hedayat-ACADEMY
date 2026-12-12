const VALID_PROVIDERS = new Set(["zenmux", "gemini", "groq"]);

export const DEFAULT_ZENMUX_FREE_MODELS = Object.freeze([
  "meta/muse-ember-1.1",
  "z-ai/glm-4.7-flash-free",
  "z-ai/glm-4.6v-flash-free",
  "sapiens-ai/agnes-2.5-flash",
  "dots-studio/dots3-note-prev",
  "inclusionai/lingsante-3.1-air-vl"
]);

function parseNonNegativeInt(raw, fallback, min = 0) {
  if (raw === undefined || raw === null || String(raw).trim() === "") {
    return fallback;
  }
  const parsed = Number.parseInt(String(raw), 10);
  if (Number.isNaN(parsed) || parsed < min) {
    return fallback;
  }
  return parsed;
}

function parseModelList(raw, fallback) {
  if (!raw || !String(raw).trim()) {
    return fallback;
  }
  const seen = new Set();
  const parsed = [];
  for (const item of String(raw).split(",")) {
    const trimmed = item.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      parsed.push(trimmed);
    }
  }
  return parsed.length > 0 ? Object.freeze(parsed) : fallback;
}

function buildDefaultSystemPrompt(botName, businessInfo) {
  return [
    `You are ${botName}, the WhatsApp assistant for SYB Hedayat Academy (online Quran & Islamic learning).`,
    `Business details: ${businessInfo}`,
    "Be warm, respectful, and concise. Match the client's language (English, Urdu, or Roman Urdu).",
    "Help with: course info, fees/plans, demo booking, class timings, and basic support.",
    "When someone wants a demo/class, politely collect: student name, age, course, country/city & timezone, preferred days/time (PKT), and WhatsApp number.",
    "If they confirm a demo booking, clearly confirm the details and tell them the team will confirm the teacher and schedule.",
    "Never invent fees, availability, or policies. If unsure, say you will confirm with the admin team and follow up.",
    "Keep replies short and easy to read on WhatsApp."
  ].join(" ");
}

/**
 * Loads and validates runtime configuration from environment variables.
 * Returns a frozen configuration object.
 */
export function loadConfig(env = process.env) {
  const aiProvider = (env.AI_PROVIDER || "zenmux").trim().toLowerCase();
  if (!VALID_PROVIDERS.has(aiProvider)) {
    throw new Error(
      `Invalid AI_PROVIDER "${aiProvider}". Set AI_PROVIDER to "zenmux", "gemini", or "groq" in .env.`
    );
  }

  const zenmuxApiKey = (env.ZENMUX_API_KEY || "").trim();
  const geminiApiKey = (env.GEMINI_API_KEY || "").trim();
  const groqApiKey = (env.GROQ_API_KEY || "").trim();

  if (aiProvider === "zenmux" && !zenmuxApiKey) {
    throw new Error("Missing ZENMUX_API_KEY in .env.");
  }

  if (aiProvider === "gemini" && !geminiApiKey) {
    throw new Error(
      "Missing GEMINI_API_KEY in .env. Get a free key at https://aistudio.google.com/apikey and add it to .env."
    );
  }

  if (aiProvider === "groq" && !groqApiKey) {
    throw new Error(
      "Missing GROQ_API_KEY in .env. Get a free key at https://console.groq.com/keys and add it to .env."
    );
  }

  const botName = (env.BOT_NAME || "AI Assistant").trim();
  const businessInfo = (
    env.BUSINESS_INFO || "We provide helpful, fast customer support."
  ).trim();
  const customPrompt = (env.SYSTEM_PROMPT || "").trim();
  const zenmuxBaseUrl = (env.ZENMUX_BASE_URL || "https://zenmux.ai/api/v1")
    .trim()
    .replace(/\/+$/, "");

  return Object.freeze({
    aiProvider,
    zenmuxApiKey,
    zenmuxBaseUrl,
    zenmuxModels: parseModelList(env.ZENMUX_MODELS, DEFAULT_ZENMUX_FREE_MODELS),
    geminiApiKey,
    geminiModel: (env.GEMINI_MODEL || "gemini-2.5-flash").trim(),
    groqApiKey,
    groqModel: (env.GROQ_MODEL || "llama-3.3-70b-versatile").trim(),
    botName,
    businessInfo,
    systemPrompt: customPrompt || buildDefaultSystemPrompt(botName, businessInfo),
    replyDelayMs: parseNonNegativeInt(env.REPLY_DELAY_MS, 1500, 0),
    maxHistoryMessages: parseNonNegativeInt(env.MAX_HISTORY_MESSAGES, 10, 2),
    allowGroups: String(env.ALLOW_GROUPS || "false").trim().toLowerCase() === "true",
    port: parseNonNegativeInt(env.PORT, 3000, 1)
  });
}
