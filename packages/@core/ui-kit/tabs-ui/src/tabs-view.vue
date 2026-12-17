<script setup lang="ts">
import type { TabsEmits, TabsProps } from './types';

import { useForwardPropsEmits } from '@shennong-core/composables';
import { ChevronsLeft, ChevronsRight } from '@shennong-core/icons';
import { ShennongScrollbar } from '@shennong-core/shadcn-ui';

import { Tabs, TabsChrome } from './components';
import { useTabsDrag } from './use-tabs-drag';
import { useTabsViewScroll } from './use-tabs-view-scroll';

interface Props extends TabsProps {}

defineOptions({
  name: 'TabsView',
});

const props = withDefaults(defineProps<Props>(), {
  contentClass: 'shennong-tabs-content',
  draggable: true,
  styleType: 'chrome',
  wheelable: true,
});

const emit = defineEmits<TabsEmits>();

const forward = useForwardPropsEmits(props, emit);

const {
  handleScrollAt,
  handleWheel,
  // @ts-expect-error unused
  scrollbarRef,
  scrollDirection,
  scrollIsAtLeft,
  scrollIsAtRight,
  showScrollButton,
} = useTabsViewScroll(props);

function onWheel(e: WheelEvent) {
  if (props.wheelable) {
    handleWheel(e);
    e.stopPropagation();
    e.preventDefault();
  }
}

useTabsDrag(props, emit);
</script>

<template>
  <div class="sn-safe-area-padding-inline flex h-full flex-1 overflow-hidden">
    <!-- 左侧滚动按钮 -->
    <button
      v-show="showScrollButton"
      :disabled="scrollIsAtLeft"
      aria-label="Scroll tabs left"
      class="min-w-8 cursor-pointer border-r px-2 text-muted-foreground hover:bg-muted disabled:cursor-default disabled:opacity-30"
      data-tabs-scroll="left"
      type="button"
      @click="scrollDirection('left')"
    >
      <ChevronsLeft aria-hidden="true" class="size-4 h-full" />
    </button>

    <div
      :class="{
        'pt-0.75': styleType === 'chrome',
      }"
      class="size-full flex-1 overflow-hidden"
    >
      <ShennongScrollbar
        ref="scrollbarRef"
        :shadow-bottom="false"
        :shadow-top="false"
        class="h-full"
        horizontal
        scroll-bar-class="z-10 hidden "
        shadow
        shadow-left
        shadow-right
        @scroll-at="handleScrollAt"
        @wheel="onWheel"
      >
        <TabsChrome
          v-if="styleType === 'chrome'"
          v-bind="{ ...forward, ...$attrs, ...$props }"
        />

        <Tabs v-else v-bind="{ ...forward, ...$attrs, ...$props }" />
      </ShennongScrollbar>
    </div>

    <!-- 右侧滚动按钮 -->
    <button
      v-show="showScrollButton"
      :disabled="scrollIsAtRight"
      aria-label="Scroll tabs right"
      class="min-w-8 cursor-pointer border-l px-2 text-muted-foreground hover:bg-muted disabled:cursor-default disabled:opacity-30"
      data-tabs-scroll="right"
      type="button"
      @click="scrollDirection('right')"
    >
      <ChevronsRight aria-hidden="true" class="size-4 h-full" />
    </button>
  </div>
</template>
