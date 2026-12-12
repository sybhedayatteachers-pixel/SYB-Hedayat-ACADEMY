/**
 * Creates an in-memory per-chat conversation history store.
 * All returned arrays and updates are immutable copies capped at maxMessages.
 */
export function createMemoryStore(maxMessages = 10) {
  const limit = Math.max(2, maxMessages);
  const store = new Map();

  function getHistory(jid) {
    const existing = store.get(jid);
    if (!existing) return [];
    return existing.map((entry) => ({ ...entry }));
  }

  function appendExchange(jid, userText, assistantText) {
    const existing = store.get(jid) || [];
    const next = [
      ...existing,
      { role: "user", text: userText },
      { role: "assistant", text: assistantText }
    ].slice(-limit);
    store.set(jid, next);
  }

  function clear(jid) {
    if (jid === undefined) {
      store.clear();
      return;
    }
    store.delete(jid);
  }

  return {
    getHistory,
    appendExchange,
    clear
  };
}
