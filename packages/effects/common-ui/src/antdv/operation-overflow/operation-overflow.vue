<script setup lang="ts">
import { computed } from 'vue';

import { Button, Dropdown, Menu } from 'ant-design-vue';

import type {
  ShennongOperationAction,
  ShennongOperationOverflowProps,
} from './types';

const props = withDefaults(defineProps<ShennongOperationOverflowProps>(), {
  disabled: false,
  loading: false,
  maxPrimary: 2,
  moreLabel: '更多',
});

const emit = defineEmits<{
  execute: [action: ShennongOperationAction];
}>();

const ROW_ACTION_SLOTS = 3;

const primaryLimit = computed(() => {
  if (!props.rowActions) return props.maxPrimary;
  return props.actions.length > ROW_ACTION_SLOTS
    ? ROW_ACTION_SLOTS - 1
    : ROW_ACTION_SLOTS;
});
const primaryActions = computed(() => props.actions.slice(0, primaryLimit.value));
const overflowActions = computed(() => props.actions.slice(primaryLimit.value));
const overflowMenuItems = computed(() =>
  overflowActions.value.map((action) => ({
    danger: action.danger,
    disabled: props.disabled || props.loading || action.disabled || action.loading,
    key: action.key,
    label: action.label,
  })),
);

function executeAction(action: ShennongOperationAction) {
  if (!props.disabled && !props.loading && !action.disabled && !action.loading) emit('execute', action);
}

function executeOverflowAction(event: { key: number | string }) {
  const action = overflowActions.value.find(
    (item) => item.key === String(event.key),
  );
  if (action) executeAction(action);
}
</script>

<template>
  <div class="sn-operation-overflow" role="group" aria-label="可用操作">
    <Button
      v-for="action in primaryActions"
      :key="action.key"
      type="link"
      :danger="action.danger"
      :disabled="disabled || loading || action.disabled"
      :loading="loading || action.loading"
      @click="executeAction(action)"
    >
      {{ action.label }}
    </Button>
    <Dropdown v-if="overflowActions.length" :disabled="disabled || loading" :trigger="['click']">
      <Button type="link" :disabled="disabled" :loading="loading">{{ moreLabel }}</Button>
      <template #overlay>
        <Menu
          class="sn-operation-overflow__menu"
          :items="overflowMenuItems"
          @click="executeOverflowAction"
        />
      </template>
    </Dropdown>
  </div>
</template>

<style scoped>
.sn-operation-overflow {
  display: inline-flex;
  max-width: 100%;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.125rem;
}

.sn-operation-overflow__menu {
  min-width: 8rem;
  box-shadow: 0 0.375rem 1rem rgb(0 0 0 / 14%);
}

.sn-operation-overflow__menu :deep(.ant-menu-item) {
  min-height: 2.75rem;
  display: flex;
  align-items: center;
}
</style>
