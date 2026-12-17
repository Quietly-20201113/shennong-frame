<script setup lang="ts">
import type {
  ShennongReadonlyDetailCellSlotProps,
  ShennongReadonlyDetailColumn,
  ShennongReadonlyDetailEmits,
  ShennongReadonlyDetailField,
  ShennongReadonlyDetailFieldSlotProps,
  ShennongReadonlyDetailProps,
  ShennongReadonlyDetailRow,
  ShennongReadonlyDetailSection,
  ShennongReadonlyDetailSectionFooterSlotProps,
  ShennongReadonlyDetailSlots,
  ShennongReadonlyDetailValue,
} from '@shennong/common-ui/antdv';

import { computed, ref } from 'vue';

import { ShennongReadonlyDetail } from '@shennong/common-ui/antdv';

const isNarrow = ref(false);
const isLoading = ref(false);
const detailError = ref('');
const recordKey = ref(1);
const retryCount = ref(0);
const value: ShennongReadonlyDetailValue = 0;
const field: ShennongReadonlyDetailField = {
  key: 'zero',
  label: '零值',
  value,
  span: 2,
};
const columns: readonly ShennongReadonlyDetailColumn[] = [
  { key: 'name', title: '名称', width: 240 },
  { key: 'amount', title: '数量', width: 240 },
  { key: 'note', title: '说明', width: 360 },
];
const rows: readonly ShennongReadonlyDetailRow[] = Array.from(
  { length: 23 },
  (_, index) => ({
    key: index,
    cells: {
      name: `明细-${index + 1}`,
      amount: index,
      note: `分录原文-${index + 1}`,
    },
  }),
);
const sections = computed<readonly ShennongReadonlyDetailSection[]>(() => [
  {
    kind: 'fields',
    key: 'main',
    title: `记录-${recordKey.value}`,
    fields: [
      field,
      { key: 'empty', label: '空串', value: '' },
      {
        key: 'notes',
        label: '多行说明',
        value: '第一行\n第二行\n' + '可读长文本'.repeat(30),
        span: 'full',
        display: 'multiline',
      },
      ...Array.from({ length: 12 }, (_, index) => ({
        key: `field-${index}`,
        label: `字段-${index}`,
        value: `内容-${index}`,
      })),
    ],
  },
  {
    kind: 'table',
    key: 'entries',
    title: '明细',
    columns,
    rows,
    pagination: { pageSize: 5, showSizeChanger: true },
  },
]);
const propsContract: ShennongReadonlyDetailProps = {
  recordKey: 1,
  sections: [],
};
const slotsContract: ShennongReadonlyDetailSlots = {
  field: (_context: ShennongReadonlyDetailFieldSlotProps) => undefined,
  cell: (_context: ShennongReadonlyDetailCellSlotProps) => undefined,
  'section-footer': (_context: ShennongReadonlyDetailSectionFooterSlotProps) =>
    undefined,
};
const retryArgs: ShennongReadonlyDetailEmits['retry'] = [];
void [propsContract, slotsContract, retryArgs];
// @ts-expect-error The public display contract excludes object/DTO values.
const invalidValue: ShennongReadonlyDetailValue = { internal: true };
void invalidValue;

function retry() {
  retryCount.value += 1;
  detailError.value = '';
}
</script>

<template>
  <div class="fixture">
    <nav aria-label="测试操作">
      <button @click="isNarrow = !isNarrow">调整容器</button>
      <button @click="recordKey += 1">切换记录</button>
      <button @click="isLoading = !isLoading">切换加载</button>
      <button @click="detailError = '读取失败'">模拟失败</button>
      <span id="retries">{{ retryCount }}</span>
    </nav>
    <div class="host" :style="{ width: isNarrow ? '320px' : '1100px' }">
      <ShennongReadonlyDetail
        :record-key="recordKey"
        :sections="sections"
        :loading="isLoading"
        :error="detailError"
        @retry="retry"
      >
        <template #field="{ field: displayedField, value: displayedValue }">
          <a v-if="displayedField.key === 'zero'" href="#zero">值:{{ displayedValue }}</a>
        </template>
        <template #cell="{ column, row, value: cellValue }">
          <a v-if="column.key === 'name' && row.key === 0" href="#entry">{{
            cellValue
          }}</a>
        </template>
        <template #section-footer="{ section }">
<p v-if="section.key === 'entries'">全部分录说明</p>
</template>
      </ShennongReadonlyDetail>
    </div>
  </div>
</template>

<style>
body {
  margin: 0;
  font: 16px/1.5 sans-serif;
}
.fixture {
  padding: 12px;
}
nav {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}
button {
  min-height: 44px;
}
.host {
  display: flex;
  max-width: 100%;
  height: calc(100dvh - 100px);
  min-height: 0;
  border: 1px solid #999;
}
</style>
