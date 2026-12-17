<script setup lang="ts">
import { computed } from 'vue';

import { theme } from 'ant-design-vue';

defineOptions({ name: 'ShennongReadonlyValue', inheritAttrs: false });
const props = withDefaults(defineProps<{
  checked?: boolean;
  displayValue?: null | number | string;
  emptyText?: string;
  fieldNames?: { label?: string; value?: string };
  options?: readonly Record<string, unknown>[];
  value?: unknown;
}>(), { checked: undefined, displayValue: undefined, emptyText: '—', fieldNames: undefined, options: undefined, value: undefined });
const { token } = theme.useToken();
const text = computed(() => {
  if (props.displayValue !== undefined) return props.displayValue ?? props.emptyText;
  if (props.checked !== undefined) return props.checked ? '是' : '否';
  const display = (value: unknown): string => {
    const option = props.options?.find(item => String(item[props.fieldNames?.value ?? 'value']) === String(value));
    if (option) return String(option[props.fieldNames?.label ?? 'label'] ?? props.emptyText);
    if (typeof value === 'boolean') return value ? '是' : '否';
    return value == null || value === '' ? props.emptyText : String(value);
  };
  return Array.isArray(props.value) ? props.value.map(value => display(value)).join('、') || props.emptyText : display(props.value);
});
</script>

<template>
  <span class="sn-readonly-value" :style="{ color: token.colorText }"><slot>{{ text }}</slot></span>
</template>

<style scoped>
.sn-readonly-value { display: inline-block; max-width: 100%; min-height: 1.5em; font-weight: 600; line-height: 1.5; overflow-wrap: anywhere; white-space: pre-wrap; }
</style>
