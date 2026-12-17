<script setup lang="ts">
import { computed, ref, watch } from 'vue';

import { Button, Checkbox, Modal } from 'ant-design-vue';

import type { ShennongColumnSettingsProps } from './types';

import {
  getDefaultVisibleColumnKeys,
  getPermittedTableColumns,
  normalizeVisibleColumnKeys,
} from './columns';

const props = withDefaults(defineProps<ShennongColumnSettingsProps>(), {
  open: undefined,
  showTrigger: true,
  title: '显示字段',
});

const emit = defineEmits<{
  'update:modelValue': [value: string[]];
  'update:open': [value: boolean];
}>();

const internalOpen = ref(false);
const draftKeys = ref<string[]>([]);
const availableColumns = computed(() =>
  getPermittedTableColumns(props.columns),
);
const isOpen = computed({
  get: () => props.open ?? internalOpen.value,
  set: (value: boolean) => {
    if (props.open === undefined) internalOpen.value = value;
    emit('update:open', value);
  },
});

function restoreDraft() {
  draftKeys.value = normalizeVisibleColumnKeys(
    props.columns,
    props.modelValue,
  );
}

watch(isOpen, (open) => {
  if (open) restoreDraft();
}, { immediate: true });

function openSettings() {
  restoreDraft();
  isOpen.value = true;
}

function updateColumn(key: string, checked: boolean) {
  const nextKeys = checked
    ? [...draftKeys.value, key]
    : draftKeys.value.filter((item) => item !== key);
  draftKeys.value = normalizeVisibleColumnKeys(props.columns, nextKeys);
}

function resetColumns() {
  draftKeys.value = getDefaultVisibleColumnKeys(props.columns);
}

function cancelSettings() {
  isOpen.value = false;
}

function confirmSettings() {
  emit(
    'update:modelValue',
    normalizeVisibleColumnKeys(props.columns, draftKeys.value),
  );
  isOpen.value = false;
}
</script>

<template>
  <Button v-if="showTrigger" @click="openSettings">{{ title }}</Button>
  <Modal
    :open="isOpen"
    :title="title"
    :width="520"
    destroy-on-close
    @cancel="cancelSettings"
  >
    <section class="sn-column-settings" aria-label="选择显示字段">
      <div class="sn-column-settings__list">
        <Checkbox
          v-for="column in availableColumns"
          :key="column.key"
          :checked="draftKeys.includes(column.key)"
          :data-column-key="column.key"
          :disabled="column.required"
          @change="updateColumn(column.key, Boolean($event.target.checked))"
        >
          {{ column.title }}
        </Checkbox>
      </div>
    </section>
    <template #footer>
      <div class="sn-column-settings__footer">
        <Button type="link" @click="resetColumns">恢复默认</Button>
        <div class="sn-column-settings__footer-actions">
          <Button data-testid="cancel-columns" @click="cancelSettings">取消</Button>
          <Button data-testid="confirm-columns" type="primary" @click="confirmSettings">确认</Button>
        </div>
      </div>
    </template>
  </Modal>
</template>

<style scoped>
.sn-column-settings {
  max-height: min(28rem, calc(100dvh - 13rem));
  overflow: auto;
}

.sn-column-settings__list {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
  gap: 0.75rem 1rem;
}

.sn-column-settings__footer,
.sn-column-settings__footer-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.sn-column-settings__footer {
  justify-content: space-between;
}

@media (max-width: 575.98px) {
  .sn-column-settings__list {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
