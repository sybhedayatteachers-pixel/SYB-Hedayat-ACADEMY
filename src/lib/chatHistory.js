import { genId } from './constants.js';

export const MAX_HISTORY_PER_ACCOUNT = 40;
export const MAX_STORED_REASONING = 6000;
// Bounds on the shared JSON document: the newest messages of a conversation
// are kept, older ones are dropped so chat history can never grow forever.
export const MAX_MESSAGES_PER_CONVERSATION = 300;
export const MAX_STORED_CONTENT = 20000;

const cleanText = (v, max) => {
  const s = String(v || '');
  return max && s.length > max ? `${s.slice(0, max)}…` : s;
};

export function conversationTitle(messages = []) {
  const first = messages.find((m) => m.role === 'user' && String(m.content || '').trim());
  const text = String(first?.content || 'New conversation').replace(/\s+/g, ' ').trim();
  return text.length > 64 ? `${text.slice(0, 64)}…` : text;
}

export function storedMessage(message = {}) {
  return {
    id: message.id || `MSG-${genId('M')}`,
    role: message.role === 'user' ? 'user' : 'assistant',
    content: cleanText(message.content, MAX_STORED_CONTENT),
    reasoning: cleanText(message.reasoning, MAX_STORED_REASONING),
    error: Boolean(message.error),
    elapsedMs: Number(message.elapsedMs) || null,
    thinkingMs: Number(message.thinkingMs) || null,
    ...(message.goalSummary ? { goalSummary: message.goalSummary } : {}),
    createdAt: message.createdAt || new Date().toISOString(),
  };
}

export function createConversation(owner, messages = []) {
  const now = new Date().toISOString();
  return {
    id: `CHAT-${genId('C')}`,
    ownerId: owner?.id || 'guest',
    ownerName: owner?.name || 'Guest',
    ownerEmail: owner?.email || '',
    title: conversationTitle(messages),
    createdAt: now,
    updatedAt: now,
    messages: messages.map(storedMessage),
  };
}

export function upsertConversation(conversations = [], conversation) {
  if (!conversation) return conversations;
  const next = {
    ...conversation,
    title: conversation.title || conversationTitle(conversation.messages),
    updatedAt: new Date().toISOString(),
  };
  const rest = (conversations || []).filter((c) => c.id !== next.id);
  const merged = [next, ...rest]
    .map((c) => ({
      ...c,
      messages: Array.isArray(c.messages)
        ? c.messages.slice(-MAX_MESSAGES_PER_CONVERSATION)
        : [],
    }))
    .sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));

  // Keep the newest conversations per account so shared state stays small.
  const kept = [];
  const counts = {};
  for (const conv of merged) {
    const owner = conv.ownerId || 'guest';
    counts[owner] = (counts[owner] || 0) + 1;
    if (counts[owner] <= MAX_HISTORY_PER_ACCOUNT) kept.push(conv);
  }
  return kept;
}

export function appendMessages(conversation, messages = []) {
  if (!conversation) return null;
  const nextMessages = [...(conversation.messages || [])];
  for (const message of messages) {
    if (!message) continue;
    const store = storedMessage(message);
    const existing = nextMessages.findIndex((m) => m.id === store.id);
    if (existing >= 0) nextMessages[existing] = store;
    else nextMessages.push(store);
  }
  return {
    ...conversation,
    messages: nextMessages.slice(-MAX_MESSAGES_PER_CONVERSATION),
    title: conversation.title || conversationTitle(nextMessages),
    updatedAt: new Date().toISOString(),
  };
}

export function visibleConversations(conversations = [], member, isAdmin = false) {
  const sorted = [...(conversations || [])].sort(
    (a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0)
  );
  if (isAdmin) return sorted;
  return sorted.filter((c) => (c.ownerId || 'guest') === (member?.id || 'guest'));
}

export function conversationToChat(conversation) {
  return (conversation?.messages || []).map((m) => ({
    ...m,
    pending: false,
  }));
}
