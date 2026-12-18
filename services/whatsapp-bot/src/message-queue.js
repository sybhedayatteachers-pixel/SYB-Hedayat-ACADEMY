/**
 * A fair FIFO work queue for incoming WhatsApp messages.
 *
 * Why: when many messages arrive together (for example 100 at once), every
 * single one must still get a reply. Tasks are never dropped:
 * - They run in arrival order, with a bounded number running at the same time.
 * - A chat never has two tasks running at once, so replies stay in order,
 *   but a chat with many queued messages never blocks other chats - the next
 *   chat's message is picked while the busy chat waits.
 * - A failing task is reported and the queue continues with the next one.
 */
export function createMessageQueue({ concurrency = 1, onError = () => {}, onStats = () => {} } = {}) {
  const limit = Math.max(1, Number(concurrency) || 1);
  /** @type {{key: string, task: () => any}[]} */
  const pending = [];
  const activeKeys = new Set();
  let active = 0;
  let done = 0;
  let failed = 0;
  let idleResolvers = [];

  function stats() {
    return { queued: pending.length, active, done, failed };
  }

  function emit() {
    try {
      onStats(stats());
    } catch {
      // Stats reporting must never break message handling.
    }
  }

  function settleIdle() {
    if (active || pending.length) return;
    const resolvers = idleResolvers;
    idleResolvers = [];
    for (const resolve of resolvers) resolve(stats());
  }

  function pump() {
    while (active < limit && pending.length) {
      // First waiting task whose chat is not already being answered.
      const index = pending.findIndex((item) => !activeKeys.has(item.key));
      if (index === -1) break;
      const [item] = pending.splice(index, 1);
      activeKeys.add(item.key);
      active += 1;
      Promise.resolve()
        .then(item.task)
        .then(
          () => {
            done += 1;
          },
          (err) => {
            failed += 1;
            try {
              onError(err, item);
            } catch {
              // Ignore reporter errors.
            }
          }
        )
        .finally(() => {
          active -= 1;
          activeKeys.delete(item.key);
          emit();
          pump();
          settleIdle();
        });
    }
    emit();
  }

  function enqueue(key, task) {
    if (typeof task !== "function") return stats();
    pending.push({ key: String(key || ""), task });
    emit();
    pump();
    return stats();
  }

  /** Resolves once every queued task has finished (used by tests and shutdown). */
  function onIdle() {
    if (!active && !pending.length) return Promise.resolve(stats());
    return new Promise((resolve) => idleResolvers.push(resolve));
  }

  return { enqueue, stats, onIdle };
}
