import { onRequestGet, onRequestOptions, onRequestPost } from '../functions/api/ai.js';
import { onRequestPost as onInvitePost } from '../functions/api/invite.js';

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

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response('Not found', { status: 404 });
  },
};
