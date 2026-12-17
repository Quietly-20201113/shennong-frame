<script setup lang="ts">
import { computed, onBeforeUnmount, onDeactivated, ref, watch } from 'vue';

import { Alert, Button, Checkbox, Modal, Progress } from 'ant-design-vue';

import type {
  ShennongExportResult,
  ShennongExportStage,
  ShennongExportWorkflowProps,
} from './types';

import { downloadShennongExport } from './download';
import { resolveExportWorkflowLayout } from './export-workflow-layout';
import { useExportActionTheme } from './use-export-action-theme';
import { ExportWorkflowLeaveGuard } from './use-export-workflow-leave';
import { useExportWorkflowTask } from './use-export-workflow-task';

const props = withDefaults(defineProps<ShennongExportWorkflowProps>(), {
  defaultFileName: 'export.xlsx',
  title: '导出数据',
});

const emit = defineEmits<{
  completed: [result: ShennongExportResult];
  failed: [error: unknown];
  'update:open': [open: boolean];
}>();

const selectedKeys = ref<string[]>([]);
const actionTheme = useExportActionTheme();
const layout = computed(() => resolveExportWorkflowLayout(props.fields.length));
const isMinimized = ref(false);
const isLeaveConfirmationOpen = ref(false);
let pendingLeave: Promise<boolean> | undefined;
let resolvePendingLeave: ((leave: boolean) => void) | undefined;
const {
  elapsedMs,
  errorMessage,
  hasCompleted,
  isRunning,
  progress,
  resetTask,
  startTask,
  status,
} = useExportWorkflowTask({
  complete(result) {
    downloadShennongExport(result, props.defaultFileName);
    emit('completed', result);
  },
  fail(error) { emit('failed', error); },
  getRunner: () => props.run,
  trackElapsed: () => props.display?.elapsed === true,
});
const STAGE_LABELS: Record<ShennongExportStage, string> = {
  prepare: '准备导出',
  read: '读取并整理数据',
  write: '生成导出文件',
  finish: '完成文件整理',
};
const SECONDS_PER_MINUTE = 60;
const MILLISECONDS_PER_SECOND = 1000;
const CLOCK_SEGMENT_LENGTH = 2;
const statusLabel = computed(() => {
  if (hasCompleted.value) return '文件已生成，已发起下载';
  if (errorMessage.value) return '导出未完成';
  if (props.display?.stage && status.value.stage) return STAGE_LABELS[status.value.stage];
  return isRunning.value ? '正在导出，请稍候' : '准备导出';
});
const showsProgress = computed(() =>
  props.display?.percent !== false && progress.value !== undefined &&
  (isRunning.value || hasCompleted.value),
);
const visibleMetrics = computed(() => {
  const metrics: { key: string; label: string; value: string }[] = [];
  const { completedPages, completedRecords, generatedRows, totalPages, totalRecords } = status.value;
  function formatCount(value: number) { return value.toLocaleString('zh-CN'); }
  if (props.display?.records && completedRecords !== undefined) {
    metrics.push({
      key: 'records', label: '已读取记录',
      value: totalRecords === undefined ? `${formatCount(completedRecords)} 条` : `${formatCount(completedRecords)} / ${formatCount(totalRecords)} 条`,
    });
  }
  if (props.display?.pages && completedPages !== undefined) {
    metrics.push({
      key: 'pages', label: '已完成页数',
      value: totalPages === undefined ? `${formatCount(completedPages)} 页` : `${formatCount(completedPages)} / ${formatCount(totalPages)} 页`,
    });
  }
  if (props.display?.generatedRows && generatedRows !== undefined) {
    metrics.push({ key: 'rows', label: '已生成行数', value: `${formatCount(generatedRows)} 行` });
  }
  return metrics;
});
const elapsedLabel = computed(() => {
  const seconds = Math.floor(elapsedMs.value / MILLISECONDS_PER_SECOND);
  const minutes = Math.floor(seconds / SECONDS_PER_MINUTE);
  return `${String(minutes).padStart(CLOCK_SEGMENT_LENGTH, '0')}:${String(seconds % SECONDS_PER_MINUTE).padStart(CLOCK_SEGMENT_LENGTH, '0')}`;
});

const availableFields = computed(() =>
  props.fields.filter((field) => !field.disabled),
);
const canExport = computed(
  () => !isRunning.value && selectedKeys.value.length > 0,
);

function resolveDefaultKeys() {
  const explicitDefaults = availableFields.value
    .filter((field) => field.defaultSelected)
    .map((field) => field.key);
  return explicitDefaults.length
    ? explicitDefaults
    : availableFields.value.map((field) => field.key);
}

function resetState() {
  resetTask();
  settleLeave(false);
  isMinimized.value = false;
  selectedKeys.value = resolveDefaultKeys();
}

function toggleField(key: string, checked: boolean) {
  selectedKeys.value = checked
    ? [...new Set([...selectedKeys.value, key])]
    : selectedKeys.value.filter((item) => item !== key);
}

function closeWorkflow() {
  resetState();
  emit('update:open', false);
}

function startExport() {
  if (!canExport.value) return;
  void startTask(selectedKeys.value);
}

function minimizeWorkflow() {
  if (isRunning.value && props.display?.minimize) isMinimized.value = true;
}

function settleLeave(leave: boolean) {
  const resolve = resolvePendingLeave;
  resolvePendingLeave = undefined;
  pendingLeave = undefined;
  isLeaveConfirmationOpen.value = false;
  resolve?.(leave);
}

function requestLeave() {
  if (!isRunning.value) return true;
  if (!pendingLeave) {
    isLeaveConfirmationOpen.value = true;
    pendingLeave = new Promise<boolean>((resolve) => { resolvePendingLeave = resolve; });
  }
  return pendingLeave;
}

function confirmLeave() {
  settleLeave(true);
  closeWorkflow();
}

watch(() => props.open, resetState, { immediate: true });

watch(isRunning, (running) => {
  if (!running) settleLeave(hasCompleted.value || Boolean(errorMessage.value));
});
watch(() => props.display?.minimize, (enabled) => { if (!enabled) isMinimized.value = false; });
watch(() => props.display?.confirmLeave, (enabled) => { if (!enabled) settleLeave(false); });
onBeforeUnmount(() => settleLeave(false));
onDeactivated(resetState);
</script>

<template>
  <ExportWorkflowLeaveGuard
    v-if="open && display?.confirmLeave"
    :is-running="isRunning"
    :request-leave="requestLeave"
  />
  <section
    v-if="open && isMinimized"
    class="sn-export-workflow__strip"
    :style="actionTheme"
    :aria-label="`${title}进度`"
    :aria-busy="isRunning"
  >
    <div class="sn-export-workflow__strip-content">
      <strong>{{ title }}</strong>
      <span role="status">{{ statusLabel }}<template v-if="showsProgress"> · {{ progress }}%</template></span>
    </div>
    <div class="sn-export-workflow__actions">
      <Button class="sn-export-workflow__action" @click="isMinimized = false">展开查看</Button>
      <Button class="sn-export-workflow__action" @click="closeWorkflow">{{ isRunning ? '取消导出' : '关闭' }}</Button>
    </div>
  </section>
  <Modal
    wrap-class-name="sn-export-workflow-dialog sn-export-workflow-dialog--main"
    :style="actionTheme"
    :width="layout.width"
    :open="open && !isMinimized"
    :title="title"
    :confirm-loading="isRunning"
    :ok-button-props="{ disabled: !canExport }"
    ok-text="开始导出"
    cancel-text="取消"
    @ok="startExport"
    @cancel="closeWorkflow"
  >
    <div class="sn-export-workflow">
      <section v-if="isRunning || hasCompleted" class="sn-export-workflow__status sn-export-workflow__summary" aria-label="导出进度">
        <p class="sn-export-workflow__status-title" role="status">{{ statusLabel }}</p>
        <Progress v-if="showsProgress" :percent="progress" :status="hasCompleted ? 'success' : 'active'" />
      </section>
      <div v-if="errorMessage" class="sn-export-workflow__feedback">
        <Alert type="error" show-icon :message="errorMessage" />
        <Button class="sn-export-workflow__action" type="link" @click="startExport">重新导出</Button>
      </div>
      <div
        class="sn-export-workflow__scroll"
        role="region"
        aria-label="导出字段与详细进度"
        :aria-busy="isRunning"
        :tabindex="isRunning ? 0 : undefined"
      >
        <fieldset class="sn-export-workflow__fields" :style="layout.fieldColumns" :disabled="isRunning">
          <legend>选择导出字段</legend>
          <Checkbox
            v-for="field in fields"
            :key="field.key"
            class="sn-export-workflow__field"
            :checked="selectedKeys.includes(field.key)"
            :disabled="field.disabled || isRunning"
            @change="toggleField(field.key, Boolean($event.target.checked))"
          >
            {{ field.label }}
          </Checkbox>
        </fieldset>
        <section
          v-if="(isRunning || hasCompleted) && (visibleMetrics.length || display?.elapsed || isRunning && display?.minimize)"
          class="sn-export-workflow__status sn-export-workflow__details"
          aria-label="导出详细进度"
        >
          <dl v-if="visibleMetrics.length" class="sn-export-workflow__metrics">
            <div v-for="metric in visibleMetrics" :key="metric.key">
              <dt>{{ metric.label }}</dt><dd>{{ metric.value }}</dd>
            </div>
          </dl>
          <p v-if="display?.elapsed" class="sn-export-workflow__elapsed">已用时 {{ elapsedLabel }}</p>
          <p v-if="isRunning && display?.minimize" class="sn-export-workflow__hint">可收起后继续当前页面操作。</p>
        </section>
      </div>
    </div>
    <template #footer>
      <div class="sn-export-workflow__footer">
        <Button v-if="isRunning && display?.minimize" class="sn-export-workflow__action" @click="minimizeWorkflow">收起并继续</Button>
        <div class="sn-export-workflow__actions">
          <Button class="sn-export-workflow__action" @click="closeWorkflow">{{ isRunning ? '取消导出' : '取消' }}</Button>
          <Button v-if="!isRunning" class="sn-export-workflow__action sn-export-workflow__action--primary" type="primary" :disabled="!canExport" @click="startExport">开始导出</Button>
        </div>
      </div>
    </template>
  </Modal>
  <Modal
    v-if="isLeaveConfirmationOpen"
    wrap-class-name="sn-export-workflow-dialog"
    :style="actionTheme"
    :open="isLeaveConfirmationOpen"
    title="离开将中断导出"
    :closable="false"
    :mask-closable="false"
    ok-text="中断并离开"
    cancel-text="留在当前页面"
    @ok="confirmLeave"
    @cancel="settleLeave(false)"
  >
    <p>导出尚未完成。离开当前页面将中断本次导出，是否继续？</p>
    <template #footer>
      <div class="sn-export-workflow__actions">
        <Button class="sn-export-workflow__action" @click="settleLeave(false)">留在当前页面</Button>
        <Button class="sn-export-workflow__action sn-export-workflow__action--danger" danger @click="confirmLeave">中断并离开</Button>
      </div>
    </template>
  </Modal>
</template>

<style scoped>
.sn-export-workflow {
  display: flex;
  gap: 0.75rem;
  min-width: 0;
  min-height: 0;
  flex: 1 1 auto;
  flex-direction: column;
  color: inherit;
}

.sn-export-workflow fieldset {
  display: grid;
  min-width: 0;
  column-gap: 0.75rem;
  row-gap: 0.5rem;
  margin: 0;
  padding: 0;
  border: 0;
}

.sn-export-workflow legend {
  grid-column: 1 / -1;
  margin-bottom: 0.25rem;
  font-weight: 600;
}

.sn-export-workflow__field {
  display: flex;
  min-width: 0;
  min-height: 2.25rem;
  align-items: center;
  margin-inline-start: 0;
  overflow-wrap: anywhere;
}

.sn-export-workflow__status,
.sn-export-workflow__strip {
  min-width: 0;
  padding: 1rem;
  color: hsl(var(--foreground));
  background: hsl(var(--muted));
  border: 1px solid hsl(var(--border));
  border-radius: 0.5rem;
}

.sn-export-workflow__status-title {
  margin: 0 0 0.75rem;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.sn-export-workflow__metrics {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(10rem, 100%), 1fr));
  gap: 0.75rem;
  margin: 0.75rem 0 0;
}

.sn-export-workflow__metrics dt,
.sn-export-workflow__metrics dd {
  margin: 0;
  overflow-wrap: anywhere;
}

.sn-export-workflow__metrics dd {
  margin-top: 0.25rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.sn-export-workflow__elapsed,
.sn-export-workflow__hint {
  margin: 0.75rem 0 0;
  overflow-wrap: anywhere;
}

.sn-export-workflow__footer,
.sn-export-workflow__actions,
.sn-export-workflow__strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.sn-export-workflow__actions {
  margin-inline-start: auto;
  justify-content: flex-end;
}

.sn-export-workflow__action {
  min-height: 2.75rem;
  max-width: 100%;
  white-space: normal;
}

:is(.sn-export-workflow, .sn-export-workflow__footer, .sn-export-workflow__actions) .sn-export-workflow__action:not(:disabled),
:is(.sn-export-workflow, .sn-export-workflow__footer, .sn-export-workflow__actions) .sn-export-workflow__action:not(:disabled):is(:hover, :focus-visible) {
  color: var(--sn-export-action-text);
}

:is(.sn-export-workflow__footer, .sn-export-workflow__actions) .sn-export-workflow__action--primary:not(:disabled) {
  color: var(--sn-export-action-primary-text);
  background-color: var(--sn-export-action-primary-background);
  border-color: var(--sn-export-action-primary-background);
}

:is(.sn-export-workflow__footer, .sn-export-workflow__actions) .sn-export-workflow__action--primary:not(:disabled):is(:hover, :focus-visible) {
  color: var(--sn-export-action-primary-text);
  background-color: var(--sn-export-action-primary-hover-background);
  border-color: var(--sn-export-action-primary-hover-background);
}

.sn-export-workflow__actions .sn-export-workflow__action--danger:not(:disabled) {
  color: var(--sn-export-action-danger-text);
  border-color: var(--sn-export-action-danger-text);
}

.sn-export-workflow__actions .sn-export-workflow__action--danger:not(:disabled):is(:hover, :focus-visible) {
  color: var(--sn-export-action-danger-hover-text);
  border-color: var(--sn-export-action-danger-hover-text);
}

:is(.sn-export-workflow, .sn-export-workflow__footer, .sn-export-workflow__actions) .sn-export-workflow__action:not(:disabled):focus-visible {
  outline: 2px solid var(--sn-export-action-focus);
  outline-offset: 2px;
}

.sn-export-workflow__strip-content {
  display: grid;
  min-width: 0;
  gap: 0.25rem;
  overflow-wrap: anywhere;
}

@media (max-width: 575.98px), (pointer: coarse) {
  .sn-export-workflow__field {
    min-height: 2.75rem;
  }
}
</style>

<style src="./export-workflow-layout.css"></style>
