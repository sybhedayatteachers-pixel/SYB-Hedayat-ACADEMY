import test from "node:test";
import assert from "node:assert/strict";
import { createMessageQueue } from "../src/message-queue.js";
import {
  cleanReplyText,
  extractBookingBlock,
  looksLikeDemoConfirmation,
  redactSensitive,
  splitReplyMessages,
} from "../src/reply-format.js";
import { buildAssistantInstructions } from "../src/academy-knowledge.js";
import { businessHoursNote, isWithinBusinessHours } from "../src/business-hours.js";
import { statusLabel } from "../src/message-status.js";

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("queue answers every message in a burst, in order per chat", async () => {
  const queue = createMessageQueue({ concurrency: 2 });
  const completed = [];
  const perChatLast = new Map();
  let active = 0;
  let maxActive = 0;

  for (let i = 0; i < 100; i += 1) {
    const chat = `chat-${i % 5}`;
    queue.enqueue(chat, async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      // A chat's messages must run one at a time, in arrival order.
      await delay(1);
      completed.push(i);
      assert.ok(perChatLast.get(chat) === undefined || perChatLast.get(chat) < i);
      perChatLast.set(chat, i);
      active -= 1;
    });
  }

  const stats = await queue.onIdle();
  assert.equal(completed.length, 100, "no message may be skipped");
  assert.equal(stats.done, 100);
  assert.equal(stats.failed, 0);
  assert.ok(maxActive <= 2, "concurrency limit is respected");
  assert.equal(maxActive, 2, "two chats should be answered in parallel");
});

test("a busy chat does not block other chats", async () => {
  const queue = createMessageQueue({ concurrency: 2 });
  const order = [];
  let releaseFirst;
  const firstDone = new Promise((resolve) => {
    releaseFirst = resolve;
  });

  queue.enqueue("chat-a", async () => {
    order.push("a1");
    await firstDone;
  });
  queue.enqueue("chat-a", async () => order.push("a2"));
  queue.enqueue("chat-b", async () => order.push("b1"));

  await delay(5);
  // b1 must be answered while chat-a's first message is still running.
  assert.deepEqual(order, ["a1", "b1"]);
  releaseFirst();
  await queue.onIdle();
  assert.deepEqual(order, ["a1", "b1", "a2"]);
});

test("a failing message is reported and the queue continues", async () => {
  const failures = [];
  const queue = createMessageQueue({
    concurrency: 1,
    onError: (err) => failures.push(err.message),
  });
  let laterRan = false;
  queue.enqueue("chat-a", async () => {
    throw new Error("boom");
  });
  queue.enqueue("chat-a", async () => {
    laterRan = true;
  });
  const stats = await queue.onIdle();
  assert.equal(laterRan, true);
  assert.deepEqual(failures, ["boom"]);
  assert.equal(stats.failed, 1);
  assert.equal(stats.done, 1);
});

test("cleanReplyText removes emojis and markdown, keeps light WhatsApp formatting", () => {
  const raw = "## Welcome\n\n**Assalamu Alaikum** 🙂\n\n- Course one 🕌\n- `Fee` 3000";
  const clean = cleanReplyText(raw);
  assert.equal(clean, "Welcome\n\n*Assalamu Alaikum*\n\n- Course one\n- Fee 3000");
  assert.ok(!/[\u{1F000}-\u{1FAFF}]/u.test(clean));
});

test("statusLabel maps Baileys codes to inbox ticks", () => {
  assert.equal(statusLabel(undefined), "");
  assert.equal(statusLabel(0), "", "an errored message shows no tick upgrade");
  assert.equal(statusLabel(1), "", "pending is still the single tick");
  assert.equal(statusLabel(2), "sent");
  assert.equal(statusLabel(3), "delivered", "double tick once the phone receives it");
  assert.equal(statusLabel(4), "read", "blue double tick once it is read");
  assert.equal(statusLabel(5), "read", "played audio counts as read");
});

test("splitReplyMessages sends the intro as separate messages", () => {
  const raw = "Message one\n\n---\n\nMessage two\n---\nMessage three";
  assert.deepEqual(splitReplyMessages(raw), ["Message one", "Message two", "Message three"]);
  // A single reply is one message, and inline dashes never split it.
  assert.deepEqual(splitReplyMessages("Class is 3-4 days a week"), ["Class is 3-4 days a week"]);
  assert.deepEqual(splitReplyMessages("one --- two"), ["one --- two"]);
  assert.deepEqual(splitReplyMessages("---\n---"), []);
});

test("credentials are never sent to a WhatsApp chat", () => {
  assert.equal(redactSensitive("password: hunter2"), "password: [hidden]");
  assert.equal(redactSensitive("API key = abc123"), "API key = [hidden]");
  assert.equal(redactSensitive("Service Role: sb_secret_abcdefghijk"), "Service Role: [hidden]");
  assert.equal(redactSensitive("Your token is ready"), "Your token is ready");
  assert.equal(redactSensitive("admin@syb.com password: 123"), "[hidden - credentials are never shared on WhatsApp]");
  assert.equal(redactSensitive("Assalamu Alaikum, fee 3000 PKR hai"), "Assalamu Alaikum, fee 3000 PKR hai");
  assert.match(cleanReplyText("Login password: secret123"), /\[hidden\]/);
});

test("a demo confirmation without a booking block is detected", () => {
  assert.equal(looksLikeDemoConfirmation("Aapka demo 20 Dec ko 5 pm par book kar diya hai."), true);
  assert.equal(looksLikeDemoConfirmation("Demo confirm ho gaya, 2026-12-20 ko milte hain"), true);
  assert.equal(looksLikeDemoConfirmation("Demo ke liye 5 pm theek hai?"), false);
  assert.equal(looksLikeDemoConfirmation("Hamari demo class free hai."), false);
  assert.equal(looksLikeDemoConfirmation("Fee 3000 PKR hai"), false);
});

test("extractBookingBlock splits the visible reply and parses the booking", () => {
  const raw = 'Demo confirmed.\n```academy-booking\n{"name":"Ali","date":"2026-12-20","time":"17:00"}\n```';
  const { visible, booking } = extractBookingBlock(raw);
  assert.equal(visible, "Demo confirmed.");
  assert.equal(booking.name, "Ali");
  assert.equal(booking.date, "2026-12-20");
});

test("extractBookingBlock ignores a malformed block but keeps the reply", () => {
  const raw = "Demo confirmed.\n```academy-booking\n{not json}\n```";
  const { visible, booking } = extractBookingBlock(raw);
  assert.equal(booking, null);
  assert.equal(visible, "Demo confirmed.");
});

test("business hours use Pakistan time and support overnight ranges", () => {
  // 05:00 UTC = 10:00 PKT, 17:00 UTC = 22:00 PKT
  const morning = new Date("2026-12-18T05:00:00Z");
  const night = new Date("2026-12-18T17:00:00Z");

  assert.equal(isWithinBusinessHours(morning, "09:00", "21:00"), true);
  assert.equal(isWithinBusinessHours(night, "09:00", "21:00"), false);
  assert.equal(isWithinBusinessHours(night, "21:00", "09:00"), true);
  assert.equal(isWithinBusinessHours(morning, "21:00", "09:00"), false);
  // Unset hours never restrict anything.
  assert.equal(isWithinBusinessHours(night, "", ""), true);

  assert.equal(businessHoursNote("09:00", "21:00", morning), "");
  assert.match(businessHoursNote("09:00", "21:00", night), /outside the academy's working hours/);
});

test("assistant instructions cover language, teacher and privacy rules", () => {
  const prompt = buildAssistantInstructions();
  assert.match(prompt, /English, Roman Urdu, or Urdu/);
  assert.match(prompt, /classes are for students, not for teachers/);
  assert.match(prompt, /share their CV/);
  assert.match(prompt, /first demo class is free/i);
  assert.match(prompt, /NEVER use emojis/);
  assert.match(prompt, /Never mention or hint at how many students/);
  assert.match(prompt, /academy's WhatsApp assistant/);
  assert.match(prompt, /Never claim to be a specific named human being/);
  assert.match(prompt, /academy-booking/);
  assert.match(prompt, /CHAT HISTORY/);
});
