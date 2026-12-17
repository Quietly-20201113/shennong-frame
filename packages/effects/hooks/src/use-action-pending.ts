import { computed, getCurrentScope, onScopeDispose, shallowRef } from 'vue';

export interface ActionPendingContext {
  isCurrent: () => boolean;
}

export function useActionPending() {
  const pendingKeys = shallowRef(new Set<string>());
  const executions = new Map<string, Promise<unknown>>();
  let isDisposed = false;

  function isPending(key: string) {
    return pendingKeys.value.has(key);
  }

  function run<Result>(
    key: string,
    operation: (context: ActionPendingContext) => Promise<Result> | Result,
  ): Promise<Result | undefined> {
    if (isDisposed) return Promise.resolve(undefined);
    const pending = executions.get(key);
    if (pending) return pending as Promise<Result | undefined>;

    pendingKeys.value = new Set(pendingKeys.value).add(key);
    // Register before invoking user code, including synchronous reentry.
    const execution: Promise<Result | undefined> = Promise.resolve()
      .then(() => isDisposed ? undefined : operation({
        isCurrent: () => !isDisposed && executions.get(key) === execution,
      }))
      .finally(() => {
        if (executions.get(key) !== execution) return;
        executions.delete(key);
        const remainingKeys = new Set(pendingKeys.value);
        remainingKeys.delete(key);
        pendingKeys.value = remainingKeys;
      });
    executions.set(key, execution);
    return execution;
  }

  if (getCurrentScope()) onScopeDispose(() => {
    isDisposed = true;
    executions.clear();
    pendingKeys.value = new Set();
  });

  return { isPending, isRunning: computed(() => pendingKeys.value.size > 0), run };
}
