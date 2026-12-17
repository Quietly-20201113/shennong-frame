import type { PreviewDisposable, PreviewReadOperation } from './types';

export interface PreviewContext extends PreviewDisposable {
  readonly signal: AbortSignal;
  assertActive(): void;
  own(cleanup: () => void | Promise<void>): () => Promise<void>;
}

export function createPreviewAbortError() {
  return new DOMException('Document reading cancelled', 'AbortError');
}

export function createPreviewOperation<THandle extends PreviewDisposable>(
  signal: AbortSignal,
  read: (context: PreviewContext) => Promise<THandle>,
): PreviewReadOperation<THandle> {
  const controller = new AbortController();
  const owned = new Set<() => Promise<void>>();
  const pendingCleanups = new Set<Promise<void>>();
  let cleanupFailure: { error: unknown } | undefined;
  let finishRead!: () => void;
  const readFinished = new Promise<void>((resolve) => { finishRead = resolve; });
  let disposal: Promise<void> | undefined;
  function recordCleanupFailure(error: unknown) {
    cleanupFailure ??= { error };
  }
  function assertActive() {
    if (controller.signal.aborted || signal.aborted) throw createPreviewAbortError();
  }
  function own(cleanup: () => void | Promise<void>) {
    let released: Promise<void> | undefined;
    function release() {
      if (!released) {
        owned.delete(release);
        released = Promise.resolve().then(cleanup);
        // Observe without changing the release promise's rejection contract.
        const tracked = released.then(undefined, recordCleanupFailure);
        pendingCleanups.add(tracked);
        void tracked.then(() => pendingCleanups.delete(tracked));
      }
      return released;
    }
    owned.add(release);
    // A late resource remains owned by A, never by the next document's registry.
    if (controller.signal.aborted) {
      release();
    }
    return release;
  }
  function dispose() {
    if (!disposal) {
      controller.abort();
      signal.removeEventListener('abort', onAbort);
      disposal = (async () => {
        async function releaseOwned() {
          // A worker must stay alive until its task destruction/renderer settlement completes.
          for (const release of [...owned].reverse()) await release().then(undefined, recordCleanupFailure);
        }
        await releaseOwned();
        // Parsing may finish late; cancellation is not a claim of immediate CPU interruption.
        await readFinished;
        while (owned.size || pendingCleanups.size) {
          await releaseOwned();
          await Promise.all([...pendingCleanups]);
        }
        if (cleanupFailure) throw cleanupFailure.error;
      })();
    }
    return disposal;
  }
  function onAbort() {
    // Event dispatch cannot await; retain the failure in the same observable dispose promise.
    void dispose().then(undefined, recordCleanupFailure);
  }
  signal.addEventListener('abort', onAbort, { once: true });
  const context: PreviewContext = { signal: controller.signal, assertActive, own, dispose };
  const reading = Promise.resolve().then(async () => {
    try {
      assertActive();
      const handle = await read(context);
      assertActive();
      return handle;
    } finally {
      finishRead();
    }
  });
  const result = reading.catch(async (error: unknown) => {
    await dispose();
    throw error;
  });
  return { result, dispose };
}
