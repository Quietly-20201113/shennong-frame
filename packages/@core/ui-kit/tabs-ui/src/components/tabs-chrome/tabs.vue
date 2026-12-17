<script setup lang="ts">
import type { TabDefinition } from '@shennong-core/typings';

import type { TabConfig, TabsProps } from '../../types';

import { computed, ref } from 'vue';

import { Pin, X } from '@shennong-core/icons';
import { ShennongContextMenu, ShennongIcon } from '@shennong-core/shadcn-ui';

interface Props extends TabsProps {}

defineOptions({
  name: 'ShennongTabsChrome',
  inheritAttrs: false,
});

const props = withDefaults(defineProps<Props>(), {
  contentClass: 'shennong-tabs-content',
  contextMenus: () => [],
  gap: 7,
  tabs: () => [],
});

const emit = defineEmits<{
  close: [string];
  unpin: [TabDefinition];
}>();
const active = defineModel<string>('active');

// @ts-expect-error - unused
const contentRef = ref();
// @ts-expect-error - unused
const tabRef = ref();

const style = computed(() => {
  const { gap } = props;
  return {
    '--gap': `${gap}px`,
  };
});

const tabsView = computed(() => {
  return props.tabs.map((tab) => {
    const { fullPath, meta, name, path, key } = tab || {};
    const { affixTab, icon, newTabTitle, tabClosable, title } = meta || {};
    return {
      affixTab: !!affixTab,
      closable: Reflect.has(meta, 'tabClosable') ? !!tabClosable : true,
      fullPath,
      icon: icon as string,
      key,
      meta,
      name,
      path,
      title: (newTabTitle || title || name) as string,
    } as TabConfig;
  });
});

function onMouseDown(e: MouseEvent, tab: TabConfig) {
  if (
    e.button === 1 &&
    tab.closable &&
    !tab.affixTab &&
    tabsView.value.length > 1 &&
    props.middleClickToClose
  ) {
    e.preventDefault();
    e.stopPropagation();
    emit('close', tab.key);
  }
}
</script>

<template>
  <div
    ref="contentRef"
    :class="contentClass"
    :style="style"
    class="tabs-chrome flex! h-full w-max overflow-y-hidden pr-6"
  >
    <TransitionGroup name="slide-left">
      <div
        v-for="(tab, i) in tabsView"
        :key="tab.key"
        ref="tabRef"
        :class="[
          {
            'is-active': tab.key === active,
            draggable: !tab.affixTab,
            'affix-tab': tab.affixTab,
          },
        ]"
        :aria-selected="tab.key === active"
        :data-active-tab="active"
        :data-index="i"
        class="group tabs-chrome__item translate-all relative -mr-3 flex h-full items-center select-none"
        data-tab-item="true"
        role="tab"
        tabindex="0"
        @click="active = tab.key"
        @keydown.enter.space.prevent="active = tab.key"
        @mousedown="onMouseDown($event, tab)"
      >
        <ShennongContextMenu
          :handler-data="tab"
          :menus="contextMenus"
          :modal="false"
          item-class="pr-6"
        >
          <div class="relative size-full px-1">
            <!-- divider -->
            <div
              v-if="i !== 0 && tab.key !== active"
              class="tabs-chrome__divider absolute top-1/2 left-(--gap) z-0 h-4 w-px translate-y-[-50%] bg-border transition-all"
            ></div>
            <!-- background -->
            <div
              class="tabs-chrome__background absolute z-[-1] size-full px-[calc(var(--gap)-1px)] py-0 transition-opacity duration-150"
            >
              <div
                class="tabs-chrome__background-content h-full rounded-tl-(--gap) rounded-tr-(--gap) duration-150 group-[.is-active]:bg-primary/15 group-[.is-active]:dark:bg-accent"
              ></div>
              <svg
                class="tabs-chrome__background-before absolute bottom-0 -left-px fill-transparent transition-all duration-150 group-[.is-active]:fill-primary/15 group-[.is-active]:dark:fill-accent"
                height="7"
                width="7"
              >
                <path d="M 0 7 A 7 7 0 0 0 7 0 L 7 7 Z" />
              </svg>
              <svg
                class="tabs-chrome__background-after absolute -right-px bottom-0 fill-transparent transition-all duration-150 group-[.is-active]:fill-primary/15 group-[.is-active]:dark:fill-accent"
                height="7"
                width="7"
              >
                <path d="M 0 0 A 7 7 0 0 0 7 7 L 0 7 Z" />
              </svg>
            </div>

            <!-- extra -->
            <div
              class="tabs-chrome__extra absolute top-1/2 right-(--gap) z-3 size-6 translate-y-[-50%]"
            >
              <button
                v-show="!tab.affixTab && tabsView.length > 1 && tab.closable"
                :aria-label="`关闭${tab.title}`"
                class="flex size-6 items-center justify-center rounded-full text-accent-foreground/80 transition-all group-[.is-active]:text-accent-foreground hover:bg-accent hover:stroke-accent-foreground"
                data-tab-action="close"
                type="button"
                @click.stop="emit('close', tab.key)"
              >
                <X aria-hidden="true" class="size-3" />
              </button>
              <button
                v-show="tab.affixTab && tabsView.length > 1 && tab.closable"
                :aria-label="`取消固定${tab.title}`"
                class="flex size-6 items-center justify-center rounded-full text-accent-foreground/80 transition-all group-[.is-active]:text-accent-foreground hover:text-accent-foreground"
                data-tab-action="unpin"
                type="button"
                @click.stop="emit('unpin', tab)"
              >
                <Pin aria-hidden="true" class="size-3.5" />
              </button>
            </div>

            <!-- tab-item-main -->
            <div
              class="tabs-chrome__item-main z-2 mx-[calc(var(--gap)*2)] my-0 flex h-full items-center overflow-hidden rounded-tl-[5px] rounded-tr-[5px] pr-4 pl-2 text-accent-foreground duration-150 group-[.is-active]:text-primary group-[.is-active]:dark:text-accent-foreground"
            >
              <ShennongIcon
                v-if="showIcon"
                :icon="tab.icon"
                class="mr-1 flex size-4 items-center overflow-hidden group-hover:animate-[shrink_0.3s_ease-in-out]"
              />

              <span class="flex-1 overflow-hidden text-sm whitespace-nowrap">
                {{ tab.title }}
              </span>
            </div>
          </div>
        </ShennongContextMenu>
      </div>
    </TransitionGroup>
  </div>
</template>

<style scoped>
@reference "@shennong/tailwind-config/theme";

.tabs-chrome__item:not(.dragging) {
  @apply cursor-pointer;
}

.tabs-chrome__item:not(.dragging):hover:not(.is-active)
  + .tabs-chrome__item
  .tabs-chrome__divider {
  @apply opacity-0;
}

.tabs-chrome__item:not(.dragging):hover:not(.is-active) .tabs-chrome__divider {
  @apply opacity-0;
}

.tabs-chrome__item:not(.dragging):hover:not(.is-active)
  .tabs-chrome__background {
  @apply pb-0.5;
}

.tabs-chrome__item:not(.dragging):hover:not(.is-active)
  .tabs-chrome__background-content {
  @apply bg-accent mx-0.5 rounded-md;
}

.tabs-chrome__item:not(.dragging).is-active {
  @apply z-[2];
}

.tabs-chrome__item:not(.dragging).is-active
  + .tabs-chrome__item
  .tabs-chrome__divider {
  @apply opacity-0!;
}
</style>
