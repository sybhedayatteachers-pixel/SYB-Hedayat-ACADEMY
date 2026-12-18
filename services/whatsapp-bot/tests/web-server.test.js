import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "syb-bot-web-"));

const { createWhatsAppStore } = await import("../src/store.js");
const { createRuntimeSettings } = await import("../src/runtime-settings.js");
const { createBotState } = await import("../src/bot-state.js");
const { startWebServer } = await import("../src/web-server.js");

const silentLogger = { log() {}, error() {}, warn() {} };

function baseConfig(extra = {}) {
  return {
    botName: "SYB Test Bot",
    aiProvider: "zenmux",
    zenmuxModels: ["meta/muse-ember-1.1"],
    groqModel: "test",
    geminiModel: "test",
    allowGroups: false,
    replyDelayMs: 1500,
    queueConcurrency: 2,
    maxHistoryMessages: 30,
    dashboardToken: "",
    ...extra,
  };
}

async function boot(config, extra = {}) {
  const store = createWhatsAppStore(silentLogger);
  const runtimeSettings = createRuntimeSettings(store.DATA_DIR, silentLogger);
  const botState = createBotState();
  const academySync = {
    enabled: true,
    findPersonByPhone: async (phone) => (phone === "923001234567" ? { kind: "student", name: "Test Student" } : null),
  };
  const server = await startWebServer({
    port: 0,
    botState,
    config,
    store,
    academySync,
    runtimeSettings,
    ...extra,
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  return { server, base, store, runtimeSettings };
}

async function getJson(base, path, options) {
  const res = await fetch(`${base}${path}`, options);
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

test.after(() => {
  rmSync(process.env.DATA_DIR, { recursive: true, force: true });
});

test("status, pause/resume, person context and settings work over HTTP", async () => {
  const { server, base } = await boot(baseConfig());
  try {
    const status = await getJson(base, "/api/status");
    assert.equal(status.status, 200);
    assert.equal(status.body.settings.replyDelayMs, null);
    assert.equal(status.body.academySyncEnabled, true);
    assert.equal(status.body.config.botName, "SYB Test Bot");
    assert.equal(typeof status.body.queue, "object");

    const paused0 = await getJson(base, "/api/paused-chats");
    assert.deepEqual(paused0.body.chats, []);

    const pause = await getJson(base, "/api/pause", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jid: "923001234567", minutes: 30 }),
    });
    assert.equal(pause.body.ok, true);
    const paused1 = await getJson(base, "/api/paused-chats");
    assert.equal(paused1.body.chats.length, 1);

    const resume = await getJson(base, "/api/resume", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jid: "923001234567" }),
    });
    assert.equal(resume.body.resumed, true);

    const person = await getJson(base, "/api/person?phone=923001234567");
    assert.equal(person.body.person.kind, "student");
    const nobody = await getJson(base, "/api/person?phone=923009999999");
    assert.equal(nobody.body.person, null);

    const saved = await getJson(base, "/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ adminNotifyNumbers: ["923001234567"], replyDelayMs: 500 }),
    });
    assert.equal(saved.body.settings.replyDelayMs, 500);
    assert.deepEqual(saved.body.settings.adminNotifyNumbers, ["923001234567"]);

    const status2 = await getJson(base, "/api/status");
    assert.equal(status2.body.config.replyDelayMs, 500);
  } finally {
    server.close();
  }
});

test("an optional dashboard token protects the API", async () => {
  const { server, base } = await boot(baseConfig({ dashboardToken: "secret-token" }));
  try {
    const denied = await getJson(base, "/api/status");
    assert.equal(denied.status, 401);

    const allowed = await getJson(base, "/api/status?token=secret-token");
    assert.equal(allowed.status, 200);

    const health = await getJson(base, "/health");
    assert.equal(health.status, 200);
  } finally {
    server.close();
  }
});

test("avatar proxy streams the profile picture and falls back for missing ones", async () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
  const imageServer = http.createServer((req, res) => {
    res.writeHead(200, { "Content-Type": "image/png" });
    res.end(png);
  });
  await new Promise((resolve) => imageServer.listen(0, "127.0.0.1", resolve));
  const imageUrl = `http://127.0.0.1:${imageServer.address().port}/dp.png`;

  const { server, base } = await boot(baseConfig(), {
    onAvatar: async (jid) => (jid === "923001234567@s.whatsapp.net" ? imageUrl : ""),
  });
  try {
    const missingJid = await getJson(base, "/api/avatar");
    assert.equal(missingJid.status, 400);

    const noPicture = await getJson(base, "/api/avatar?jid=923009999999@s.whatsapp.net");
    assert.equal(noPicture.status, 404);

    const ok = await fetch(`${base}/api/avatar?jid=${encodeURIComponent("923001234567@s.whatsapp.net")}`);
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get("content-type"), "image/png");
    assert.deepEqual(Buffer.from(await ok.arrayBuffer()), png);
  } finally {
    server.close();
    imageServer.close();
  }
});
