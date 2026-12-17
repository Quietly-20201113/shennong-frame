import { ref, shallowRef } from 'vue';

export type BatchActionKey = number | string;

export interface BatchActionFailure<RecordType> {
  item: RecordType;
  reason: unknown;
}

export interface BatchActionSummary<RecordType, ResultType> {
  failures: Array<BatchActionFailure<RecordType>>;
  results: ResultType[];
  succeeded: RecordType[];
  total: number;
}

export interface BatchActionCoordinatorOptions<
  RecordType,
  KeyType extends BatchActionKey,
> {
  getKey: (item: RecordType) => KeyType;
}

function stableKey(value: BatchActionKey): string {
  return String(value);
}

export function useBatchActionCoordinator<
  RecordType,
  KeyType extends BatchActionKey = BatchActionKey,
>(config: BatchActionCoordinatorOptions<RecordType, KeyType>) {
  const isExecuting = ref(false);
  const selectedItems = shallowRef<RecordType[]>([]);
  const selectedKeys = ref<KeyType[]>([]);
  let activeExecution: Promise<BatchActionSummary<RecordType, unknown>> | null =
    null;

  function setSelection(keys: KeyType[], items: RecordType[]) {
    selectedKeys.value = [...keys];
    selectedItems.value = [...items];
  }

  function clearSelection() {
    selectedKeys.value = [];
    selectedItems.value = [];
  }

  function retainFailedSelection(
    failures: Array<BatchActionFailure<RecordType>>,
  ) {
    const failedKeys = new Set(
      failures.map(({ item }) => stableKey(config.getKey(item))),
    );
    selectedKeys.value = selectedKeys.value.filter((key) =>
      failedKeys.has(stableKey(key)),
    );
    selectedItems.value = selectedItems.value.filter((item) =>
      failedKeys.has(stableKey(config.getKey(item))),
    );
  }

  function execute<ResultType>(
    run: (item: RecordType, index: number) => Promise<ResultType>,
  ): Promise<BatchActionSummary<RecordType, ResultType>> {
    if (activeExecution) {
      return activeExecution as Promise<
        BatchActionSummary<RecordType, ResultType>
      >;
    }

    const items = [...selectedItems.value];
    if (items.length === 0) {
      return Promise.resolve({
        failures: [],
        results: [],
        succeeded: [],
        total: 0,
      });
    }

    isExecuting.value = true;
    const execution = Promise.allSettled(
      items.map((item, index) =>
        Promise.resolve().then(() => run(item, index)),
      ),
    )
      .then((settled) => {
        const failures: Array<BatchActionFailure<RecordType>> = [];
        const results: ResultType[] = [];
        const succeeded: RecordType[] = [];

        settled.forEach((result, index) => {
          const item = items[index];
          if (item === undefined) return;
          if (result.status === 'fulfilled') {
            results.push(result.value);
            succeeded.push(item);
          } else {
            failures.push({ item, reason: result.reason });
          }
        });

        if (failures.length === 0) clearSelection();
        else retainFailedSelection(failures);

        return { failures, results, succeeded, total: items.length };
      })
      .finally(() => {
        isExecuting.value = false;
        activeExecution = null;
      });

    activeExecution = execution;
    return execution;
  }

  return {
    clearSelection,
    execute,
    isExecuting,
    selectedItems,
    selectedKeys,
    setSelection,
  };
}
