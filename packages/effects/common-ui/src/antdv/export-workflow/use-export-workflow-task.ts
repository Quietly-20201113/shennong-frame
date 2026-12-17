import { onBeforeUnmount, onDeactivated, ref, shallowRef, watch } from 'vue';

import type {
  ShennongExportResult,
  ShennongExportRunner,
  ShennongExportStatus,
} from './types';

const MAX_PERCENT = 100;
const ELAPSED_INTERVAL_MS = 1000;
const COUNTER_KEYS = [
  'completedPages',
  'completedRecords',
  'generatedRows',
  'totalPages',
  'totalRecords',
] as const;
const STAGES = new Set(['prepare', 'read', 'write', 'finish']);
const COUNTER_PAIRS = [
  ['completedRecords', 'totalRecords'],
  ['completedPages', 'totalPages'],
] as const;

interface ExportWorkflowTaskOptions {
  complete: (result: ShennongExportResult) => void;
  fail: (error: unknown) => void;
  getRunner: () => ShennongExportRunner;
  trackElapsed: () => boolean;
}

export function useExportWorkflowTask(options: ExportWorkflowTaskOptions) {
  const errorMessage = ref('');
  const isRunning = ref(false);
  const hasCompleted = ref(false);
  const progress = ref<number | undefined>(0);
  const elapsedMs = ref(0);
  const status = shallowRef<ShennongExportStatus>({});
  let activeController: AbortController | undefined;
  let runVersion = 0;
  let startedAt = 0;
  let hasReportedProgress = false;
  let elapsedTimer: ReturnType<typeof setInterval> | undefined;

  function stopElapsedTimer() {
    if (elapsedTimer !== undefined) clearInterval(elapsedTimer);
    elapsedTimer = undefined;
  }

  function updateElapsed() {
    elapsedMs.value = Math.max(0, Date.now() - startedAt);
  }

  function resetTask() {
    runVersion += 1;
    activeController?.abort();
    activeController = undefined;
    stopElapsedTimer();
    isRunning.value = false;
    errorMessage.value = '';
    hasCompleted.value = false;
    progress.value = 0;
    hasReportedProgress = false;
    elapsedMs.value = 0;
    status.value = {};
  }

  function isCurrentRun(version: number, controller: AbortController) {
    return version === runVersion && activeController === controller && !controller.signal.aborted;
  }

  async function startTask(fieldKeys: string[]) {
    if (isRunning.value || !fieldKeys.length) return;
    resetTask();
    const controller = new AbortController();
    const currentVersion = ++runVersion;
    activeController = controller;
    startedAt = Date.now();
    isRunning.value = true;

    function reportProgress(percent: number) {
      if (!isCurrentRun(currentVersion, controller) || !Number.isFinite(percent)) return;
      hasReportedProgress = true;
      progress.value = Math.min(MAX_PERCENT, Math.max(0, Math.round(percent)));
    }

    function reportStatus(update: ShennongExportStatus) {
      if (!isCurrentRun(currentVersion, controller) || !update || typeof update !== 'object') return;
      if (!hasReportedProgress) progress.value = undefined;
      const next = { ...status.value };
      for (const key of COUNTER_KEYS) {
        if (!Object.hasOwn(update, key)) continue;
        const value = update[key];
        if (value === undefined) delete next[key];
        else if (Number.isSafeInteger(value) && value >= 0) next[key] = value;
      }
      if (Object.hasOwn(update, 'stage')) {
        if (update.stage === undefined) delete next.stage;
        else if (STAGES.has(update.stage)) next.stage = update.stage;
      }
      for (const [completedKey, totalKey] of COUNTER_PAIRS) {
        const completed = next[completedKey];
        const total = next[totalKey];
        if (completed === undefined || total === undefined || completed <= total) continue;
        // A conflicting report cannot replace the last consistent display snapshot.
        for (const key of [completedKey, totalKey]) {
          const previous = status.value[key];
          if (previous === undefined) delete next[key];
          else next[key] = previous;
        }
      }
      if (next.stage !== status.value.stage && !Number.isFinite(update.percent)) {
        progress.value = undefined;
        hasReportedProgress = false;
      }
      // Structured updates never infer an overall percentage from page or row counts.
      if (Object.hasOwn(update, 'percent')) {
        if (update.percent === undefined) progress.value = undefined;
        else reportProgress(update.percent);
      }
      status.value = next;
    }

    try {
      const result = await options.getRunner()({
        fieldKeys: [...fieldKeys],
        reportProgress,
        reportStatus,
        signal: controller.signal,
      });
      if (!isCurrentRun(currentVersion, controller)) return;
      options.complete(result);
      if (!isCurrentRun(currentVersion, controller)) return;
      progress.value = MAX_PERCENT;
      hasCompleted.value = true;
    } catch (error) {
      if (!isCurrentRun(currentVersion, controller)) return;
      errorMessage.value = error instanceof Error ? error.message : '导出失败，请重试';
      options.fail(error);
    } finally {
      if (isCurrentRun(currentVersion, controller)) {
        if (options.trackElapsed()) updateElapsed();
        stopElapsedTimer();
        activeController = undefined;
        isRunning.value = false;
      }
    }
  }

  watch([isRunning, options.trackElapsed], ([running, trackElapsed]) => {
    stopElapsedTimer();
    if (!running || !trackElapsed) return;
    updateElapsed();
    elapsedTimer = setInterval(updateElapsed, ELAPSED_INTERVAL_MS);
  });
  onDeactivated(resetTask);
  onBeforeUnmount(resetTask);

  return {
    elapsedMs,
    errorMessage,
    hasCompleted,
    isRunning,
    progress,
    resetTask,
    startTask,
    status,
  };
}
