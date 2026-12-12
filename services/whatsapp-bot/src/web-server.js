import http from "node:http";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const publicDir = join(__dirname, "..", "public");

function readBody(req, limit = 1024 * 64) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) { req.destroy(); reject(new Error("Body too large")); return; }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store"
  });
  res.end(body);
}

function serveStatic(res, filePath, contentType) {
  try {
    const data = readFileSync(filePath);
    res.writeHead(200, {
      "Content-Type": contentType,
      "Content-Length": data.length,
      "Cache-Control": "no-cache"
    });
    res.end(data);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
  }
}

function normalizeJid(input) {
  const raw = String(input || "").trim();
  if (!raw) return "";
  if (raw.includes("@")) return raw;
  const digits = raw.replace(/[^0-9]/g, "");
  if (!digits) return "";
  return `${digits}@s.whatsapp.net`;
}

/**
 * Starts a small HTTP server that serves the dashboard UI and status API.
 * @param {{ port: number, botState: any, config: any, onLogout?: () => Promise<void>, onSend?: (payload: {number:string,message:string}) => Promise<any> }} options
 */
export function startWebServer({ port, botState, config, onLogout, onSend }) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

    // CORS for local dev convenience (harmless in prod behind same origin)
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    if (req.method === "OPTIONS") { res.writeHead(204); res.end(); return; }

    if (req.method === "GET" && url.pathname === "/api/status") {
      const snap = botState.snapshot();
      return sendJson(res, 200, {
        ...snap,
        config: {
          botName: config.botName,
          aiProvider: config.aiProvider,
          model: config.aiProvider === "zenmux"
            ? config.zenmuxModels[0]
            : (config.aiProvider === "groq" ? config.groqModel : config.geminiModel),
          allowGroups: config.allowGroups,
          replyDelayMs: config.replyDelayMs
        }
      });
    }

    if (req.method === "GET" && url.pathname === "/api/chats") {
      const chats = typeof botState.getChats === "function" ? botState.getChats() : [];
      return sendJson(res, 200, { ok: true, chats });
    }

    if (req.method === "GET" && url.pathname === "/api/messages") {
      const jid = String(url.searchParams.get("jid") || "").trim();
      if (!jid) return sendJson(res, 400, { ok: false, error: "jid is required" });
      const limit = Number(url.searchParams.get("limit") || 300);
      const messages = typeof botState.getMessages === "function" ? botState.getMessages(jid, limit) : [];
      return sendJson(res, 200, { ok: true, jid, messages });
    }

    if (req.method === "GET" && url.pathname === "/api/events") {
      // Server-Sent Events for live updates
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
        "Access-Control-Allow-Origin": "*"
      });
      res.write(`data: ${JSON.stringify(botState.snapshot())}\n\n`);
      const unsub = botState.subscribe((data) => {
        try { res.write(`data: ${JSON.stringify(data)}\n\n`); } catch { /* ignore */ }
      });
      const ping = setInterval(() => {
        try { res.write(": ping\n\n"); } catch { /* ignore */ }
      }, 20000);
      req.on("close", () => { clearInterval(ping); unsub(); });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/logout") {
      if (!onLogout) return sendJson(res, 400, { ok: false, error: "Logout not supported" });
      try {
        await onLogout();
        return sendJson(res, 200, { ok: true });
      } catch (err) {
        return sendJson(res, 500, { ok: false, error: err.message });
      }
    }

    if (req.method === "POST" && url.pathname === "/api/send") {
      if (!onSend) return sendJson(res, 400, { ok: false, error: "Send not supported" });
      try {
        const raw = await readBody(req);
        const body = raw ? JSON.parse(raw) : {};
        const number = normalizeJid(body.number || body.to || body.jid || "");
        const message = String(body.message || body.text || "").trim();
        if (!number) return sendJson(res, 400, { ok: false, error: "A valid phone number is required." });
        if (!message) return sendJson(res, 400, { ok: false, error: "A message is required." });
        const result = await onSend({ number, message });
        return sendJson(res, 200, { ok: true, result });
      } catch (err) {
        return sendJson(res, 500, { ok: false, error: err.message || "Failed to send message" });
      }
    }

    if (req.method === "GET" && url.pathname === "/health") {
      return sendJson(res, 200, { ok: true, status: botState.getStatus() });
    }

    // Static files
    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
      return serveStatic(res, join(publicDir, "index.html"), "text/html; charset=utf-8");
    }
    if (req.method === "GET" && url.pathname === "/styles.css") {
      return serveStatic(res, join(publicDir, "styles.css"), "text/css; charset=utf-8");
    }
    if (req.method === "GET" && url.pathname === "/app.js") {
      return serveStatic(res, join(publicDir, "app.js"), "text/javascript; charset=utf-8");
    }
    if (req.method === "GET" && url.pathname === "/favicon.ico") {
      res.writeHead(204); res.end(); return;
    }

    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
  });

  return new Promise((resolve, reject) => {
    server.on("error", reject);
    server.listen(port, () => {
      botState.addLog("info", `Web UI listening on http://localhost:${port}`);
      resolve(server);
    });
  });
}
