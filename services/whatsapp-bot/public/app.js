/**
 * WhatsApp AI Bot Dashboard - frontend
 * Polls /api/status and also listens to /api/events (SSE) for live updates.
 */
(function () {
  const $ = (id) => document.getElementById(id);
  const statusBadge = $("statusBadge");
  const qrBox = $("qrBox");
  const qrHint = $("qrHint");
  const logsEl = $("logs");
  const messagesEl = $("messages");
  const metaEl = $("meta");
  const configEl = $("config");
  const logoutBtn = $("logoutBtn");
  const refreshBtn = $("refreshBtn");

  // API base: same origin by default. For Cloudflare Pages hosting, set window.BOT_API_BASE
  // in public/config.js or via ?api=https://your-bot-host
  const params = new URLSearchParams(location.search);
  const API_BASE = (params.get("api") || window.BOT_API_BASE || "").replace(/\/+$/, "");
  function api(path) { return API_BASE + path; }

  let qrRendered = null;

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function statusLabel(status) {
    const map = {
      starting: "Starting...",
      connecting: "Connecting...",
      qr: "Scan QR Code",
      connected: "Connected",
      disconnected: "Disconnected (reconnecting)",
      logged_out: "Logged out",
      error: "Error"
    };
    return map[status] || status || "Unknown";
  }

  function statusClass(status) {
    if (status === "connected") return "badge ok";
    if (status === "qr") return "badge warn";
    if (status === "connecting" || status === "starting") return "badge info";
    if (status === "disconnected") return "badge warn";
    return "badge bad";
  }

  function renderQr(qr) {
    if (!qr) {
      qrRendered = null;
      qrBox.innerHTML = '<div class="qr-placeholder">No QR code right now.<br><span class="muted">When the bot needs linking, the QR will appear here.</span></div>';
      qrHint.textContent = "";
      return;
    }
    if (qrRendered === qr) return;
    qrRendered = qr;
    qrBox.innerHTML = "";
    try {
      // eslint-disable-next-line no-undef
      new QRCode(qrBox, {
        text: qr,
        width: 260,
        height: 260,
        correctLevel: QRCode.CorrectLevel.M
      });
      qrHint.textContent = "WhatsApp Business → Linked Devices → Link a Device";
    } catch (e) {
      qrBox.innerHTML = '<div class="qr-placeholder">QR render failed. Check console.</div>';
      console.error("QR render error", e);
    }
  }

  function renderLogs(logs) {
    if (!Array.isArray(logs) || logs.length === 0) {
      logsEl.innerHTML = '<div class="muted">No logs yet.</div>';
      return;
    }
    const items = logs.slice().reverse().map((l) => {
      const cls = l.level === "error" ? "log error" : "log";
      const time = (l.ts || "").replace("T", " ").replace("Z", " UTC");
      return `<div class="${cls}"><span class="log-time">${escapeHtml(time)}</span><span class="log-msg">${escapeHtml(l.message)}</span></div>`;
    });
    logsEl.innerHTML = items.join("");
  }

  function renderMessages(messages) {
    if (!Array.isArray(messages) || messages.length === 0) {
      messagesEl.innerHTML = '<div class="muted">No messages yet.</div>';
      return;
    }
    const items = messages.slice().reverse().map((m) => {
      const dir = m.direction === "out" ? "out" : "in";
      const dirLabel = dir === "out" ? "OUT" : "IN";
      const time = (m.ts || "").replace("T", " ").replace("Z", " UTC");
      return `<div class="msg ${dir}">
        <div class="msg-meta">
          <span class="pill ${dir}">${dirLabel}</span>
          <span class="jid">${escapeHtml(m.jid || "")}</span>
          <span class="time">${escapeHtml(time)}</span>
        </div>
        <div class="msg-text">${escapeHtml(m.text || "")}</div>
      </div>`;
    });
    messagesEl.innerHTML = items.join("");
  }

  function renderConfig(cfg) {
    if (!cfg) { configEl.innerHTML = ""; return; }
    configEl.innerHTML = `
      <div class="kv"><span class="k">Bot</span><span class="v">${escapeHtml(cfg.botName || "-")}</span></div>
      <div class="kv"><span class="k">Provider</span><span class="v">${escapeHtml(cfg.aiProvider || "-")}</span></div>
      <div class="kv"><span class="k">Model</span><span class="v mono">${escapeHtml(cfg.model || "-")}</span></div>
      <div class="kv"><span class="k">Reply delay</span><span class="v">${escapeHtml(String(cfg.replyDelayMs ?? "-"))} ms</span></div>
      <div class="kv"><span class="k">Groups</span><span class="v">${cfg.allowGroups ? "enabled" : "off"}</span></div>
    `;
  }

  function render(data) {
    if (!data) return;
    statusBadge.textContent = statusLabel(data.status);
    statusBadge.className = statusClass(data.status);
    renderQr(data.qr);
    renderLogs(data.logs || []);
    renderMessages(data.recentMessages || []);
    renderConfig(data.config);
    const connected = data.connectedAt ? `Connected since ${data.connectedAt.replace("T", " ").replace("Z", " UTC")}` : "";
    const updated = data.updatedAt ? `Updated ${data.updatedAt.replace("T", " ").replace("Z", " UTC")}` : "";
    metaEl.textContent = [connected, updated].filter(Boolean).join(" · ");
  }

  async function fetchStatus() {
    try {
      const res = await fetch(api("/api/status"), { cache: "no-store" });
      const data = await res.json();
      render(data);
    } catch (e) {
      statusBadge.textContent = "UI cannot reach bot";
      statusBadge.className = "badge bad";
      metaEl.textContent = API_BASE
        ? `Cannot reach bot API at ${API_BASE}. Make sure the bot server is running.`
        : "Is the bot server running?";
    }
  }

  function connectSSE() {
    if (!window.EventSource) return;
    try {
      const es = new EventSource(api("/api/events"));
      es.onmessage = (ev) => {
        try { render(JSON.parse(ev.data)); } catch { /* ignore */ }
      };
      es.onerror = () => {
        es.close();
        setTimeout(connectSSE, 3000);
      };
    } catch {
      // fall back to polling
    }
  }

  logoutBtn.addEventListener("click", async () => {
    if (!confirm("Log out the WhatsApp session? You will need to scan a new QR code.")) return;
    logoutBtn.disabled = true;
    try {
      const res = await fetch(api("/api/logout"), { method: "POST" });
      const data = await res.json();
      if (!data.ok) alert("Logout failed: " + (data.error || "unknown error"));
      await fetchStatus();
    } catch (e) {
      alert("Logout failed: " + e.message);
    } finally {
      logoutBtn.disabled = false;
    }
  });

  refreshBtn.addEventListener("click", fetchStatus);

  fetchStatus();
  connectSSE();
  setInterval(fetchStatus, 10000);
})();
