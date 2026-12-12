import { onRequestGet, onRequestOptions, onRequestPost } from '../functions/api/ai.js';
import { onRequestPost as onInvitePost } from '../functions/api/invite.js';

const DEFAULT_WHATSAPP_BOT_URL = 'http://140.245.2.93:3000';

function jsonError(message, status = 502) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

async function proxyWhatsAppBot(request, env, pathname) {
  const targetBase = String(env.WHATSAPP_BOT_URL || DEFAULT_WHATSAPP_BOT_URL).trim().replace(/\/+$/, '');
  const subPath = pathname.replace(/^\/api\/whatsapp\/?/, '/');
  const targetUrl = new URL(subPath + new URL(request.url).search, targetBase);

  const headers = new Headers(request.headers);
  headers.delete('host');

  let body;
  if (!['GET', 'HEAD'].includes(request.method)) {
    body = await request.arrayBuffer();
  }

  let upstream;
  try {
    upstream = await fetch(targetUrl.toString(), {
      method: request.method,
      headers,
      body,
      redirect: 'manual',
    });
  } catch (err) {
    return jsonError(
      `Could not reach the WhatsApp bot service. Make sure the Oracle bot is running. (${err?.message || 'network error'})`,
      502
    );
  }

  const outHeaders = new Headers(upstream.headers);
  outHeaders.set('cache-control', 'no-store');
  // Avoid double-compression/confusion; let runtime handle it.
  outHeaders.delete('content-encoding');
  outHeaders.delete('content-length');
  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: outHeaders,
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;

    if (pathname === '/api/ai' || pathname === '/api/ai/') {
      if (request.method === 'OPTIONS') return onRequestOptions();
      if (request.method === 'GET') return onRequestGet({ request, env });
      if (request.method === 'POST') return onRequestPost({ request, env });
      return new Response(JSON.stringify({ error: 'Method not allowed.' }), {
        status: 405,
        headers: { 'content-type': 'application/json' },
      });
    }

    if (pathname === '/api/invite' || pathname === '/api/invite/') {
      if (request.method === 'POST') return onInvitePost({ request, env });
      return new Response(JSON.stringify({ error: 'Method not allowed.' }), {
        status: 405,
        headers: { 'content-type': 'application/json' },
      });
    }

    if (pathname === '/api/whatsapp' || pathname.startsWith('/api/whatsapp/')) {
      return proxyWhatsAppBot(request, env, pathname);
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response('Not found', { status: 404 });
  },
};
