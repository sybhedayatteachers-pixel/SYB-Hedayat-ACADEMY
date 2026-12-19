/**
 * SYB WhatsApp Assistant dashboard.
 * Talks to the bot's own API (same origin) and stays live through /api/events.
 */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const API_BASE = (params.get("api") || window.BOT_API_BASE || "").replace(/\/+$/, "");
  const TOKEN_KEY = "syb_bot_dashboard_token";
  const THEME_KEY = "syb_bot_theme";

  function getToken() {
    try { return localStorage.getItem(TOKEN_KEY) || ""; } catch { return ""; }
  }
  function setToken(value) {
    try { value ? localStorage.setItem(TOKEN_KEY, value) : localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
  }
  function api(path) {
    const token = getToken();
    if (!token) return API_BASE + path;
    return API_BASE + path + (path.includes("?") ? "&" : "?") + "token=" + encodeURIComponent(token);
  }

  async function apiFetch(path, options = {}, retried = false) {
    const res = await fetch(api(path), options);
    if (res.status === 401 && !retried) {
      const entered = await openDialog({
        title: "Dashboard access",
        message: "This dashboard is protected. Enter the access token to continue.",
        confirmLabel: "Continue",
        withInput: true,
        inputPlaceholder: "Access token",
        tone: "info",
      });
      if (entered) {
        setToken(entered);
        return apiFetch(path, options, true);
      }
    }
    return res;
  }

  // ---------------- in-app dialogs ----------------
  // Native window.confirm/alert/prompt are blocked in embedded frames and
  // ignore the dashboard theme - use our own modal instead.
  function openDialog(options = {}) {
    const {
      title = "Are you sure?",
      message = "",
      confirmLabel = "Confirm",
      cancelLabel = "Cancel",
      tone = "default",
      withInput = false,
      inputValue = "",
      inputPlaceholder = "",
    } = options;
    return new Promise((resolve) => {
      const backdrop = document.createElement("div");
      backdrop.className = "dialog-backdrop";

      const dialog = document.createElement("div");
      dialog.className = "dialog";
      dialog.setAttribute("role", "dialog");
      dialog.setAttribute("aria-modal", "true");
      dialog.setAttribute("aria-label", title);

      const head = document.createElement("div");
      head.className = "dialog-head";
      const icon = document.createElement("span");
      icon.className = "dialog-icon " + tone;
      icon.setAttribute("aria-hidden", "true");
      const copy = document.createElement("div");
      copy.className = "dialog-copy";
      const titleEl = document.createElement("h3");
      titleEl.className = "dialog-title";
      titleEl.textContent = title;
      const msgEl = document.createElement("p");
      msgEl.className = "dialog-message";
      msgEl.textContent = message;
      copy.append(titleEl, msgEl);
      head.append(icon, copy);

      let inputEl = null;
      if (withInput) {
        inputEl = document.createElement("input");
        inputEl.className = "input dialog-input";
        inputEl.type = "text";
        inputEl.value = inputValue;
        inputEl.placeholder = inputPlaceholder;
        inputEl.setAttribute("aria-label", inputPlaceholder || title);
      }

      const actions = document.createElement("div");
      actions.className = "dialog-actions";
      let cancelBtn = null;
      if (cancelLabel !== null) {
        cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className = "btn dialog-cancel";
        cancelBtn.textContent = cancelLabel;
      }
      const confirmBtn = document.createElement("button");
      confirmBtn.type = "button";
      confirmBtn.className = "btn dialog-confirm " + (tone === "danger" ? "btn-danger-ghost" : "btn-primary");
      confirmBtn.textContent = confirmLabel;
      if (cancelBtn) actions.append(cancelBtn, confirmBtn);
      else actions.append(confirmBtn);

      dialog.append(head);
      if (inputEl) dialog.append(inputEl);
      dialog.append(actions);
      backdrop.append(dialog);
      document.body.append(backdrop);

      const close = (result) => {
        document.removeEventListener("keydown", onKey, true);
        backdrop.remove();
        document.body.classList.remove("dialog-open");
        resolve(result);
      };
      const cancel = () => close(withInput ? null : false);
      const confirm = () => close(withInput ? inputEl.value.trim() : true);
      const onKey = (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          cancel();
          return;
        }
        if (event.key === "Enter" && event.target !== confirmBtn && event.target !== cancelBtn) {
          event.preventDefault();
          confirm();
        }
      };

      backdrop.addEventListener("mousedown", (event) => {
        if (event.target === backdrop) cancel();
      });
      if (cancelBtn) cancelBtn.addEventListener("click", cancel);
      confirmBtn.addEventListener("click", confirm);
      document.addEventListener("keydown", onKey, true);
      document.body.classList.add("dialog-open");
      if (inputEl) {
        inputEl.focus();
        inputEl.select();
      } else {
        confirmBtn.focus();
      }
    });
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtTime(ts) {
    if (!ts) return "";
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return String(ts);
    return d.toLocaleString(undefined, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  }

  function jidLabel(jid) {
    return String(jid || "")
      .replace(/@s\.whatsapp\.net$/i, "")
      .replace(/@lid$/i, "")
      .replace(/@g\.us$/i, " (group)");
  }

  function renderInto(el, html) {
    if (!el) return;
    const top = el.scrollTop;
    el.innerHTML = html;
    el.scrollTop = top;
  }

  const state = {
    status: null,
    messages: [],
    bookings: [],
    paused: [],
    logsShown: [],
    filters: { dir: "All", chat: "All", query: "", logLevel: "All", logQuery: "" },
  };

  // ---------------- toasts ----------------
  function toast(text, kind = "ok") {
    const box = $("toasts");
    if (!box) return;
    const el = document.createElement("div");
    el.className = `toast ${kind}`;
    el.textContent = String(text || "");
    box.appendChild(el);
    setTimeout(() => {
      el.classList.add("out");
      setTimeout(() => el.remove(), 300);
    }, 3800);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast("Copied.");
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); toast("Copied."); } catch { toast("Could not copy.", "bad"); }
      ta.remove();
    }
  }

  function downloadText(name, text) {
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ---------------- status ----------------
  function statusLabel(status) {
    const map = {
      starting: "Starting...",
      connecting: "Connecting...",
      qr: "Scan QR code",
      connected: "Connected",
      disconnected: "Reconnecting",
      logged_out: "Logged out",
      error: "Error",
    };
    return map[status] || status || "Unknown";
  }

  function statusClass(status) {
    if (status === "connected") return "badge ok";
    if (status === "qr" || status === "disconnected") return "badge warn";
    if (status === "connecting" || status === "starting") return "badge info";
    return "badge bad";
  }

  function renderStatus(data) {
    const badge = $("statusBadge");
    badge.textContent = statusLabel(data.status);
    badge.className = statusClass(data.status);

    const qrBox = $("qrBox");
    const connected = data.status === "connected";
    if (connected) {
      qrBox.innerHTML = '<div class="qr-connected"><span class="dot ok"></span><b>WhatsApp is connected</b><span class="muted small">The assistant is running and replying.</span></div>';
      $("qrHint").textContent = "";
    } else if (data.status === "logged_out") {
      qrBox.innerHTML = '<div class="qr-placeholder"><b>Session logged out</b><br><span class="muted">Connect again to get a new QR code.</span></div>';
      $("qrHint").textContent = "";
    } else if (data.qrDataUrl) {
      qrBox.innerHTML = `<img class="qr-img" alt="WhatsApp QR code" src="${escapeHtml(data.qrDataUrl)}">`;
      $("qrHint").textContent = "WhatsApp Business → Linked Devices → Link a Device";
    } else {
      qrBox.innerHTML = '<div class="qr-placeholder">Waiting for QR code...<br><span class="muted">It appears here when WhatsApp needs linking.</span></div>';
      $("qrHint").textContent = "";
    }

    const actions = actionButtonsHtml(data);
    $("qrActions").innerHTML = actions;
    $("dangerActions").innerHTML = actions;

    const connectedAt = data.connectedAt ? `Connected since ${fmtTime(data.connectedAt)}` : "";
    const updated = data.updatedAt ? `Updated ${fmtTime(data.updatedAt)}` : "";
    $("meta").textContent = [connectedAt, updated].filter(Boolean).join(" · ");
  }

  function actionButtonsHtml(data) {
    const loggedOut = data.status === "logged_out";
    return [
      loggedOut
        ? '<button class="btn btn-primary" type="button" data-action="relink">Connect again</button>'
        : '<button class="btn btn-danger-ghost" type="button" data-action="logout">Log out session</button>',
      '<button class="btn" type="button" data-action="refresh">Refresh status</button>',
    ].join("");
  }

  function renderHealth(data) {
    const settings = data.settings || {};
    const numbers = (settings.adminNotifyNumbers && settings.adminNotifyNumbers.length)
      ? settings.adminNotifyNumbers
      : (data.config?.adminNotifyNumbers || []);
    const q = data.queue || {};
    const items = [
      { label: "WhatsApp", value: statusLabel(data.status), tone: data.status === "connected" ? "ok" : data.status === "qr" ? "warn" : "bad" },
      { label: "Academy data", value: data.academySyncEnabled ? "Connected" : "Not configured", tone: data.academySyncEnabled ? "ok" : "warn" },
      { label: "Admin alerts", value: numbers.length ? `${numbers.length} number${numbers.length === 1 ? "" : "s"}` : "Not set", tone: numbers.length ? "ok" : "warn" },
      { label: "AI service", value: `${data.config?.aiProvider || "-"} · ${data.config?.model || "-"}`, tone: "ok" },
      { label: "Queue", value: `${q.queued || 0} waiting · ${q.active || 0} answering`, tone: q.failed ? "warn" : "ok" },
      { label: "Auto reply", value: data.autoReplyEnabled === false ? "Paused" : "On", tone: data.autoReplyEnabled === false ? "warn" : "ok" },
    ];
    $("health").innerHTML = items.map((it) => (
      `<div class="health-row"><span class="dot ${it.tone}"></span><span class="health-label">${escapeHtml(it.label)}</span><span class="health-value">${escapeHtml(it.value)}</span></div>`
    )).join("");
  }

  function renderQueue(data) {
    const q = data.queue || {};
    $("queueQueued").textContent = q.queued ?? 0;
    $("queueActive").textContent = q.active ?? 0;
    $("queueDone").textContent = q.done ?? 0;
    $("queueFailed").textContent = q.failed ?? 0;
  }

  function renderPaused(list) {
    const box = $("paused");
    if (!list.length) {
      box.innerHTML = '<div class="muted small">No chat is paused. The bot answers every chat.</div>';
      return;
    }
    box.innerHTML = list.map((c) => (
      `<div class="paused-row">
        <div class="paused-who"><b>${escapeHtml(c.name || c.number || jidLabel(c.jid))}</b><span class="muted small">Bot quiet until ${escapeHtml(fmtTime(c.until))}</span></div>
        <button class="btn" type="button" data-action="resume" data-jid="${escapeHtml(c.jid)}">Resume bot</button>
      </div>`
    )).join("");
  }

  function kvRows(rows) {
    return rows.map(([k, v]) => `<div class="kv"><span class="k">${escapeHtml(k)}</span><span class="v">${escapeHtml(String(v ?? "-"))}</span></div>`).join("");
  }

  function renderConfig(data) {
    const cfg = data.config || {};
    const rows = [
      ["Bot name", cfg.botName],
      ["AI provider", cfg.aiProvider],
      ["Model", cfg.model],
      ["Reply delay", `${cfg.replyDelayMs ?? "-"} ms`],
      ["Queue at once", cfg.queueConcurrency ?? "-"],
      ["History messages", cfg.maxHistoryMessages ?? "-"],
      ["Group chats", cfg.allowGroups ? "Enabled" : "Off"],
      ["Dashboard protection", cfg.dashboardProtected ? "Token required" : "Open (set BOT_DASHBOARD_TOKEN)"],
    ];
    $("config").innerHTML = kvRows(rows.slice(0, 4));
    $("configReadOnly").innerHTML = kvRows(rows);
  }

  function renderSettings(data) {
    const on = data.autoReplyEnabled !== false;
    const badge = $("autoReplyBadge");
    badge.textContent = on ? "On" : "Paused";
    badge.className = on ? "badge ok" : "badge warn";
    $("autoReplyBtn").textContent = on ? "Pause auto-reply" : "Turn auto-reply on";

    const settings = data.settings || {};
    const numbersEl = $("notifyNumbers");
    const delayEl = $("replyDelay");
    if (document.activeElement !== numbersEl) numbersEl.value = (settings.adminNotifyNumbers || []).join(", ");
    if (document.activeElement !== delayEl) delayEl.value = settings.replyDelayMs == null ? "" : String(settings.replyDelayMs);
  }

  // ---------------- messages ----------------
  function allMessages() {
    if (state.messages.length) return state.messages;
    return (state.status?.recentMessages || []).slice().reverse();
  }

  function renderMessages() {
    const list = allMessages();
    const chatSelect = $("msgChat");
    const currentChat = chatSelect.value || "All";
    const chats = Array.from(new Set(list.map((m) => m.chatName || m.chatNumber || jidLabel(m.jid)).filter(Boolean)));
    chatSelect.innerHTML = '<option value="All">All chats</option>' + chats.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
    chatSelect.value = chats.includes(currentChat) ? currentChat : "All";

    const query = state.filters.query.toLowerCase();
    const shown = list.filter((m) => {
      const dir = m.direction || (m.fromMe ? "out" : "in");
      if (state.filters.dir !== "All" && dir !== state.filters.dir) return false;
      const chat = m.chatName || m.chatNumber || jidLabel(m.jid);
      if (state.filters.chat !== "All" && chat !== state.filters.chat) return false;
      if (query && !`${m.text || ""} ${chat} ${m.jid || ""}`.toLowerCase().includes(query)) return false;
      return true;
    });

    $("messageCount").textContent = `${shown.length} of ${list.length}`;
    renderInto($("messages"), shown.length
      ? shown.map((m) => {
        const dir = m.direction || (m.fromMe ? "out" : "in");
        return `<div class="msg ${dir}">
          <div class="msg-meta">
            <span class="pill ${dir}">${dir === "out" ? "OUT" : "IN"}</span>
            <span class="jid">${escapeHtml(m.chatName || m.chatNumber || jidLabel(m.jid) || "")}</span>
            <span class="time">${escapeHtml(fmtTime(m.ts))}</span>
          </div>
          <div class="msg-text">${escapeHtml(m.text || `[${m.type || "message"}]`)}</div>
        </div>`;
      }).join("")
      : '<div class="muted">No messages match.</div>');
  }

  // ---------------- bookings ----------------
  function bookingRow(label, value) {
    if (!value) return "";
    return `<div class="booking-row"><span class="k">${escapeHtml(label)}</span><span class="v">${escapeHtml(value)}</span></div>`;
  }

  function renderBookings() {
    const count = state.bookings.length;
    $("bookingCount").textContent = count;
    $("bookingCountPill").textContent = `${count} waiting`;
    renderInto($("bookings"), count
      ? state.bookings.map((b) => `<div class="booking">
          <div class="booking-head"><b>${escapeHtml(b.name || "Student")}</b><span class="pill soft">${escapeHtml(b.status || "pending")}</span></div>
          <div class="booking-rows">
            ${bookingRow("Course", b.course)}
            ${bookingRow("Date", [b.date, b.time && `${b.time} PKT`].filter(Boolean).join(" "))}
            ${bookingRow("Phone", b.whatsapp || b.contact)}
            ${bookingRow("Age", b.age)}
            ${bookingRow("Plan", b.plan)}
            ${bookingRow("Country", b.country)}
            ${bookingRow("Notes", b.notes)}
          </div>
          <button class="btn" type="button" data-action="copy-booking" data-id="${escapeHtml(b.id)}">Copy details</button>
        </div>`).join("")
      : '<div class="muted">No pending demo bookings. New WhatsApp bookings appear here.</div>');
  }

  // ---------------- logs ----------------
  function renderLogs() {
    const all = state.status?.logs || [];
    const query = state.filters.logQuery.toLowerCase();
    const list = all
      .filter((l) => {
        if (state.filters.logLevel !== "All" && String(l.level || "info") !== state.filters.logLevel) return false;
        if (query && !String(l.message || "").toLowerCase().includes(query)) return false;
        return true;
      })
      .slice()
      .reverse();
    state.logsShown = list;
    renderInto($("logs"), list.length
      ? list.map((l) => {
        const cls = l.level === "error" ? "log error" : l.level === "warn" ? "log warn" : "log";
        return `<div class="${cls}"><span class="log-time">${escapeHtml(fmtTime(l.ts))}</span><span class="log-msg">${escapeHtml(l.message)}</span></div>`;
      }).join("")
      : '<div class="muted">No logs match.</div>');
  }

  // ---------------- tabs / theme ----------------
  function setTab(name) {
    const known = Array.from(document.querySelectorAll(".tab")).some((b) => b.dataset.tab === name);
    const tab = known ? name : "overview";
    for (const btn of document.querySelectorAll(".tab")) {
      const active = btn.dataset.tab === tab;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    }
    for (const panel of document.querySelectorAll(".tab-panel")) {
      const active = panel.id === `tab-${tab}`;
      panel.classList.toggle("is-active", active);
      panel.hidden = !active;
    }
    if (location.hash !== `#${tab}`) history.replaceState(null, "", `#${tab}`);
  }

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem(THEME_KEY, theme); } catch { /* ignore */ }
  }

  function initTheme() {
    let saved = "";
    try { saved = localStorage.getItem(THEME_KEY) || ""; } catch { /* ignore */ }
    applyTheme(saved || "light");
  }

  // ---------------- actions ----------------
  async function postJson(path, body) {
    const res = await apiFetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body || {}),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.ok === false) throw new Error(json.error || `Request failed (${res.status})`);
    return json;
  }

  async function doLogout() {
    const ok = await openDialog({
      title: "Log out WhatsApp?",
      message: "You will need to scan a new QR code to connect again.",
      confirmLabel: "Log out",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await postJson("/api/logout");
      toast("WhatsApp session logged out.");
      await loadAll();
    } catch (e) { toast(e.message, "bad"); }
  }

  async function doRelink() {
    const ok = await openDialog({
      title: "Connect WhatsApp again?",
      message: "A new QR code will appear - scan it with WhatsApp → Linked Devices.",
      confirmLabel: "Connect again",
      tone: "warning",
    });
    if (!ok) return;
    try {
      await postJson("/api/relink");
      toast("New session started. Scan the QR code.");
      await loadAll();
    } catch (e) { toast(e.message, "bad"); }
  }

  async function toggleAutoReply() {
    const on = state.status?.autoReplyEnabled !== false;
    try {
      await postJson("/api/autoreply", { enabled: !on });
      toast(!on ? "Auto-reply is on." : "Auto-reply paused.");
      await loadAll();
    } catch (e) { toast(e.message, "bad"); }
  }

  async function saveSettings() {
    const numbers = $("notifyNumbers").value.split(",").map((n) => n.replace(/[^0-9]/g, "")).filter(Boolean);
    const delayRaw = $("replyDelay").value.trim();
    try {
      await postJson("/api/settings", {
        adminNotifyNumbers: numbers,
        replyDelayMs: delayRaw === "" ? null : Number(delayRaw),
      });
      toast("Settings saved.");
      await loadAll();
    } catch (e) { toast(e.message, "bad"); }
  }

  async function sendManual() {
    const number = $("sendNumber").value.replace(/[^0-9]/g, "");
    const message = $("sendText").value.trim();
    if (!number || !message) { toast("Enter a phone number and a message first.", "warn"); return; }
    const btn = $("sendBtn");
    btn.disabled = true;
    try {
      const json = await postJson("/api/send", { number, message });
      $("sendText").value = "";
      toast(json.paused ? `Message sent. Bot paused in that chat for ${json.paused.minutes} minutes.` : "Message sent.");
      await loadAll();
    } catch (e) { toast(e.message, "bad"); }
    finally { btn.disabled = false; }
  }

  async function resumeChat(jid) {
    try {
      await postJson("/api/resume", { jid });
      toast("Bot will answer this chat again.");
      await loadAll();
    } catch (e) { toast(e.message, "bad"); }
  }

  function copyBooking(id) {
    const b = state.bookings.find((x) => String(x.id) === String(id));
    if (!b) return;
    copyText([
      `Demo booking: ${b.name || ""}`,
      b.course ? `Course: ${b.course}` : "",
      b.date ? `Date: ${b.date}${b.time ? ` ${b.time} PKT` : ""}` : "",
      b.whatsapp || b.contact ? `WhatsApp: ${b.whatsapp || b.contact}` : "",
      b.age ? `Age: ${b.age}` : "",
      b.plan ? `Plan: ${b.plan}` : "",
      b.country ? `Country: ${b.country}` : "",
      b.notes ? `Notes: ${b.notes}` : "",
    ].filter(Boolean).join("\n"));
  }

  // ---------------- loading ----------------
  async function loadAll() {
    try {
      const res = await apiFetch("/api/status", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Could not load bot status (${res.status})`);
      state.status = data;
      renderStatus(data);
      renderHealth(data);
      renderQueue(data);
      renderConfig(data);
      renderSettings(data);
      renderMessages();
      renderLogs();
    } catch (e) {
      const badge = $("statusBadge");
      badge.textContent = "UI cannot reach bot";
      badge.className = "badge bad";
      $("meta").textContent = API_BASE ? `Cannot reach bot API at ${API_BASE}.` : "Is the bot server running?";
      return;
    }

    const [messages, bookings, paused] = await Promise.all([
      apiFetch("/api/recent-messages?limit=100", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      apiFetch("/api/pending-bookings", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      apiFetch("/api/paused-chats", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]);
    if (Array.isArray(messages?.messages)) state.messages = messages.messages;
    if (Array.isArray(bookings?.bookings)) state.bookings = bookings.bookings;
    if (Array.isArray(paused?.chats)) state.paused = paused.chats;
    renderMessages();
    renderBookings();
    renderPaused(state.paused);
  }

  function connectSSE() {
    if (!window.EventSource) return;
    try {
      const es = new EventSource(api("/api/events"));
      es.onmessage = (ev) => {
        try {
          const next = JSON.parse(ev.data);
          if (!next.qr) next.qrDataUrl = "";
          state.status = { ...(state.status || {}), ...next };
          renderStatus(state.status);
          renderQueue(state.status);
          renderHealth(state.status);
          renderLogs();
        } catch { /* ignore bad event */ }
      };
      es.onerror = () => {
        try { es.close(); } catch { /* ignore */ }
        setTimeout(connectSSE, 4000);
      };
    } catch { /* polling still works */ }
  }

  // ---------------- wiring ----------------
  initTheme();
  setTab((location.hash || "").replace(/^#/, "") || "overview");

  document.querySelectorAll(".tab").forEach((btn) => btn.addEventListener("click", () => setTab(btn.dataset.tab)));
  window.addEventListener("hashchange", () => setTab((location.hash || "").replace(/^#/, "") || "overview"));
  $("themeBtn").addEventListener("click", () => applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"));
  $("refreshBtn").addEventListener("click", () => loadAll());
  $("autoReplyBtn").addEventListener("click", toggleAutoReply);
  $("saveSettings").addEventListener("click", saveSettings);
  $("sendBtn").addEventListener("click", sendManual);
  $("sendText").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendManual(); }
  });
  $("msgSearch").addEventListener("input", (e) => { state.filters.query = e.target.value; renderMessages(); });
  $("msgDirection").addEventListener("change", (e) => { state.filters.dir = e.target.value; renderMessages(); });
  $("msgChat").addEventListener("change", (e) => { state.filters.chat = e.target.value; renderMessages(); });
  $("logSearch").addEventListener("input", (e) => { state.filters.logQuery = e.target.value; renderLogs(); });
  $("logLevel").addEventListener("change", (e) => { state.filters.logLevel = e.target.value; renderLogs(); });
  $("copyLogs").addEventListener("click", () => {
    const text = state.logsShown.map((l) => `[${l.level || "info"}] ${fmtTime(l.ts)} ${l.message}`).join("\n");
    if (text) copyText(text); else toast("No logs to copy.", "warn");
  });
  $("downloadLogs").addEventListener("click", () => {
    const text = state.logsShown.map((l) => `[${l.level || "info"}] ${l.ts || ""} ${l.message}`).join("\n");
    if (text) downloadText(`syb-whatsapp-logs-${new Date().toISOString().slice(0, 10)}.txt`, text);
    else toast("No logs to download.", "warn");
  });

  document.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === "logout") doLogout();
    else if (action === "relink") doRelink();
    else if (action === "refresh") loadAll();
    else if (action === "resume") resumeChat(btn.dataset.jid);
    else if (action === "copy-booking") copyBooking(btn.dataset.id);
  });

  loadAll();
  connectSSE();
  setInterval(() => { if (!document.hidden) loadAll(); }, 15000);
})();
