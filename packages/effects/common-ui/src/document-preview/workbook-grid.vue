<script setup lang="ts">
import type { ShennongDocumentPreviewLimits, ShennongDocumentPreviewSheet } from './types';

import { computed, ref, watch } from 'vue';
import { Button, Select } from 'ant-design-vue';

import { GRID_PAGE_COLUMNS, GRID_PAGE_ROWS } from './preview-contract';

const props = defineProps<{ sheets: readonly ShennongDocumentPreviewSheet[]; limits: Readonly<ShennongDocumentPreviewLimits> }>();
const sheetIndex = ref(0);
const rowPage = ref(0);
const columnPage = ref(0);
const sheet = computed(() => props.sheets[sheetIndex.value]);
const columnCount = computed(() => Math.max(0, ...sheet.value?.rows.map((row) => row.length) ?? []));
const columnSize = computed(() => Math.min(GRID_PAGE_COLUMNS, Math.floor(props.limits.maxMountedCells / 2) - 1));
const rowSize = computed(() => Math.min(GRID_PAGE_ROWS, Math.floor(props.limits.maxMountedCells / (columnSize.value + 1)) - 1));
const rowStart = computed(() => rowPage.value * rowSize.value);
const columnStart = computed(() => columnPage.value * columnSize.value);
const columns = computed(() => Array.from({ length: Math.min(columnSize.value, columnCount.value - columnStart.value) }, (_, index) => columnStart.value + index));
const rows = computed(() => sheet.value?.rows.slice(rowStart.value, rowStart.value + rowSize.value) ?? []);
const rowPages = computed(() => Math.max(1, Math.ceil((sheet.value?.rows.length ?? 0) / rowSize.value)));
const columnPages = computed(() => Math.max(1, Math.ceil(columnCount.value / columnSize.value)));
watch(() => props.sheets, () => { sheetIndex.value = 0; rowPage.value = 0; columnPage.value = 0; });
watch(sheetIndex, () => { rowPage.value = 0; columnPage.value = 0; });
</script>

<template>
  <div class="sn-document-preview__workbook">
    <div class="sn-document-preview__toolbar" aria-label="工作表与页码">
      <Select v-model:value="sheetIndex" aria-label="工作表" :options="sheets.map((item, index) => ({ value: index, label: item.name }))" class="sn-document-preview__sheet" />
      <div class="sn-document-preview__pager">
        <Button aria-label="上一行页" :disabled="rowPage === 0" @click="rowPage--">上一页</Button>
        <span>{{ rowPage + 1 }} / {{ rowPages }} 页</span>
        <Button aria-label="下一行页" :disabled="rowPage + 1 >= rowPages" @click="rowPage++">下一页</Button>
      </div>
      <div class="sn-document-preview__pager">
        <Button aria-label="上一列页" :disabled="columnPage === 0" @click="columnPage--">前列</Button>
        <span>第 {{ columnCount ? columnStart + 1 : 0 }}～{{ columnStart + columns.length }} 列</span>
        <Button aria-label="下一列页" :disabled="columnPage + 1 >= columnPages" @click="columnPage++">后列</Button>
      </div>
    </div>
    <p class="sn-document-preview__notice">仅显示单元格内容，不保留原表格格式；完整样式请下载查看。</p>
    <div class="sn-document-preview__viewport" tabindex="0" aria-label="工作表内容">
      <table>
        <thead><tr><th scope="col">行</th><th v-for="column in columns" :key="column" scope="col">{{ column + 1 }}</th></tr></thead>
        <tbody><tr v-for="(row, index) in rows" :key="rowStart + index"><th scope="row">{{ rowStart + index + 1 }}</th><td v-for="column in columns" :key="column">{{ row[column] ?? '' }}</td></tr></tbody>
      </table>
    </div>
  </div>
</template>
