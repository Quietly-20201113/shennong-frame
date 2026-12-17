<script setup lang="ts">
import type { ShennongDataDialogBodyProps } from './types';

withDefaults(defineProps<ShennongDataDialogBodyProps>(), {
  ariaLabel: '数据内容',
});
</script>

<template>
  <section class="sn-data-dialog-body" :aria-label="ariaLabel">
    <div class="sn-data-dialog-body__scroll">
      <slot />
    </div>
    <footer v-if="$slots.footer" class="sn-data-dialog-body__footer">
      <slot name="footer" />
    </footer>
  </section>
</template>

<style scoped>
.sn-data-dialog-body {
  display: flex;
  min-width: 0;
  min-height: 0;
  max-height: calc(100dvh - 8rem);
  flex: 1 1 auto;
  flex-direction: column;
  overflow: hidden;
}

.sn-data-dialog-body__scroll {
  min-width: 0;
  min-height: 0;
  flex: 1 1 auto;
  overflow: auto;
  overscroll-behavior: contain;
}

.sn-data-dialog-body__footer {
  flex: 0 0 auto;
  padding-top: 0.75rem;
}

@media (max-height: 40rem) {
  .sn-data-dialog-body {
    max-height: calc(100dvh - 5.5rem);
  }
}
</style>
