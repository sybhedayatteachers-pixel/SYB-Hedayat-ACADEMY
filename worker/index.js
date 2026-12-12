import { onRequestGet, onRequestOptions, onRequestPost } from '../functions/api/ai.js';
import { onRequestPost as onInvitePost } from '../functions/api/invite.js';
import { handleMembersRequest } from '../functions/api/members.js';
import { handleZoomRequest } from '../functions/api/zoom.js';

const DEFAULT_WHATSAPP_BOT_URL = 'http://140.245.2.93:3000';
const DEFAULT_WHATSAPP_WEB_URL = 'http://140.245.2.93:6080';

function jsonError(message, status = 502) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

function passthroughHeaders(upstream) {
  const out = new Headers(upstream.headers);
  out.set('cache-control', 'no-store');
  out.delete('content-encoding');
  out.delete('content-length');
  return out;
}

async function proxyWhatsAppBot(request, env, pathname) {
  const targetBase = String(env.WHATSAPP_BOT_URL || DEFAULT_WHATSAPP_BOT_URL).trim().replace(/\/+$/, '');
  const subPath = pathname.replace(/^\/api\/whatsapp\/?/, '/');
  const targetUrl = new URL(subPath + new URL(request.url).search, targetBase);

  const headers = new Headers(request.headers);
  headers.delete('host');
  const body = ['GET', 'HEAD'].includes(request.method) ? undefined : await request.arrayBuffer();

  try {
    const upstream = await fetch(targetUrl.toString(), {
      method: request.method,
      headers,
      body,
      redirect: 'manual',
    });
    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: passthroughHeaders(upstream),
    });
  } catch (err) {
    return jsonError(
      `Could not reach the WhatsApp bot service. Make sure the Oracle bot is running. (${err?.message || 'network error'})`,
      502
    );
  }
}

// Real WhatsApp Web runs in Chrome on the Oracle VM and is exposed via noVNC.
// This proxies the viewer assets (HTTP) and the VNC WebSocket through Pages.
async function proxyWhatsAppWeb(request, env, pathname) {
  const targetBase = String(env.WHATSAPP_WEB_URL || DEFAULT_WHATSAPP_WEB_URL).trim().replace(/\/+$/, '');
  const subPath = pathname.replace(/^\/api\/wa-web\/?/, '/');
  const requestUrl = new URL(request.url);

  if (request.headers.get('Upgrade') === 'websocket') {
    const upstreamUrl = new URL(subPath + requestUrl.search, targetBase);
    upstreamUrl.protocol = upstreamUrl.protocol === 'https:' ? 'wss:' : 'ws:';
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();

    const upstream = new WebSocket(upstreamUrl.toString());
    upstream.addEventListener('message', (ev) => {
      try { server.send(ev.data); } catch { /* ignore */ }
    });
    upstream.addEventListener('close', () => { try { server.close(); } catch { /* ignore */ } });
    upstream.addEventListener('error', () => { try { server.close(); } catch { /* ignore */ } });
    server.addEventListener('message', (ev) => {
      try { upstream.send(ev.data); } catch { /* ignore */ }
    });
    server.addEventListener('close', () => { try { upstream.close(); } catch { /* ignore */ } });

    return new Response(null, { status: 101, webSocket: client });
  }

  const targetUrl = new URL(subPath + requestUrl.search, targetBase);
  const headers = new Headers(request.headers);
  headers.delete('host');
  const body = ['GET', 'HEAD'].includes(request.method) ? undefined : await request.arrayBuffer();

  try {
    const upstream = await fetch(targetUrl.toString(), {
      method: request.method,
      headers,
      body,
      redirect: 'manual',
    });
    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: passthroughHeaders(upstream),
    });
  } catch (err) {
    return jsonError(
      `Could not reach WhatsApp Web on the Oracle server. (${err?.message || 'network error'})`,
      502
    );
  }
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

    if (pathname === '/api/members' || pathname === '/api/members/') {
      return handleMembersRequest({ request, env });
    }

    if (pathname === '/api/zoom' || pathname.startsWith('/api/zoom/')) {
      return handleZoomRequest({ request, env, pathname });
    }

    if (pathname === '/api/whatsapp' || pathname.startsWith('/api/whatsapp/')) {
      return proxyWhatsAppBot(request, env, pathname);
    }

    if (pathname === '/api/wa-web' || pathname.startsWith('/api/wa-web/')) {
      return proxyWhatsAppWeb(request, env, pathname);
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response('Not found', { status: 404 });
  },
};
