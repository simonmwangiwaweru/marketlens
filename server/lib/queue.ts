interface QueuedTask<T> {
  execute: () => Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

export class RequestQueue {
  private readonly maxConcurrency: number;
  private activeCount = 0;
  private readonly queue: QueuedTask<unknown>[] = [];

  constructor(maxConcurrency = 2) {
    this.maxConcurrency = Math.max(1, maxConcurrency);
  }

  enqueue<T>(execute: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.queue.push({
        execute,
        resolve: resolve as (value: unknown) => void,
        reject,
      });
      this.drain();
    });
  }

  getStats() {
    return {
      activeCount: this.activeCount,
      pendingCount: this.queue.length,
      maxConcurrency: this.maxConcurrency,
    };
  }

  private drain() {
    while (this.activeCount < this.maxConcurrency && this.queue.length > 0) {
      const next = this.queue.shift();
      if (!next) return;

      this.activeCount += 1;
      Promise.resolve()
        .then(() => next.execute())
        .then((result) => next.resolve(result))
        .catch((err) => next.reject(err))
        .finally(() => {
          this.activeCount -= 1;
          this.drain();
        });
    }
  }
}
