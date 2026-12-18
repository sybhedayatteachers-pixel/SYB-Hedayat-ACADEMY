// Self-test for the shared-document size bounds (chat history) and the size
// helpers used by the Settings sync card.
// Run: node scripts/chat-history-selftest.mjs
import assert from 'node:assert/strict';
import {
  appendMessages,
  createConversation,
  storedMessage,
  upsertConversation,
  MAX_MESSAGES_PER_CONVERSATION,
  MAX_STORED_CONTENT,
} from '../src/lib/chatHistory.js';
import { formatBytes, jsonByteSize } from '../src/lib/constants.js';

// Very long message content is truncated before it reaches the shared payload.
const long = storedMessage({ role: 'assistant', content: 'x'.repeat(MAX_STORED_CONTENT + 50) });
assert.equal(long.content.length, MAX_STORED_CONTENT + 1);
assert.ok(long.content.endsWith('…'));
console.log('ok - stored message content is capped');

// A conversation keeps only its newest messages.
let conversation = createConversation({ id: 'U1', name: 'Admin' }, [{ role: 'user', content: 'hi' }]);
for (let i = 0; i < MAX_MESSAGES_PER_CONVERSATION + 40; i += 1) {
  conversation = appendMessages(conversation, [
    { id: `M${i}`, role: 'user', content: `message ${i}` },
  ]);
}
assert.equal(conversation.messages.length, MAX_MESSAGES_PER_CONVERSATION);
assert.equal(
  conversation.messages.at(-1).content,
  `message ${MAX_MESSAGES_PER_CONVERSATION + 39}`
);
console.log('ok - a conversation keeps only its newest messages');

// Existing oversized conversations are trimmed on the next save too.
const legacy = {
  id: 'LEGACY',
  ownerId: 'U1',
  updatedAt: '2026-01-01T00:00:00.000Z',
  messages: Array.from({ length: MAX_MESSAGES_PER_CONVERSATION + 10 }, (_, i) => ({
    id: `L${i}`,
    role: 'user',
    content: 'old',
  })),
};
const kept = upsertConversation([legacy], conversation);
assert.ok(kept.every((c) => c.messages.length <= MAX_MESSAGES_PER_CONVERSATION));
assert.equal(kept.length, 2);
console.log('ok - legacy oversized conversations are trimmed on save');

// Size helpers shown in Settings.
assert.ok(jsonByteSize({ a: 1 }) > 0);
assert.equal(formatBytes(1024), '1.0 KB');
assert.equal(formatBytes(1024 * 1024), '1.00 MB');
console.log('ok - payload size helpers');

console.log('\nAll chat history checks passed');
