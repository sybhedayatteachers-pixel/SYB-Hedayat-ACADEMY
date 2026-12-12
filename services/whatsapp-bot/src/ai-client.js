const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models";
const GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions";

async function readSafeError(response) {
  try {
    const text = await response.text();
    if (!text) return `HTTP ${response.status}`;
    const parsed = JSON.parse(text);
    return parsed?.error?.message || `HTTP ${response.status}`;
  } catch {
    return `HTTP ${response.status}`;
  }
}

function toOpenAiMessages(systemPrompt, history, userMessage) {
  return [
    { role: "system", content: systemPrompt },
    ...history.map((item) => ({
      role: item.role === "assistant" ? "assistant" : "user",
      content: item.text
    })),
    { role: "user", content: userMessage }
  ];
}

async function callOpenAiCompatible({ url, apiKey, model, messages, fetchImpl }) {
  const response = await fetchImpl(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      messages
    })
  });

  if (!response.ok) {
    const detail = await readSafeError(response);
    throw new Error(`HTTP ${response.status}: ${detail}`);
  }

  const data = await response.json();
  const reply = data?.choices?.[0]?.message?.content?.trim();

  if (!reply) {
    throw new Error("API returned an empty reply.");
  }

  return reply;
}

async function callZenMux({ config, history, userMessage, fetchImpl, logger = console }) {
  const url = `${config.zenmuxBaseUrl}/chat/completions`;
  const messages = toOpenAiMessages(config.systemPrompt, history, userMessage);
  const failures = [];

  for (const model of config.zenmuxModels) {
    try {
      return await callOpenAiCompatible({
        url,
        apiKey: config.zenmuxApiKey,
        model,
        messages,
        fetchImpl
      });
    } catch (err) {
      const reason = err?.message || "Unknown error";
      failures.push(`${model} (${reason})`);
      logger.warn(`[ZenMux] Model "${model}" failed (${reason}); trying next free model...`);
    }
  }

  throw new Error(`All ZenMux free models failed: ${failures.join("; ")}`);
}

async function callGemini({ config, history, userMessage, fetchImpl }) {
  const modelPath = encodeURIComponent(config.geminiModel);
  const url = `${GEMINI_BASE_URL}/${modelPath}:generateContent`;

  const contents = [
    ...history.map((item) => ({
      role: item.role === "assistant" ? "model" : "user",
      parts: [{ text: item.text }]
    })),
    {
      role: "user",
      parts: [{ text: userMessage }]
    }
  ];

  const response = await fetchImpl(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": config.geminiApiKey
    },
    body: JSON.stringify({
      system_instruction: {
        parts: [{ text: config.systemPrompt }]
      },
      contents
    })
  });

  if (!response.ok) {
    const detail = await readSafeError(response);
    throw new Error(`Gemini API request failed (${response.status}): ${detail}`);
  }

  const data = await response.json();
  const reply = data?.candidates?.[0]?.content?.parts
    ?.map((part) => part?.text ?? "")
    .join("")
    .trim();

  if (!reply) {
    throw new Error("Gemini API returned an empty reply.");
  }

  return reply;
}

async function callGroq({ config, history, userMessage, fetchImpl }) {
  const messages = toOpenAiMessages(config.systemPrompt, history, userMessage);
  try {
    return await callOpenAiCompatible({
      url: GROQ_CHAT_URL,
      apiKey: config.groqApiKey,
      model: config.groqModel,
      messages,
      fetchImpl
    });
  } catch (err) {
    throw new Error(`Groq API request failed (${err.message})`);
  }
}

/**
 * Generates an AI reply using the configured provider (ZenMux free chain, Gemini, or Groq).
 */
export async function generateAiReply({
  config,
  history = [],
  userMessage,
  fetchImpl = fetch,
  logger = console
}) {
  if (config.aiProvider === "zenmux") {
    return callZenMux({ config, history, userMessage, fetchImpl, logger });
  }
  if (config.aiProvider === "groq") {
    return callGroq({ config, history, userMessage, fetchImpl });
  }
  return callGemini({ config, history, userMessage, fetchImpl });
}
