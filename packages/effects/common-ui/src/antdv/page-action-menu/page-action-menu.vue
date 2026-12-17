<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue';

import { Button, Dropdown, Menu, theme } from 'ant-design-vue';

import type { ShennongOperationAction } from '../operation-overflow';
import type { ShennongPageActionMenuProps } from './types';

const props = withDefaults(defineProps<ShennongPageActionMenuProps>(), {
  disabled: false,
  keyboardNavigation: false,
  label: '更多操作',
  loading: false,
  readable: false,
});

const emit = defineEmits<{
  execute: [action: ShennongOperationAction];
}>();
const instanceId = useId();
const triggerId = `${instanceId}-page-action-trigger`;
const menuId = `${instanceId}-page-action-menu`;
const { token } = theme.useToken();
const readableMenuStyle = computed(() => {
  const readableStyle = props.readable
    ? { '--sn-page-action-group-title-color': token.value.colorText }
    : undefined;
  if (!props.groups.some(group => group.headerTone === 'muted')) return readableStyle;
  return {
    ...readableStyle,
    '--sn-page-action-group-muted-background': token.value.colorFillSecondary,
    '--sn-page-action-group-muted-color': token.value.colorText,
  };
});
const trigger = ref<{ focus: () => void }>();
const overlay = ref<HTMLElement>();
const isMenuOpen = ref(false);
const focusRevision = ref(0);
let stopPendingFocus: (() => void) | undefined;
let isDisposed = false;

const actionLookup = computed(() => {
  const lookup = new Map<string, ShennongOperationAction>();
  for (const group of props.groups) {
    for (const action of group.actions) {
      lookup.set(`${group.key}:${action.key}`, action);
    }
  }
  return lookup;
});

const menuItems = computed(() =>
  props.groups
    .filter((group) => group.actions.length > 0)
    .map((group) => ({
      ...(group.headerTone === 'muted' ? { 'data-sn-page-action-header-tone': 'muted' } : {}),
      children: group.actions.map((action) => ({
        danger: action.danger,
        disabled: props.disabled || props.loading || action.disabled || action.loading,
        key: `${group.key}:${action.key}`,
        label: action.label,
      })),
      key: group.key,
      label: group.label,
      type: 'group' as const,
    })),
);
const canOpen = computed(
  () => !props.disabled && !props.loading && menuItems.value.length > 0,
);

function getEnabledItems() {
  return [...(overlay.value?.querySelectorAll<HTMLElement>(
    '[role="menuitem"]:not([aria-disabled="true"]):not([disabled])',
  ) ?? [])];
}

function closeMenu() {
  stopPendingFocus?.();
  focusRevision.value += 1;
  isMenuOpen.value = false;
}

function changeOpen(open: boolean) {
  if (!props.keyboardNavigation) return;
  if (!open || !canOpen.value) {
    closeMenu();
    return;
  }
  focusRevision.value += 1;
  isMenuOpen.value = true;
}

function isFocusReady(element: HTMLElement) {
  if (!element.isConnected || !element.getClientRects().length || element.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
  const visibility = element.ownerDocument.defaultView?.getComputedStyle(element).visibility;
  return visibility !== 'hidden' && visibility !== 'collapse';
}

watch([isMenuOpen, overlay, focusRevision], ([open, element, current], _previous, onCleanup) => {
  if (!open || !element || !props.keyboardNavigation || isDisposed) return;
  const overlayElement = element;
  let isPending = true;
  let resizeObserver: ResizeObserver | undefined;
  let mutationObserver: MutationObserver | undefined;
  function stop() {
    isPending = false;
    resizeObserver?.disconnect();
    mutationObserver?.disconnect();
    if (stopPendingFocus === stop) stopPendingFocus = undefined;
  }
  function focusReadyItem() {
    if (!isPending) return;
    if (isDisposed || current !== focusRevision.value || overlay.value !== overlayElement || !isMenuOpen.value || !props.keyboardNavigation) {
      stop();
      return;
    }
    const hasEnabledActions = menuItems.value.some(group => group.children.some(action => !action.disabled));
    const target = getEnabledItems().find(isFocusReady) ?? (!hasEnabledActions ? overlayElement : undefined);
    if (!target || !isFocusReady(target)) return;
    target.focus({ preventScroll: true });
    if (target.ownerDocument.activeElement === target) stop();
  }
  stopPendingFocus = stop;
  onCleanup(stop);
  focusReadyItem();
  if (!isPending) return;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(focusReadyItem);
    resizeObserver.observe(element);
  }
  if (typeof MutationObserver !== 'undefined') {
    mutationObserver = new MutationObserver(focusReadyItem);
    const attributeFilter = ['style', 'class', 'hidden', 'inert', 'aria-hidden'];
    mutationObserver.observe(element, { childList: true, subtree: true, attributes: true, attributeFilter });
    // Popup visibility may belong to an ancestor; observe only attributes on this instance's chain.
    let ancestor = element.parentElement;
    while (ancestor) {
      mutationObserver.observe(ancestor, { attributes: true, attributeFilter });
      if (ancestor === element.ownerDocument.body) break;
      ancestor = ancestor.parentElement;
    }
  }
}, { flush: 'post' });

async function closeFromEscape(event: KeyboardEvent) {
  if (!props.keyboardNavigation || !isMenuOpen.value) return;
  event.preventDefault();
  event.stopPropagation();
  closeMenu();
  const current = focusRevision.value;
  await nextTick();
  if (!isDisposed && current === focusRevision.value && canOpen.value) {
    trigger.value?.focus();
  }
}

function handleTriggerKeydown(event: KeyboardEvent) {
  if (!props.keyboardNavigation) return;
  if (event.key === 'Escape') {
    void closeFromEscape(event);
  } else if (event.key === 'ArrowDown' && canOpen.value) {
    event.preventDefault();
    if (isMenuOpen.value) getEnabledItems().find(isFocusReady)?.focus();
    else changeOpen(true);
  }
}

function handleOverlayKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    void closeFromEscape(event);
    return;
  }
  if (!props.keyboardNavigation || !isMenuOpen.value) return;
  const items = getEnabledItems().filter(isFocusReady);
  if (!items.length) return;
  const index = items.findIndex(item => item === overlay.value?.ownerDocument.activeElement);
  let nextIndex: number;
  switch (event.key) {
    case 'ArrowDown': nextIndex = (index + 1) % items.length; break;
    case 'ArrowUp': nextIndex = index <= 0 ? items.length - 1 : index - 1; break;
    case 'Home': nextIndex = 0; break;
    case 'End': nextIndex = items.length - 1; break;
    default: return;
  }
  event.preventDefault();
  event.stopPropagation();
  items[nextIndex]?.focus();
}

watch([canOpen, () => props.keyboardNavigation], ([enabled, keyboard]) => {
  if (!enabled || !keyboard) closeMenu();
});

onBeforeUnmount(() => {
  isDisposed = true;
  stopPendingFocus?.();
  focusRevision.value += 1;
});

function executeAction(event: { key: number | string }) {
  const action = actionLookup.value.get(String(event.key));
  if (!props.disabled && !props.loading && action && !action.disabled && !action.loading) {
    if (props.keyboardNavigation) closeMenu();
    emit('execute', action);
  }
}
</script>

<template>
  <Dropdown
    :disabled="disabled || loading || menuItems.length === 0"
    :trigger="['click']"
    :open="keyboardNavigation ? isMenuOpen : undefined"
    @open-change="changeOpen"
  >
    <Button
      ref="trigger"
      :id="keyboardNavigation ? triggerId : undefined"
      :disabled="disabled || menuItems.length === 0"
      :loading="loading"
      :aria-haspopup="keyboardNavigation ? 'menu' : undefined"
      :aria-expanded="keyboardNavigation ? isMenuOpen : undefined"
      :aria-controls="keyboardNavigation ? menuId : undefined"
      @keydown="handleTriggerKeydown"
    >
      {{ label }}
    </Button>
    <template #overlay>
      <div
        v-if="keyboardNavigation"
        ref="overlay"
        tabindex="-1"
        @keydown.capture="handleOverlayKeydown"
      >
        <Menu
          :id="menuId"
          :aria-labelledby="triggerId"
          class="sn-page-action-menu"
          :class="{ 'sn-page-action-menu--readable': readable }"
          :style="readableMenuStyle"
          :items="menuItems"
          @click="executeAction"
        />
      </div>
      <Menu
        v-else
        class="sn-page-action-menu"
        :class="{ 'sn-page-action-menu--readable': readable }"
        :style="readableMenuStyle"
        :items="menuItems"
        @click="executeAction"
      />
    </template>
  </Dropdown>
</template>

<style scoped>
.sn-page-action-menu {
  min-width: 10rem;
  max-height: min(28rem, calc(100dvh - 4rem));
  overflow: auto;
  box-shadow: 0 0.375rem 1rem rgb(0 0 0 / 14%);
}

.sn-page-action-menu :deep(.ant-menu-item) {
  min-height: 2.75rem;
  display: flex;
  align-items: center;
}

.sn-page-action-menu--readable :deep(.ant-dropdown-menu-item) {
  min-height: 2.75rem;
}

.sn-page-action-menu--readable :deep(.ant-dropdown-menu-item-group-title) {
  color: var(--sn-page-action-group-title-color);
}
.sn-page-action-menu :deep([data-sn-page-action-header-tone='muted'] > .ant-dropdown-menu-item-group-title) {
  color: var(--sn-page-action-group-muted-color);
  background-color: var(--sn-page-action-group-muted-background);
}
</style>
