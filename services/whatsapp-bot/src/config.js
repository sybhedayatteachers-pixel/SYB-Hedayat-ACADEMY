const VALID_PROVIDERS = new Set(["zenmux", "gemini", "groq"]);

/**
 * Only verified $0 models may ever run on the bot, so the academy can never
 * receive an AI bill. Every id below was checked against the provider's
 * published pricing (prompt and completion both 0 USD). Anything else in
 * ZENMUX_MODELS is ignored.
 */
export const FREE_ZENMUX_MODELS = Object.freeze([
  "meta/muse-ember-1.1",
  "z-ai/glm-4.7-flash-free",
  "z-ai/glm-4.6v-flash-free",
  "inclusionai/lingsante-3.1-air-vl",
  "sapiens-ai/agnes-2.5-flash",
  "dots-studio/dots3-note-prev",
]);

export const DEFAULT_ZENMUX_FREE_MODELS = FREE_ZENMUX_MODELS;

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
  const free = new Set(FREE_ZENMUX_MODELS);
  const seen = new Set();
  const parsed = [];
  for (const item of String(raw).split(",")) {
    const trimmed = item.trim();
    // Free-only guard: drop any model that is not on the verified $0 list.
    if (!trimmed || !free.has(trimmed) || seen.has(trimmed)) continue;
    seen.add(trimmed);
    parsed.push(trimmed);
  }
  return parsed.length > 0 ? Object.freeze(parsed) : fallback;
}

function parseNumberList(raw) {
  return String(raw || "")
    .split(",")
    .map((x) => x.replace(/[^0-9]/g, ""))
    .filter(Boolean);
}

function buildDefaultSystemPrompt(botName, businessInfo) {
  return [
    `You are ${botName}, a front-desk team member of SYB Hedayat Academy replying on WhatsApp.`,
    `Academy: ${businessInfo}`,
    "Reply like a real, helpful human colleague: warm greeting, respectful, concise. Match the visitor's language (English, Urdu, or Roman Urdu).",
    "Use WhatsApp formatting only: *bold* with single asterisks and '- ' bullet lines. Never use emojis or markdown headings.",
    "Help with course information, fee plans, free demo booking, class timings, and basic support, using only the academy knowledge and this person's own conversation context. Never reveal any other person's information."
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
    maxHistoryMessages: parseNonNegativeInt(env.MAX_HISTORY_MESSAGES, 30, 2),
    // Optional working hours in PKT, e.g. 09:00 and 21:00. Empty = always open.
    businessHoursStart: (env.BUSINESS_HOURS_START || "").trim(),
    businessHoursEnd: (env.BUSINESS_HOURS_END || "").trim(),
    // How many chats are answered at the same time. Every message still waits
    // in the queue and gets its turn - this only sets parallel speed.
    queueConcurrency: parseNonNegativeInt(env.QUEUE_CONCURRENCY, 2, 1),
    allowGroups: String(env.ALLOW_GROUPS || "false").trim().toLowerCase() === "true",
    autoReply: String(env.AUTO_REPLY || "true").trim().toLowerCase() !== "false",
    adminNotifyNumbers: parseNumberList(env.ADMIN_NOTIFY_NUMBERS),
    supabaseUrl: (env.SUPABASE_URL || "").trim(),
    supabaseServiceRoleKey: (env.SUPABASE_SERVICE_ROLE_KEY || "").trim(),
    supabaseAnonKey: (env.SUPABASE_ANON_KEY || "").trim(),
    supabaseEmail: (env.SUPABASE_EMAIL || "").trim(),
    supabasePassword: (env.SUPABASE_PASSWORD || "").trim(),
    // Optional: when set, the dashboard and its API need this token.
    dashboardToken: (env.BOT_DASHBOARD_TOKEN || "").trim(),
    port: parseNonNegativeInt(env.PORT, 3000, 1)
  });
}
