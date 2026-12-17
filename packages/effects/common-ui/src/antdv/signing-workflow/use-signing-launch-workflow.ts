import type {
  ShennongSigningStage,
  SigningLaunchWorkflowOptions,
} from './types';

import { ref } from 'vue';

export function normalizeShennongSigningRoles<
  Role extends { fieldPlacement: { key: string }; key: string; order: number },
>(roles: Role[]): Role[] {
  const roleKeys = new Set<string>();
  const fieldKeys = new Set<string>();
  const orders = new Set<number>();
  for (const role of roles) {
    if (roleKeys.has(role.key))
      throw new Error(`Duplicate signing role: ${role.key}`);
    if (fieldKeys.has(role.fieldPlacement.key)) {
      throw new Error(`Duplicate signing field: ${role.fieldPlacement.key}`);
    }
    if (orders.has(role.order))
      throw new Error(`Duplicate signing order: ${role.order}`);
    roleKeys.add(role.key);
    fieldKeys.add(role.fieldPlacement.key);
    orders.add(role.order);
  }
  return [...roles].sort((left, right) => left.order - right.order);
}

export function useShennongSigningLaunchWorkflow<Selection, Document, Result>(
  options: SigningLaunchWorkflowOptions<Selection, Document, Result>,
) {
  const error = ref<unknown>();
  const isRunning = ref(false);
  const stage = ref<ShennongSigningStage>('idle');
  let activeExecution: Promise<Result> | undefined;
  let revision = 0;

  function run(selection: Selection): Promise<Result> {
    if (activeExecution) return activeExecution;
    const currentRevision = ++revision;
    error.value = undefined;
    isRunning.value = true;
    stage.value = 'preparing';

    const execution = Promise.resolve(options.validate?.(selection))
      .then((validationMessage) => {
        if (validationMessage) throw new Error(validationMessage);
        return options.prepareDocuments(selection);
      })
      .then((documents) => {
        if (currentRevision === revision) stage.value = 'submitting';
        return options.submit({ documents, selection });
      })
      .then((result) => {
        if (currentRevision === revision) stage.value = 'success';
        return result;
      })
      .catch((caughtError) => {
        if (currentRevision === revision) {
          error.value = caughtError;
          stage.value = 'error';
        }
        throw caughtError;
      })
      .finally(() => {
        if (currentRevision === revision) isRunning.value = false;
        if (activeExecution === execution) activeExecution = undefined;
      });
    activeExecution = execution;
    return execution;
  }

  function reset() {
    revision += 1;
    activeExecution = undefined;
    error.value = undefined;
    isRunning.value = false;
    stage.value = 'idle';
  }

  return { error, isRunning, reset, run, stage };
}
