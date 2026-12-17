<script setup lang="ts">
import { computed } from 'vue';

import { theme } from 'ant-design-vue';

defineOptions({ name: 'ShennongReadonlyDetailGroup' });
defineProps<{ title?: string }>();
defineSlots<{ default: () => unknown }>();
const { token } = theme.useToken();
const groupStyle = computed(() => ({
  '--sn-group-border': token.value.colorBorderSecondary,
  '--sn-group-surface': token.value.colorBgContainer,
  '--sn-group-text': token.value.colorText,
  '--sn-group-radius': `${token.value.borderRadius}px`,
}));
</script>

<template>
  <section class="sn-readonly-detail-group" :aria-label="title" :style="groupStyle">
    <h3 v-if="title" class="sn-readonly-detail-group__heading">{{ title }}</h3>
    <div class="sn-readonly-detail-group__body"><slot></slot></div>
  </section>
</template>

<style scoped>
.sn-readonly-detail-group { min-width: 0; padding: 1.25rem; border: 1px solid var(--sn-group-border); border-radius: var(--sn-group-radius); background: var(--sn-group-surface); color: var(--sn-group-text); }
.sn-readonly-detail-group__heading { margin: 0 0 1rem; font-size: 1rem; font-weight: 600; overflow-wrap: anywhere; }
.sn-readonly-detail-group__body { display: grid; gap: 1rem; min-width: 0; }
@container (max-width: 40rem) { .sn-readonly-detail-group { padding: 1rem; } }
</style>
