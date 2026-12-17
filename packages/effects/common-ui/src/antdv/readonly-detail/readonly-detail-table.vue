<script setup lang="ts">
import type {
  ShennongReadonlyDetailCellSlotProps,
  ShennongReadonlyDetailSection,
} from './types';

import { computed, ref, watch } from 'vue';

import { Pagination } from 'ant-design-vue';

const props = defineProps<{
  emptyText: string;
  reading?: boolean;
  section: Extract<ShennongReadonlyDetailSection, { kind: 'table' }>;
}>();
defineSlots<{
  cell?: (props: ShennongReadonlyDetailCellSlotProps) => unknown;
}>();

const DEFAULT_COLUMN_WIDTH = 160;
const currentPage = ref(1);
const selectedPageSize = ref(1);
const expandedRows = ref(new Set<number | string>());
const summaryColumns = computed(() => props.reading ? props.section.columns.filter(column => props.section.mobileSummaryKeys?.includes(column.key)) : []);
watch(() => props.section.rows, rows => { expandedRows.value = new Set([...expandedRows.value].filter(key => rows.some(row => row.key === key))); });
function toggleRow(key: number | string) {
  const next = new Set(expandedRows.value);
  if (next.has(key)) next.delete(key); else next.add(key);
  expandedRows.value = next;
}
const pagination = computed(() => props.section.pagination);
watch(
  () => pagination.value && pagination.value.pageSize,
  (size) => {
    if (
      size !== undefined &&
      size !== false &&
      (!Number.isInteger(size) || size < 1)
    ) {
      throw new RangeError(
        'Readonly detail pageSize must be a positive integer',
      );
    }
    selectedPageSize.value = size || 1;
    currentPage.value = 1;
  },
  { immediate: true },
);
const pageCount = computed(() =>
  Math.max(1, Math.ceil(props.section.rows.length / selectedPageSize.value)),
);
watch(pageCount, (count) => {
  currentPage.value = Math.min(currentPage.value, count);
});
const visibleRows = computed(() => {
  if (!pagination.value) return props.section.rows;
  const start = (currentPage.value - 1) * selectedPageSize.value;
  return props.section.rows.slice(start, start + selectedPageSize.value);
});
const tableWidth = computed(() =>
  props.section.columns.reduce(
    (width, column) => width + (column.width ?? DEFAULT_COLUMN_WIDTH),
    0,
  ),
);

function changePage(page: number, size: number) {
  currentPage.value = size === selectedPageSize.value ? page : 1;
  selectedPageSize.value = size;
}

function columnStyle(index: number) {
  if (!props.reading) return undefined;
  const column = props.section.columns[index];
  if (column?.fixed !== 'right') return { textAlign: column?.align };
  const right = props.section.columns.slice(index + 1).reduce((width, next) => width + (next.fixed === 'right' ? next.width ?? DEFAULT_COLUMN_WIDTH : 0), 0);
  return { textAlign: column.align, position: 'sticky' as const, right: `${right}px`, zIndex: 1 };
}
</script>

<template>
  <div>
    <div
      class="sn-readonly-detail__table-scroll"
      :class="{ 'sn-readonly-detail__table-scroll--cards': summaryColumns.length > 0 }"
      tabindex="0"
      role="region"
      :aria-label="section.title || '明细'"
    >
      <table
        class="sn-readonly-detail__table"
        :style="{ minWidth: `${tableWidth}px` }"
      >
        <caption class="sn-readonly-detail__caption">
          {{
            section.title || '明细'
          }}
        </caption>
        <colgroup>
          <col
            v-for="column in section.columns"
            :key="column.key"
            :style="{ width: column.width ? `${column.width}px` : undefined }"
          />
        </colgroup>
        <thead>
          <tr>
            <th v-for="(column, index) in section.columns" :key="column.key" scope="col" :class="{ 'sn-readonly-detail__fixed': reading && column.fixed === 'right' }" :style="columnStyle(index)">
              {{ column.title }}
            </th>
          </tr>
        </thead>
        <tbody>
          <template v-for="(row, rowIndex) in visibleRows" :key="row.key">
          <tr v-if="summaryColumns.length > 0" class="sn-readonly-detail__row-summary">
            <td :colspan="section.columns.length">
              <strong>第 {{ (pagination ? (currentPage - 1) * selectedPageSize : 0) + rowIndex + 1 }} 条</strong>
              <dl><div v-for="column in summaryColumns" :key="column.key"><dt>{{ column.title }}</dt><dd>{{ row.cells[column.key] ?? emptyText }}</dd></div></dl>
              <button type="button" :aria-label="`${expandedRows.has(row.key) ? '收起' : '展开'}第${(pagination ? (currentPage - 1) * selectedPageSize : 0) + rowIndex + 1}条完整明细`" :aria-expanded="expandedRows.has(row.key)" @click="toggleRow(row.key)">{{ expandedRows.has(row.key) ? '收起明细' : '展开明细' }}</button>
            </td>
          </tr>
          <tr class="sn-readonly-detail__data-row" :data-expanded="expandedRows.has(row.key)">
            <td v-for="(column, index) in section.columns" :key="column.key" :data-label="column.title" :class="{ 'sn-readonly-detail__fixed': reading && column.fixed === 'right' }" :style="columnStyle(index)">
              <slot
                name="cell"
                :section="section"
                :column="column"
                :row="row"
                :value="row.cells[column.key]"
                >
{{ row.cells[column.key] ?? emptyText }}
</slot>
            </td>
          </tr>
          </template>
        </tbody>
      </table>
    </div>
    <Pagination
      v-if="pagination"
      class="sn-readonly-detail__pagination"
      :current="currentPage"
      :page-size="selectedPageSize"
      :total="section.rows.length"
      :show-size-changer="pagination.showSizeChanger ?? false"
      @change="changePage"
    />
  </div>
</template>

<style scoped>
.sn-readonly-detail__row-summary { display: none; }
.sn-readonly-detail__table-scroll--cards { container-type: inline-size; }
@container (max-width: 40rem) {
  .sn-readonly-detail__table-scroll--cards table { display: block; min-width: 0 !important; }
  .sn-readonly-detail__table-scroll--cards colgroup,
  .sn-readonly-detail__table-scroll--cards thead { display: none; }
  .sn-readonly-detail__table-scroll--cards tbody { display: block; }
  .sn-readonly-detail__table-scroll--cards .sn-readonly-detail__row-summary { display: block; border: 1px solid var(--sn-detail-border); border-radius: var(--sn-detail-radius); margin-bottom: .75rem; }
  .sn-readonly-detail__table-scroll--cards .sn-readonly-detail__row-summary td { display: grid; gap: .5rem; }
  .sn-readonly-detail__row-summary dl { margin: 0; display: grid; gap: .5rem; }
  .sn-readonly-detail__row-summary dl > div { display: grid; grid-template-columns: 7.5em minmax(0, 1fr); gap: .75rem; }
  .sn-readonly-detail__row-summary dt { color: var(--sn-detail-label); font-weight: 400; }
  .sn-readonly-detail__row-summary dd { margin: 0; font-weight: 600; }
  .sn-readonly-detail__row-summary button { min-height: 2.75rem; justify-self: end; padding: .5rem .75rem; border: 1px solid var(--sn-detail-border); border-radius: var(--sn-detail-radius); color: var(--sn-detail-text); background: var(--sn-detail-surface); }
  .sn-readonly-detail__row-summary button:focus-visible { outline: 2px solid var(--sn-detail-primary); outline-offset: 2px; }
  .sn-readonly-detail__table-scroll--cards .sn-readonly-detail__data-row { display: none; }
  .sn-readonly-detail__table-scroll--cards .sn-readonly-detail__data-row[data-expanded='true'] { display: block; border-bottom: 1px solid var(--sn-detail-border); margin-bottom: 1rem; }
  .sn-readonly-detail__table-scroll--cards .sn-readonly-detail__data-row td { display: grid; grid-template-columns: 7.5em minmax(0, 1fr); gap: .75rem; position: static !important; text-align: start !important; }
  .sn-readonly-detail__table-scroll--cards .sn-readonly-detail__data-row td::before { content: attr(data-label); color: var(--sn-detail-label); font-weight: 400; }
}
</style>
