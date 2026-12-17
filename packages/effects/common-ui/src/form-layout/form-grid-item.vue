<script setup lang="ts">
import type { ShennongFormGridItemProps } from './types';

import { computed, inject } from 'vue';
import { FORM_GRID_COLUMNS, resolveFormGridSpan } from './layout';

const props = withDefaults(defineProps<ShennongFormGridItemProps>(), { rowStart: false, span: 1 });
defineSlots<{ default: () => unknown }>();
const columns = inject(FORM_GRID_COLUMNS);
if (!columns) throw new Error('ShennongFormGridItem requires a ShennongFormGrid parent');
const itemStyle = computed(() => {
  const span = resolveFormGridSpan(props.span, columns.value);
  return { gridColumn: props.rowStart || props.span === 'full' ? `1 / span ${span}` : `span ${span}` };
});
</script>

<template><div class="sn-form-grid-item" :style="itemStyle"><slot /></div></template>

<style scoped>
.sn-form-grid-item { min-width: 0; }
</style>
