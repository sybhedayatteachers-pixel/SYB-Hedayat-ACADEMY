import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { onRequestGet, onRequestOptions, onRequestPost } from './functions/api/ai.js';
import { onRequestPost as onInvitePost } from './functions/api/invite.js';
import { handleMembersRequest } from './functions/api/members.js';
import { handleZoomRequest } from './functions/api/zoom.js';

function localAiProxyPlugin() {
  let envVars = {};
  return {
    name: 'local-ai-proxy',
    configResolved(config) {
      envVars = loadEnv(config.mode, config.root, '');
    },
    configureServer(server) {
      server.middlewares.use('/api/ai', async (req, res, next) => {
        try {
          const method = (req.method || 'GET').toUpperCase();
          const url = new URL(req.url || '/', 'http://localhost');
          const abortController = new AbortController();
          res.on('close', () => {
            if (!res.writableEnded) abortController.abort();
          });

          let response;
          if (method === 'OPTIONS') {
            response = await onRequestOptions();
          } else if (method === 'GET') {
            response = await onRequestGet({ env: envVars });
          } else if (method === 'POST') {
            const chunks = [];
            for await (const chunk of req) chunks.push(chunk);
            const rawBody = Buffer.concat(chunks).toString('utf8');
            const webReq = new Request(url.toString(), {
              method: 'POST',
              headers: { 'content-type': req.headers['content-type'] || 'application/json' },
              body: rawBody,
              signal: abortController.signal,
            });
            response = await onRequestPost({ request: webReq, env: envVars });
          } else {
            return next();
          }

          res.statusCode = response.status;
          response.headers.forEach((value, key) => {
            res.setHeader(key, value);
          });
          if (typeof res.flushHeaders === 'function') res.flushHeaders();

          if (!response.body) {
            res.end();
            return;
          }

          const reader = response.body.getReader();
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            res.write(Buffer.from(value));
          }
          res.end();
        } catch (err) {
          if (!res.headersSent) {
            res.statusCode = 500;
            res.setHeader('content-type', 'application/json');
            res.end(JSON.stringify({ error: err?.message || 'Local AI proxy error' }));
          } else {
            res.end();
          }
        }
      });
    },
  };
}

function localZoomProxyPlugin() {
  let envVars = {};
  return {
    name: 'local-zoom-proxy',
    configResolved(config) {
      envVars = loadEnv(config.mode, config.root, '');
    },
    configureServer(server) {
      server.middlewares.use('/api/zoom', async (req, res, next) => {
        try {
          const method = (req.method || 'GET').toUpperCase();
          const url = new URL(`/api/zoom${req.url || ''}`, 'http://localhost');
          const chunks = [];
          for await (const chunk of req) chunks.push(chunk);
          const body = chunks.length ? Buffer.concat(chunks) : undefined;
          const headers = { 'content-type': req.headers['content-type'] || 'application/json' };
          if (req.headers.authorization) headers.authorization = req.headers.authorization;

          const webReq = new Request(url.toString(), {
            method,
            headers,
            body: ['GET', 'HEAD'].includes(method) ? undefined : body,
          });
          const response = await handleZoomRequest({
            request: webReq,
            env: envVars,
            pathname: url.pathname,
          });

          res.statusCode = response.status;
          response.headers.forEach((value, key) => res.setHeader(key, value));
          if (!response.body) {
            res.end();
            return;
          }
          const reader = response.body.getReader();
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            res.write(Buffer.from(value));
          }
          res.end();
        } catch (err) {
          if (!res.headersSent) {
            res.statusCode = 500;
            res.setHeader('content-type', 'application/json');
            res.end(JSON.stringify({ ok: false, error: err?.message || 'Local Zoom proxy error' }));
          } else {
            res.end();
          }
        }
      });
    },
  };
}

function localStaffProxyPlugin() {
  let envVars = {};
  const forwardTo = async (req, res, handler, targetPath) => {
    try {
      const method = (req.method || 'GET').toUpperCase();
      const url = new URL(`${targetPath}${req.url || ''}`, 'http://localhost');
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = chunks.length ? Buffer.concat(chunks) : undefined;
      const headers = { 'content-type': req.headers['content-type'] || 'application/json' };
      if (req.headers.authorization) headers.authorization = req.headers.authorization;

      const webReq = new Request(url.toString(), {
        method,
        headers,
        body: ['GET', 'HEAD'].includes(method) ? undefined : body,
      });
      const response = await handler({ request: webReq, env: envVars });
      res.statusCode = response.status;
      response.headers.forEach((value, key) => res.setHeader(key, value));
      const text = await response.text();
      res.end(text);
    } catch (err) {
      if (!res.headersSent) {
        res.statusCode = 500;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ error: err?.message || 'Local staff access proxy error' }));
      } else {
        res.end();
      }
    }
  };

  return {
    name: 'local-staff-proxy',
    configResolved(config) {
      envVars = loadEnv(config.mode, config.root, '');
    },
    configureServer(server) {
      server.middlewares.use('/api/invite', (req, res) =>
        forwardTo(req, res, onInvitePost, '/api/invite')
      );
      server.middlewares.use('/api/members', (req, res) =>
        forwardTo(req, res, handleMembersRequest, '/api/members')
      );
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const whatsappBotTarget = env.WHATSAPP_BOT_PROXY_TARGET || 'http://140.245.2.93:3000';
  const whatsappWebTarget = env.WHATSAPP_WEB_PROXY_TARGET || 'http://140.245.2.93:6080';

  return {
    plugins: [react(), tailwindcss(), localAiProxyPlugin(), localZoomProxyPlugin(), localStaffProxyPlugin()],
    server: {
      proxy: {
        '/api/whatsapp': {
          target: whatsappBotTarget,
          changeOrigin: true,
          rewrite: (p) => p.replace(/^\/api\/whatsapp/, ''),
        },
        '/api/wa-web': {
          target: whatsappWebTarget,
          changeOrigin: true,
          ws: true,
          rewrite: (p) => p.replace(/^\/api\/wa-web/, ''),
        },
      },
    },
  };
});
