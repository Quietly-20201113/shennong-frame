<script setup lang="ts">
import type { ShennongFormGridProps } from './types';

import { computed, onActivated, onBeforeUnmount, onDeactivated, provide, ref, watch } from 'vue';
import { useResizeObserver } from '@vueuse/core';

import { DEFAULT_FORM_GRID, FORM_GRID_COLUMNS, resolveFormGridColumns } from './layout';

const props = withDefaults(defineProps<ShennongFormGridProps>(), { ...DEFAULT_FORM_GRID, resizeUpdateMode: 'sync' });
defineSlots<{ default: (props: { columns: number }) => unknown }>();
const container = ref<HTMLElement>();
const contentWidth = ref(0);
const columns = computed(() => resolveFormGridColumns(contentWidth.value, props));
provide(FORM_GRID_COLUMNS, columns);

let resizeObserver: ResizeObserver | undefined;
let pendingFrame: number | undefined;
let pendingWidth: number | undefined;
let pendingFrameWindow: Window | undefined;
let frameRevision = 0;
let isActive = true;
let isDisposed = false;

function cancelWidthUpdate() {
  frameRevision += 1;
  if (pendingFrame !== undefined) pendingFrameWindow?.cancelAnimationFrame(pendingFrame);
  pendingFrame = undefined; pendingWidth = undefined; pendingFrameWindow = undefined;
}

function restartObservation() {
  const target = container.value;
  if (!target || !resizeObserver) return;
  resizeObserver.unobserve(target);
  if (props.resizeUpdateMode !== 'frame' || isActive) resizeObserver.observe(target);
}

watch(container, () => { cancelWidthUpdate(); resizeObserver = undefined; }, { flush: 'sync' });
watch(() => props.resizeUpdateMode, () => { cancelWidthUpdate(); restartObservation(); });
onActivated(() => { isActive = true; if (props.resizeUpdateMode === 'frame') restartObservation(); });
onDeactivated(() => {
  isActive = false;
  if (props.resizeUpdateMode === 'frame') {
    cancelWidthUpdate();
    if (container.value) resizeObserver?.unobserve(container.value);
  }
});
onBeforeUnmount(() => { isDisposed = true; cancelWidthUpdate(); resizeObserver = undefined; });

// The observer belongs to this container and VueUse stops it with the component scope.
useResizeObserver(container, (entries, observer) => {
  const entry = entries[0];
  if (!entry) return;
  if (!isDisposed && entry.target === container.value) resizeObserver = observer;
  if (props.resizeUpdateMode !== 'frame') { contentWidth.value = entry.contentRect.width; return; }
  const target = container.value;
  if (isDisposed || !target || entry.target !== target) return;
  if (!isActive) { observer.unobserve(target); return; }
  pendingWidth = entry.contentRect.width;
  if (pendingWidth === contentWidth.value) { cancelWidthUpdate(); return; }
  if (pendingFrame !== undefined) return;
  const frameWindow = target.ownerDocument.defaultView;
  if (!frameWindow) { cancelWidthUpdate(); return; }
  const current = frameRevision;
  pendingFrameWindow = frameWindow;
  // A frame-mode measurement must not change the observed box during its notification cycle.
  pendingFrame = frameWindow.requestAnimationFrame(() => {
    if (current !== frameRevision) return;
    const width = pendingWidth;
    pendingFrame = undefined; pendingWidth = undefined; pendingFrameWindow = undefined;
    if (isDisposed || !isActive || container.value !== target || props.resizeUpdateMode !== 'frame' || width === undefined) return;
    contentWidth.value = width;
  });
});

const gridStyle = computed(() => ({
  columnGap: `${props.columnGap}px`,
  gridTemplateColumns: `repeat(${columns.value}, minmax(0, 1fr))`,
  rowGap: `${props.rowGap}px`,
}));
</script>

<template>
  <div ref="container" class="sn-form-grid" :style="gridStyle" :data-form-columns="columns">
    <slot :columns="columns" />
  </div>
</template>

<style scoped>
.sn-form-grid { display: grid; min-width: 0; width: 100%; }
.sn-form-grid > :deep(*) { min-width: 0; }
.sn-form-grid :deep(.ant-picker) { width: 100%; min-width: 0; max-width: 100%; }
.sn-form-grid :deep(.ant-form-item-label),
.sn-form-grid :deep(.ant-form-item-explain),
.sn-form-grid :deep(.ant-form-item-extra) { overflow-wrap: anywhere; white-space: normal; }
.sn-form-grid :deep(.ant-form-item-label > label) { height: auto; white-space: normal; }
</style>
