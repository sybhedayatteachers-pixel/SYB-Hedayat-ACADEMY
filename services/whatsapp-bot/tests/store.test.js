import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "syb-bot-store-"));

const { createWhatsAppStore } = await import("../src/store.js");
const { createRuntimeSettings } = await import("../src/runtime-settings.js");

const JID = "923001234567@s.whatsapp.net";
const silentLogger = { log() {}, error() {}, warn() {} };

test.after(() => {
  rmSync(process.env.DATA_DIR, { recursive: true, force: true });
});

test("pausing a chat keeps the bot quiet there and survives a restart", () => {
  const store = createWhatsAppStore(silentLogger);
  assert.equal(store.isChatPaused(JID), false);

  const paused = store.pauseChat(JID, 30);
  assert.equal(paused.jid, JID);
  assert.ok(paused.until > Date.now());
  assert.equal(store.isChatPaused(JID), true);
  // The LID form of the same chat is paused too.
  assert.equal(store.isChatPaused("111222333@lid"), false);

  const list = store.listPausedChats();
  assert.equal(list.length, 1);
  assert.equal(list[0].jid, JID);

  // Save now and reload from disk: the pause must still be there.
  store.saveNow();
  const reloaded = createWhatsAppStore(silentLogger);
  assert.equal(reloaded.isChatPaused(JID), true);

  assert.equal(reloaded.resumeChat(JID), true);
  assert.equal(reloaded.isChatPaused(JID), false);
  assert.equal(reloaded.listPausedChats().length, 0);
});

test("an expired pause is cleaned up automatically", () => {
  const store = createWhatsAppStore(silentLogger);
  store.pauseChat(JID, 1);

  const realNow = Date.now;
  Date.now = () => realNow() + 2 * 60 * 1000;
  try {
    assert.equal(store.isChatPaused(JID), false);
    assert.equal(store.listPausedChats().length, 0);
  } finally {
    Date.now = realNow;
  }
});

test("runtime settings validate numbers and persist to disk", () => {
  const dir = mkdtempSync(join(tmpdir(), "syb-bot-settings-"));
  try {
    const settings = createRuntimeSettings(dir, silentLogger);
    assert.deepEqual(settings.get(), { adminNotifyNumbers: [], replyDelayMs: null });

    settings.update({ adminNotifyNumbers: ["92300 1234567", "bad", "923001234567"], replyDelayMs: 800 });
    assert.deepEqual(settings.get(), { adminNotifyNumbers: ["923001234567"], replyDelayMs: 800 });

    const reloaded = createRuntimeSettings(dir, silentLogger);
    assert.deepEqual(reloaded.get(), { adminNotifyNumbers: ["923001234567"], replyDelayMs: 800 });

    reloaded.update({ replyDelayMs: null });
    assert.equal(reloaded.get().replyDelayMs, null);

    // Out-of-range values fall back instead of breaking the bot.
    reloaded.update({ replyDelayMs: 999999 });
    assert.equal(reloaded.get().replyDelayMs, null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
