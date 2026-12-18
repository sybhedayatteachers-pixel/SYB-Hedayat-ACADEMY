import http from "node:http";
import net from "node:net";
import { readFileSync, existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, extname, join } from "node:path";
import QRCode from "qrcode";

const __dirname = dirname(fileURLToPath(import.meta.url));
const publicDir = join(__dirname, "..", "public");

const MAX_MEDIA_BODY = 25 * 1024 * 1024;

const MIME_BY_EXT = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ogg": "audio/ogg",
  ".m4a": "audio/mp4",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
  ".pdf": "application/pdf",
  ".bin": "application/octet-stream"
};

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

function parseDataUrl(dataUrl) {
  const m = String(dataUrl || "").match(/^data:([^;,]+)?(;base64)?,([\s\S]*)$/);
  if (!m) return null;
  const mimetype = m[1] || "application/octet-stream";
  const payload = m[3] || "";
  const buffer = m[2] ? Buffer.from(payload, "base64") : Buffer.from(decodeURIComponent(payload), "utf8");
  return { mimetype, buffer };
}

const WA_WEB_HOST = process.env.WA_WEB_HOST || "127.0.0.1";
const WA_WEB_PORT = Number(process.env.WA_WEB_PORT || 6080);

// Forwards the noVNC viewer (Chrome running WhatsApp Web on the VM) through the
// bot's own port so only one public port is ever needed.
function proxyToWaWeb(req, res) {
  const upstream = http.request(
    { host: WA_WEB_HOST, port: WA_WEB_PORT, path: req.url, method: req.method, headers: { ...req.headers, host: `${WA_WEB_HOST}:${WA_WEB_PORT}` } },
    (upRes) => {
      res.writeHead(upRes.statusCode || 502, upRes.headers);
      upRes.pipe(res);
    }
  );
  upstream.on("error", () => {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
  });
  req.pipe(upstream);
}

function proxyWaWebSocket(req, socket, head) {
  const upstream = net.connect(WA_WEB_PORT, WA_WEB_HOST, () => {
    upstream.write(`${req.method} ${req.url} HTTP/${req.httpVersion}\r\n`);
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      upstream.write(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}\r\n`);
    }
    upstream.write("\r\n");
    if (head && head.length) upstream.write(head);
    socket.pipe(upstream);
    upstream.pipe(socket);
  });
  upstream.on("error", () => socket.destroy());
  socket.on("error", () => upstream.destroy());
}

/**
 * Starts the HTTP server that serves the bot dashboard, the inbox API, and media.
 * @param {{ port: number, botState: any, config: any, store?: any, onLogout?: () => Promise<void>, onSend?: Function, onSendMedia?: Function, onMarkRead?: Function }} options
 */
export function startWebServer({ port, botState, config, store, academySync, runtimeSettings, onLogout, onSend, onSendMedia, onMarkRead, onRelink, onAutoReply, onAvatar }) {
  const dashboardToken = String(config.dashboardToken || "").trim();

  function isAuthorized(req, url) {
    if (!dashboardToken) return true;
    const header = String(req.headers["x-bot-token"] || "").trim();
    const given = header || String(url.searchParams.get("token") || "").trim();
    return given === dashboardToken;
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    // After a logout the session is gone: never serve stored chats/messages for it.
    const sessionLoggedOut = () => botState.getStatus?.() === "logged_out";

    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-bot-token");
    if (req.method === "OPTIONS") { res.writeHead(204); res.end(); return; }

    // Optional dashboard protection: when BOT_DASHBOARD_TOKEN is set, every
    // API call must carry it (the UI asks once and remembers it).
    if (url.pathname.startsWith("/api/") && url.pathname !== "/health" && !isAuthorized(req, url)) {
      return sendJson(res, 401, { ok: false, error: "Unauthorized. Enter the dashboard access token." });
    }

    if (req.method === "GET" && url.pathname === "/api/status") {
      const snap = botState.snapshot();
      let qrDataUrl = "";
      if (snap.qr) {
        try {
          qrDataUrl = await QRCode.toDataURL(snap.qr, { margin: 1, width: 280 });
        } catch {
          qrDataUrl = "";
        }
      }
      const settings = runtimeSettings?.get?.() || null;
      return sendJson(res, 200, {
        ...snap,
        qrDataUrl,
        store: store ? store.getCounts() : null,
        settings,
        academySyncEnabled: Boolean(academySync?.enabled),
        pausedChatCount: store?.listPausedChats?.().length || 0,
        config: {
          botName: config.botName,
          aiProvider: config.aiProvider,
          model: config.aiProvider === "zenmux"
            ? config.zenmuxModels[0]
            : (config.aiProvider === "groq" ? config.groqModel : config.geminiModel),
          allowGroups: config.allowGroups,
          replyDelayMs: settings?.replyDelayMs ?? config.replyDelayMs,
          envReplyDelayMs: config.replyDelayMs,
          queueConcurrency: config.queueConcurrency,
          adminNotifyNumbers: settings?.adminNotifyNumbers?.length
            ? settings.adminNotifyNumbers
            : config.adminNotifyNumbers,
          maxHistoryMessages: config.maxHistoryMessages,
          dashboardProtected: Boolean(dashboardToken)
        }
      });
    }

    if (req.method === "GET" && url.pathname === "/api/settings") {
      return sendJson(res, 200, { ok: true, settings: runtimeSettings?.get?.() || null });
    }

    if (req.method === "POST" && url.pathname === "/api/settings") {
      if (!runtimeSettings) return sendJson(res, 400, { ok: false, error: "Settings are not supported" });
      try {
        const raw = await readBody(req);
        const body = raw ? JSON.parse(raw) : {};
        const settings = runtimeSettings.update(body);
        botState.addLog("info", "Bot settings updated from the dashboard.");
        return sendJson(res, 200, { ok: true, settings });
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
      }
    }

    if (req.method === "GET" && url.pathname === "/api/paused-chats") {
      return sendJson(res, 200, { ok: true, chats: store?.listPausedChats?.() || [] });
    }

    if (req.method === "POST" && url.pathname === "/api/pause") {
      try {
        const raw = await readBody(req);
        const body = raw ? JSON.parse(raw) : {};
        const jid = normalizeJid(body.jid || body.number || "");
        if (!jid) return sendJson(res, 400, { ok: false, error: "A chat number is required." });
        const paused = store?.pauseChat?.(jid, body.minutes);
        if (!paused) return sendJson(res, 400, { ok: false, error: "Could not pause this chat." });
        botState.addLog("info", `Bot paused for ${paused.jid} until ${new Date(paused.until).toISOString()}`);
        return sendJson(res, 200, { ok: true, paused });
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
      }
    }

    if (req.method === "POST" && url.pathname === "/api/resume") {
      try {
        const raw = await readBody(req);
        const body = raw ? JSON.parse(raw) : {};
        const jid = normalizeJid(body.jid || body.number || "");
        if (!jid) return sendJson(res, 400, { ok: false, error: "A chat number is required." });
        const resumed = store?.resumeChat?.(jid) || false;
        if (resumed) botState.addLog("info", `Bot resumed for ${jid}`);
        return sendJson(res, 200, { ok: true, resumed });
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
      }
    }

    if (req.method === "GET" && url.pathname === "/api/person") {
      const phone = String(url.searchParams.get("phone") || "").replace(/[^0-9]/g, "");
      if (!phone) return sendJson(res, 400, { ok: false, error: "A phone number is required." });
      const person = academySync?.enabled ? await academySync.findPersonByPhone(phone) : null;
      return sendJson(res, 200, { ok: true, person });
    }

    // Profile picture proxy: the WhatsApp CDN URL is short-lived and needs the
    // session, so the bot resolves it and streams the image itself.
    if (req.method === "GET" && url.pathname === "/api/avatar") {
      const jid = String(url.searchParams.get("jid") || "").trim();
      if (!jid) return sendJson(res, 400, { ok: false, error: "jid is required" });
      if (!onAvatar) return sendJson(res, 404, { ok: false, error: "Profile pictures are not supported" });
      try {
        const pictureUrl = await onAvatar(jid);
        if (!pictureUrl) return sendJson(res, 404, { ok: false, error: "No profile picture" });
        const upstream = await fetch(pictureUrl, { signal: AbortSignal.timeout(8000) });
        if (!upstream.ok) return sendJson(res, 404, { ok: false, error: "Profile picture unavailable" });
        const data = Buffer.from(await upstream.arrayBuffer());
        res.writeHead(200, {
          "Content-Type": upstream.headers.get("content-type") || "image/jpeg",
          "Content-Length": data.length,
          "Cache-Control": "public, max-age=300"
        });
        return res.end(data);
      } catch (err) {
        return sendJson(res, 404, { ok: false, error: err.message || "Profile picture unavailable" });
      }
    }

    if (req.method === "GET" && url.pathname === "/api/chats") {
      const chats = store && !sessionLoggedOut() ? store.getChats() : [];
      return sendJson(res, 200, { ok: true, chats });
    }

    if (req.method === "GET" && url.pathname === "/api/messages") {
      const jid = String(url.searchParams.get("jid") || "").trim();
      if (!jid) return sendJson(res, 400, { ok: false, error: "jid is required" });
      const limit = Number(url.searchParams.get("limit") || 300);
      const messages = store && !sessionLoggedOut() ? store.getMessages(jid, limit) : [];
      return sendJson(res, 200, { ok: true, jid, messages });
    }

    if (req.method === "GET" && url.pathname === "/api/recent-messages") {
      const limit = Number(url.searchParams.get("limit") || 30);
      const messages = store && !sessionLoggedOut() ? store.getRecentMessages(limit) : [];
      return sendJson(res, 200, { ok: true, messages });
    }

    if (req.method === "GET" && url.pathname === "/api/pending-bookings") {
      const bookings = store ? store.listPendingBookings() : [];
      return sendJson(res, 200, { ok: true, bookings });
    }

    if (req.method === "POST" && url.pathname.startsWith("/api/pending-bookings/")) {
      const id = decodeURIComponent(url.pathname.slice("/api/pending-bookings/".length));
      const synced = store ? store.markBookingSynced(id) : false;
      return sendJson(res, synced ? 200 : 404, { ok: synced, synced });
    }

    if (req.method === "POST" && url.pathname === "/api/autoreply") {
      if (!onAutoReply) return sendJson(res, 400, { ok: false, error: "Auto-reply toggle not supported" });
      try {
        const raw = await readBody(req);
        const body = raw ? JSON.parse(raw) : {};
        const result = await onAutoReply(Boolean(body.enabled));
        return sendJson(res, 200, { ok: true, ...result });
      } catch (err) {
        return sendJson(res, 500, { ok: false, error: err.message });
      }
    }

    if (req.method === "POST" && url.pathname === "/api/read") {
      try {
        const raw = await readBody(req);
        const body = raw ? JSON.parse(raw) : {};
        const jid = normalizeJid(body.jid || body.number || "");
        if (!jid) return sendJson(res, 400, { ok: false, error: "jid is required" });
        if (onMarkRead) onMarkRead(jid);
        else store?.markRead(jid);
        return sendJson(res, 200, { ok: true });
      } catch (err) {
        return sendJson(res, 500, { ok: false, error: err.message });
      }
    }

    if (req.method === "GET" && url.pathname.startsWith("/api/media/")) {
      if (!store) return sendJson(res, 404, { ok: false, error: "No media store" });
      const name = decodeURIComponent(url.pathname.slice("/api/media/".length));
      const filePath = store.mediaPath(name);
      if (!name || !existsSync(filePath) || !statSync(filePath).isFile()) {
        return sendJson(res, 404, { ok: false, error: "Media not found" });
      }
      const mime = MIME_BY_EXT[extname(filePath).toLowerCase()] || "application/octet-stream";
      const data = readFileSync(filePath);
      res.writeHead(200, {
        "Content-Type": mime,
        "Content-Length": data.length,
        "Cache-Control": "private, max-age=86400"
      });
      return res.end(data);
    }

    if (req.method === "GET" && url.pathname === "/api/events") {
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
        // A team member replied by hand: let the bot stay quiet in this chat.
        const paused = store?.pauseChat?.(number, 30) || null;
        if (paused) botState.addLog("info", `Bot paused for ${paused.jid} for ${paused.minutes} minutes (manual reply).`);
        return sendJson(res, 200, { ok: true, result, paused });
      } catch (err) {
        return sendJson(res, 500, { ok: false, error: err.message || "Failed to send message" });
      }
    }

    if (req.method === "POST" && url.pathname === "/api/send-media") {
      if (!onSendMedia) return sendJson(res, 400, { ok: false, error: "Media send not supported" });
      try {
        const raw = await readBody(req, MAX_MEDIA_BODY);
        const body = raw ? JSON.parse(raw) : {};
        const number = normalizeJid(body.number || body.to || body.jid || "");
        const caption = String(body.caption || body.message || "").trim();
        const fileName = String(body.filename || body.fileName || "").trim();
        let parsed = null;
        if (body.dataUrl) parsed = parseDataUrl(body.dataUrl);
        else if (body.data) {
          parsed = {
            mimetype: body.mimetype || "application/octet-stream",
            buffer: Buffer.from(String(body.data), "base64")
          };
        }
        if (!number) return sendJson(res, 400, { ok: false, error: "A valid phone number is required." });
        if (!parsed?.buffer?.length) return sendJson(res, 400, { ok: false, error: "File data is required." });
        const result = await onSendMedia(number, {
          buffer: parsed.buffer,
          mimetype: body.mimetype || parsed.mimetype,
          fileName,
          caption
        });
        const paused = store?.pauseChat?.(number, 30) || null;
        if (paused) botState.addLog("info", `Bot paused for ${paused.jid} for ${paused.minutes} minutes (manual reply).`);
        return sendJson(res, 200, { ok: true, result, paused });
      } catch (err) {
        return sendJson(res, 500, { ok: false, error: err.message || "Failed to send media" });
      }
    }

    if (req.method === "POST" && url.pathname === "/api/relink") {
      if (!onRelink) return sendJson(res, 400, { ok: false, error: "Relink not supported" });
      try {
        const result = await onRelink();
        return sendJson(res, 200, { ok: true, result });
      } catch (err) {
        return sendJson(res, 500, { ok: false, error: err.message });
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

    if (req.method === "GET" || req.method === "HEAD") {
      return proxyToWaWeb(req, res);
    }

    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
  });

  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url || "/", "http://localhost");
    if (url.pathname.startsWith("/api/")) {
      socket.destroy();
      return;
    }
    proxyWaWebSocket(req, socket, head);
  });

  return new Promise((resolve, reject) => {
    server.on("error", reject);
    server.listen(port, () => {
      botState.addLog("info", `Web UI listening on http://localhost:${port}`);
      resolve(server);
    });
  });
}
