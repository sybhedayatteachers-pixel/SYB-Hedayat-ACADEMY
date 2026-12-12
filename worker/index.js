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


// Cloudflare answers requests whose Host is an IP with "error code: 1003".
// Surface that clearly instead of a bare 403.
async function explainUpstreamError(upstream, targetUrl) {
  if (!upstream || upstream.status !== 403) return null;
  let text = '';
  try { text = await upstream.clone().text(); } catch { text = ''; }
  if (!/1003/.test(text)) return null;
  return jsonError(
    `The WhatsApp service URL is misconfigured. "${targetUrl}" is being served by Cloudflare instead of your Oracle server (error 1003). Set WHATSAPP_BOT_URL / WHATSAPP_WEB_URL to the Oracle server address, or connect it through a Cloudflare Tunnel.`,
    502
  );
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
    const explained = await explainUpstreamError(upstream, targetUrl.toString());
    if (explained) return explained;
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
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();

    // Workers has no WebSocket constructor: upgrade an outbound fetch instead.
    const upstreamResponse = await fetch(upstreamUrl.toString(), {
      headers: { Upgrade: 'websocket' },
    });
    const upstream = upstreamResponse.webSocket;
    if (!upstream) {
      try { server.close(); } catch { /* ignore */ }
      return new Response('Upstream did not upgrade to WebSocket.', { status: 502 });
    }
    upstream.accept();
    upstream.addEventListener('message', (ev) => {
      try { server.send(ev.data); } catch { /* ignore */ }
    });
    upstream.addEventListener('close', () => { try { server.close(); } catch { /* ignore */ } });
    upstream.addEventListener('error', () => { try { server.close(); } catch { /* ignore */ } });
    server.addEventListener('message', (ev) => {
      try { upstream.send(ev.data); } catch { /* ignore */ }
    });
    server.addEventListener('close', () => { try { upstream.close(); } catch { /* ignore */ } });

    // Echo the requested subprotocol (noVNC asks for "binary") so the
    // browser accepts the upgraded connection.
    const requestedProtocol = request.headers.get('Sec-WebSocket-Protocol') || '';
    return new Response(null, {
      status: 101,
      webSocket: client,
      headers: requestedProtocol ? { 'Sec-WebSocket-Protocol': requestedProtocol } : undefined,
    });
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
    const explained = await explainUpstreamError(upstream, targetUrl.toString());
    if (explained) return explained;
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

    if (pathname === '/api/whatsapp-config') {
      return new Response(
        JSON.stringify({
          whatsappBotUrl: String(env.WHATSAPP_BOT_URL || DEFAULT_WHATSAPP_BOT_URL),
          whatsappWebUrl: String(env.WHATSAPP_WEB_URL || DEFAULT_WHATSAPP_WEB_URL),
        }),
        { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } }
      );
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
