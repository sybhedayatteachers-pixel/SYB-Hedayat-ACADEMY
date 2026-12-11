const DEFAULT_BASE_URL = 'https://zenmux.ai/api/v1';
const DEFAULT_MODELS = [
  'meta/muse-ember-1.1',
  'inclusionai/lingsante-3.1-air-vl',
  'z-ai/glm-4.7-flash-free',
  'z-ai/glm-4.6v-flash-free',
  'sapiens-ai/agnes-2.5-flash',
  'dots-studio/dots3-note-prev',
];

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function parseModelList(raw) {
  const parsed = String(raw || '')
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);
  return [...new Set(parsed.length ? parsed : DEFAULT_MODELS)];
}

export function resolveConfig(env = {}) {
  const key = String(env.ZENMUX_API_KEY || env.VITE_ZENMUX_API_KEY || '').trim();
  const baseUrl = String(env.ZENMUX_BASE_URL || env.VITE_ZENMUX_BASE_URL || DEFAULT_BASE_URL)
    .trim()
    .replace(/\/$/, '');
  const models = parseModelList(env.ZENMUX_MODELS || env.VITE_ZENMUX_MODELS || env.VITE_ZENMUX_MODEL);
  return { key, baseUrl, models };
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...CORS_HEADERS,
    },
  });
}

function formatUpstreamError(status, message) {
  const msg = String(message || '');
  if (status === 401 || status === 403 || /unauthor|invalid.*key|api.?key/i.test(msg)) {
    return 'Assistant service authentication failed. Please contact your administrator.';
  }
  if (status === 429 || /rate|quota|busy|访问量过大/i.test(msg)) {
    return 'The assistant is handling high demand right now. Please try again in a moment.';
  }
  if (status === 404 || /model/i.test(msg)) {
    return 'The assistant service is temporarily unavailable. Please try again shortly.';
  }
  if (/timeout|abort/i.test(msg)) {
    return 'The assistant took too long to respond. Please try again.';
  }
  return 'Could not reach the assistant right now. Please try again.';
}

function extractReasoningDetails(details) {
  if (!Array.isArray(details)) return '';
  return details
    .map((item) => {
      if (!item || typeof item !== 'object') return '';
      return item.text || item.summary || item.content || '';
    })
    .filter(Boolean)
    .join('');
}

function createThinkStreamParser(onReasoning, onContent) {
  let inThink = false;
  let closeTag = '</think>';
  let buffer = '';

  const openTags = ['<think>', '<thought>'];

  const emitChunk = (chunk, isReasoning) => {
    if (!chunk) return;
    if (isReasoning) onReasoning(chunk);
    else onContent(chunk);
  };

  return {
    push(text) {
      if (!text) return;
      buffer += text;

      while (buffer.length > 0) {
        if (!inThink) {
          let earliestIdx = -1;
          let matchedTag = '';
          for (const tag of openTags) {
            const idx = buffer.indexOf(tag);
            if (idx !== -1 && (earliestIdx === -1 || idx < earliestIdx)) {
              earliestIdx = idx;
              matchedTag = tag;
            }
          }

          if (earliestIdx !== -1) {
            emitChunk(buffer.slice(0, earliestIdx), false);
            buffer = buffer.slice(earliestIdx + matchedTag.length);
            inThink = true;
            closeTag = matchedTag === '<thought>' ? '</thought>' : '</think>';
            continue;
          }

          const lastLt = buffer.lastIndexOf('<');
          if (lastLt !== -1 && buffer.length - lastLt <= 10) {
            const tail = buffer.slice(lastLt);
            if (openTags.some((t) => t.startsWith(tail))) {
              emitChunk(buffer.slice(0, lastLt), false);
              buffer = tail;
              break;
            }
          }

          emitChunk(buffer, false);
          buffer = '';
        } else {
          const endIdx = buffer.indexOf(closeTag);
          if (endIdx !== -1) {
            emitChunk(buffer.slice(0, endIdx), true);
            buffer = buffer.slice(endIdx + closeTag.length);
            inThink = false;
            continue;
          }

          const lastLt = buffer.lastIndexOf('<');
          if (lastLt !== -1 && buffer.length - lastLt <= 10) {
            const tail = buffer.slice(lastLt);
            if (closeTag.startsWith(tail)) {
              emitChunk(buffer.slice(0, lastLt), true);
              buffer = tail;
              break;
            }
          }

          emitChunk(buffer, true);
          buffer = '';
        }
      }
    },
    flush() {
      if (!buffer) return;
      emitChunk(buffer, inThink);
      buffer = '';
    },
  };
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequestGet({ env }) {
  const { key, models } = resolveConfig(env);
  return jsonResponse({
    ok: true,
    configured: Boolean(key),
    modelCount: models.length,
    models,
    provider: 'ZenMux',
    runtime: 'cloudflare-pages-function',
  });
}

export async function onRequestPost({ request, env }) {
  const { key, baseUrl, models } = resolveConfig(env);
  if (!key) {
    return jsonResponse(
      {
        error: 'Assistant service is not configured yet.',
      },
      503
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  const messages = Array.isArray(body?.messages) ? body.messages : null;
  if (!messages || !messages.length) {
    return jsonResponse({ error: 'Provide a non-empty messages array.' }, 400);
  }

  const maxTokens = Math.min(Math.max(Number(body?.max_tokens) || 2000, 200), 4096);
  const temperature = typeof body?.temperature === 'number' ? body.temperature : 0.2;
  const preferredModel = typeof body?.model === 'string' ? body.model.trim() : '';
  const orderedModels =
    preferredModel && preferredModel !== 'auto'
      ? [preferredModel, ...models.filter((m) => m !== preferredModel)]
      : models;
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event, payload) => {
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`));
        } catch {
          // Stream closed by client
        }
      };

      let succeeded = false;
      let lastError = 'The assistant could not finish the reply. Please try again.';
      let authFailed = false;

      for (let idx = 0; idx < orderedModels.length; idx++) {
        if (request.signal?.aborted) break;
        const model = orderedModels[idx];
        send('status', {
          phase: idx === 0 ? 'connecting' : 'retrying',
          attempt: idx + 1,
        });
        send('meta', { model, attempt: idx + 1, total: orderedModels.length });

        const ctl = new AbortController();
        const onClientAbort = () => ctl.abort();
        request.signal?.addEventListener('abort', onClientAbort, { once: true });

        let timer;
        const arm = (ms) => {
          clearTimeout(timer);
          timer = setTimeout(() => ctl.abort(), ms);
        };

        let contentEmitted = false;
        let reasoningEmitted = false;

        const thinkParser = createThinkStreamParser(
          (rDelta) => {
            reasoningEmitted = true;
            send('reasoning', { delta: rDelta });
          },
          (cDelta) => {
            contentEmitted = true;
            send('content', { delta: cDelta });
          }
        );

        try {
          arm(35000);
          const upstream = await fetch(`${baseUrl}/chat/completions`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${key}`,
            },
            body: JSON.stringify({
              model,
              messages,
              max_tokens: maxTokens,
              temperature,
              stream: true,
            }),
            signal: ctl.signal,
          });

          if (!upstream.ok) {
            const errJson = await upstream.json().catch(() => ({}));
            const rawMsg = errJson?.error?.message || errJson?.message || `HTTP ${upstream.status}`;
            lastError = formatUpstreamError(upstream.status, rawMsg);
            if (upstream.status === 401 || upstream.status === 403) {
              authFailed = true;
              break;
            }
            continue;
          }

          if (!upstream.body) {
            lastError = 'The assistant did not receive a reply stream. Please try again.';
            continue;
          }

          const reader = upstream.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';

          const handleLine = (line) => {
            const trimmed = line.trim();
            if (!trimmed.startsWith('data:')) return;
            const raw = trimmed.slice(5).trim();
            if (!raw || raw === '[DONE]') return;
            let evt;
            try {
              evt = JSON.parse(raw);
            } catch {
              return;
            }
            const delta = evt?.choices?.[0]?.delta || {};
            const rDelta =
              delta.reasoning ||
              delta.reasoning_content ||
              extractReasoningDetails(delta.reasoning_details) ||
              '';
            if (rDelta) {
              reasoningEmitted = true;
              send('reasoning', { delta: rDelta });
            }
            if (delta.content) {
              thinkParser.push(delta.content);
            }
          };

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            arm(45000);
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';
            for (const line of lines) handleLine(line);
          }
          if (buffer) handleLine(buffer);
          thinkParser.flush();

          if (contentEmitted) {
            succeeded = true;
            send('done', { model });
            break;
          }

          lastError = reasoningEmitted
            ? 'The assistant could not finish the reply. Please try again.'
            : 'The assistant returned an empty reply. Please try again.';
        } catch (err) {
          if (request.signal?.aborted) break;
          thinkParser.flush();
          if (contentEmitted) {
            succeeded = true;
            send('done', { model, partial: true });
            break;
          }
          lastError =
            err?.name === 'AbortError'
              ? formatUpstreamError(408, 'timeout')
              : 'Could not reach the assistant right now. Please try again.';
        } finally {
          clearTimeout(timer);
          request.signal?.removeEventListener('abort', onClientAbort);
        }

        if (authFailed) break;
      }

      if (!succeeded && !request.signal?.aborted) {
        send('error', { message: lastError });
      }

      try {
        controller.close();
      } catch {
        // Already closed
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      ...CORS_HEADERS,
    },
  });
}
