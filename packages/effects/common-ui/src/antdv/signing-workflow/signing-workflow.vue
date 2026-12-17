<script setup lang="ts">
import type {
  ShennongSigningSelection,
  ShennongSigningWorkflowProps,
} from './types';

import { computed } from 'vue';

import { Alert, Form, FormItem, Select, Spin } from 'ant-design-vue';

import { normalizeShennongSigningRoles } from './use-signing-launch-workflow';

defineOptions({ name: 'ShennongSigningWorkflow' });

const props = withDefaults(defineProps<ShennongSigningWorkflowProps>(), {
  errorMessage: '',
  loading: false,
  stage: 'idle',
  submitting: false,
});

const emit = defineEmits<{
  popupScroll: [roleKey: string, event: Event];
  search: [roleKey: string, keyword: string];
  'update:modelValue': [selection: ShennongSigningSelection];
}>();

const orderedRoles = computed(() => normalizeShennongSigningRoles(props.roles));
const statusMessage = computed(() => {
  if (props.stage === 'preparing') return '正在准备签署文件，请稍候';
  if (props.stage === 'submitting') return '正在创建签署任务，请稍候';
  if (props.stage === 'success') return '签署任务已创建';
  return '';
});

function updateSelection(roleKey: string, value: unknown) {
  if (
    value !== undefined &&
    typeof value !== 'number' &&
    typeof value !== 'string'
  ) {
    return;
  }
  emit('update:modelValue', { ...props.modelValue, [roleKey]: value });
}
</script>

<template>
  <Spin :spinning="loading || submitting">
    <Form layout="vertical">
      <FormItem
        v-for="role in orderedRoles"
        :key="role.key"
        :label="role.label"
        :required="role.required !== false"
      >
        <Select
          :value="modelValue[role.key]"
          show-search
          :disabled="submitting"
          :filter-option="false"
          :loading="role.loading"
          :options="role.options"
          :placeholder="role.placeholder || `请选择${role.label}`"
          @change="(value) => updateSelection(role.key, value)"
          @popup-scroll="(event: Event) => emit('popupScroll', role.key, event)"
          @search="(keyword: string) => emit('search', role.key, keyword)"
        />
      </FormItem>
    </Form>
    <div
      v-if="statusMessage"
      aria-live="polite"
      role="status"
      :style="{ marginTop: '8px' }"
    >
      {{ statusMessage }}
    </div>
    <Alert
      v-if="errorMessage"
      :message="errorMessage"
      show-icon
      type="error"
      :style="{ marginTop: '8px' }"
    />
  </Spin>
</template>
