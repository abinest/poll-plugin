/**
 * Runs tasks for one key one after another, so data for a poll is published in revision order.
 * The host runs a single plugin worker, so an in-memory chain is enough.
 */
export function createKeyedQueue() {
  const tails = new Map<string, Promise<unknown>>();

  return function queued<T>(key: string, task: () => Promise<T>): Promise<T> {
    const run = (tails.get(key) ?? Promise.resolve()).then(task, task);
    const tail = run.catch(() => undefined);
    tails.set(key, tail);
    void tail.then(() => {
      if (tails.get(key) === tail) {
        tails.delete(key);
      }
    });
    return run;
  };
}
