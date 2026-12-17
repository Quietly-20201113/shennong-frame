<script setup lang="ts">
import type {
  ShennongQueryToolbarProps,
  ShennongQueryToolbarSlots,
} from './types';

import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';

import { shouldUseCompactActions } from './layout';

const props = withDefaults(defineProps<ShennongQueryToolbarProps>(), {
  ariaLabel: '查询与页面操作',
  layout: 'grouped',
});
const slots = defineSlots<ShennongQueryToolbarSlots>();
const container = ref<HTMLElement>();
const fullActions = ref<HTMLElement>();
const compactActions = ref<HTMLElement>();
const containerWidth = ref(0);
const fullActionsWidth = ref(0);
let isDisposed = false;

const isCompact = computed(
  () =>
    props.layout === 'flow' &&
    shouldUseCompactActions(
      containerWidth.value,
      fullActionsWidth.value,
      Boolean(slots['compact-actions']),
    ),
);

watch(
  [() => props.layout, container, fullActions],
  ([layout, containerElement, actionsElement], _previous, onCleanup) => {
    containerWidth.value = 0;
    fullActionsWidth.value = 0;
    if (
      layout !== 'flow' ||
      !containerElement ||
      !actionsElement ||
      typeof ResizeObserver === 'undefined'
    ) {
      return;
    }

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === containerElement) {
          containerWidth.value = entry.contentRect.width;
        } else if (entry.target === actionsElement) {
          fullActionsWidth.value = entry.contentRect.width;
        }
      }
    });
    observer.observe(containerElement);
    observer.observe(actionsElement);
    onCleanup(() => observer.disconnect());
  },
  { flush: 'post', immediate: true },
);

watch(isCompact, async (compact) => {
  const previousGroup = compact ? fullActions.value : compactActions.value;
  const ownerDocument = container.value?.ownerDocument;
  const focusedElement = ownerDocument?.activeElement;
  // A menu may teleport outside the group; its standard label identifies its owning trigger.
  const focusedMenu = focusedElement?.closest('[role="menu"]');
  const isOwnedMenuFocus = focusedMenu?.getAttribute('aria-labelledby')
    ?.split(/\s+/u)
    .some(id => {
      const menuTrigger = ownerDocument?.getElementById(id);
      return menuTrigger && previousGroup?.contains(menuTrigger);
    });
  const shouldTransferFocus =
    focusedElement && (previousGroup?.contains(focusedElement) || isOwnedMenuFocus);
  await nextTick();
  if (!shouldTransferFocus || isDisposed) return;

  const nextGroup = compact ? compactActions.value : fullActions.value;
  const controls = nextGroup?.querySelectorAll<HTMLElement>(
    'button, a[href], input, select, textarea, [tabindex]',
  );
  const firstControl = [...(controls ?? [])].find(
    (control) =>
      control.tabIndex >= 0 &&
      !control.matches(':disabled') &&
      !control.closest('[hidden], [inert], [aria-hidden="true"], [aria-disabled="true"]'),
  );
  firstControl?.focus();
});

onBeforeUnmount(() => {
  isDisposed = true;
});
</script>

<template>
  <section
    ref="container"
    class="sn-query-toolbar"
    :class="{ 'sn-query-toolbar--flow': layout === 'flow' }"
    :aria-label="ariaLabel"
  >
    <template v-if="layout === 'flow'">
      <div class="sn-query-toolbar__filters">
        <slot name="filters" />
      </div>
      <div
        class="sn-query-toolbar__full-viewport"
        :class="{ 'sn-query-toolbar__full-viewport--inactive': isCompact }"
        :aria-hidden="isCompact ? true : undefined"
        :inert="isCompact ? true : undefined"
      >
        <div ref="fullActions" class="sn-query-toolbar__actions">
          <div class="sn-query-toolbar__primary-actions">
            <slot name="primary-actions" :active="!isCompact" />
          </div>
          <div
            v-if="$slots['secondary-actions']"
            class="sn-query-toolbar__secondary-actions"
          >
            <slot name="secondary-actions" :active="!isCompact" />
          </div>
        </div>
      </div>
      <div
        v-if="isCompact"
        ref="compactActions"
        class="sn-query-toolbar__actions sn-query-toolbar__compact-actions"
      >
        <slot name="compact-actions" :active="true" />
      </div>
    </template>
    <template v-else>
      <div class="sn-query-toolbar__filters">
        <slot name="filters" />
      </div>
      <div class="sn-query-toolbar__actions">
        <div class="sn-query-toolbar__primary-actions">
          <slot name="primary-actions" :active="true" />
        </div>
        <div
          v-if="$slots['secondary-actions']"
          class="sn-query-toolbar__secondary-actions"
        >
          <slot name="secondary-actions" :active="true" />
        </div>
      </div>
    </template>
  </section>
</template>

<style scoped>
.sn-query-toolbar {
  container-type: inline-size;
  display: flex;
  width: 100%;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 0.75rem 1rem;
}

.sn-query-toolbar__filters,
.sn-query-toolbar__actions,
.sn-query-toolbar__primary-actions,
.sn-query-toolbar__secondary-actions {
  display: flex;
  min-width: 0;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.sn-query-toolbar__filters {
  flex: 1 1 32rem;
}

.sn-query-toolbar__actions {
  flex: 0 1 auto;
  justify-content: flex-end;
}

@container (max-width: 720px) {
  .sn-query-toolbar {
    align-items: stretch;
  }

  .sn-query-toolbar__actions,
  .sn-query-toolbar__filters {
    width: 100%;
  }

  .sn-query-toolbar__actions {
    justify-content: flex-start;
  }
}

.sn-query-toolbar--flow {
  position: relative;
  align-items: center;
  justify-content: flex-start;
}

.sn-query-toolbar--flow .sn-query-toolbar__filters {
  display: contents;
}

.sn-query-toolbar--flow .sn-query-toolbar__full-viewport,
.sn-query-toolbar--flow .sn-query-toolbar__compact-actions {
  flex: 0 0 auto;
  margin-inline-start: auto;
}

.sn-query-toolbar--flow .sn-query-toolbar__actions,
.sn-query-toolbar--flow .sn-query-toolbar__primary-actions,
.sn-query-toolbar--flow .sn-query-toolbar__secondary-actions {
  width: max-content;
  flex: 0 0 auto;
  flex-wrap: nowrap;
  justify-content: flex-end;
}

/* Keep the intrinsic full width measurable without adding page overflow or tab stops. */
.sn-query-toolbar--flow .sn-query-toolbar__full-viewport--inactive {
  position: absolute;
  overflow: hidden;
  width: 0;
  height: 0;
  visibility: hidden;
  pointer-events: none;
}
</style>
