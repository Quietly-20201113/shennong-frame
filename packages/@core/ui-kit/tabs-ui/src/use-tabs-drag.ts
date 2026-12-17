import type { Sortable } from '@shennong-core/composables';
import type { EmitType } from '@shennong-core/typings';

import type { TabsProps } from './types';

import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue';

import { useIsMobile, useSortable } from '@shennong-core/composables';

// 可能会找到拖拽的子元素，这里需要确保拖拽的dom时tab元素
function findParentElement(element: HTMLElement) {
  const parentCls = 'group';
  return element.classList.contains(parentCls)
    ? element
    : element.closest(`.${parentCls}`);
}

export function useTabsDrag(props: TabsProps, emit: EmitType) {
  const { isMobile } = useIsMobile();
  const sortableInstance = ref<null | Sortable>(null);
  let initializationVersion = 0;
  let isMounted = false;

  function destroySortable() {
    sortableInstance.value?.destroy();
    sortableInstance.value = null;
  }

  async function createTabsSortable() {
    await nextTick();

    const el = document.querySelectorAll(
      `.${props.contentClass}`,
    )?.[0] as HTMLElement;

    if (!el) {
      console.warn('Element not found for sortable initialization');
      return null;
    }

    const resetElState = () => {
      el.style.cursor = 'default';
      // el.classList.remove('dragging');
      el.querySelector('.draggable')?.classList.remove('dragging');
    };

    const { initializeSortable } = useSortable(el, {
      filter: (_evt, target: HTMLElement) => {
        const parent = findParentElement(target);
        const draggable = parent?.classList.contains('draggable');
        return !draggable || !props.draggable;
      },
      onEnd(evt) {
        const { newIndex, oldIndex } = evt;
        // const fromElement = evt.item;
        const { srcElement } = (evt as any).originalEvent;

        if (!srcElement) {
          resetElState();
          return;
        }

        const srcParent = findParentElement(srcElement);

        if (!srcParent) {
          resetElState();
          return;
        }

        if (!srcParent.classList.contains('draggable')) {
          resetElState();

          return;
        }

        if (
          oldIndex !== undefined &&
          newIndex !== undefined &&
          !Number.isNaN(oldIndex) &&
          !Number.isNaN(newIndex) &&
          oldIndex !== newIndex
        ) {
          emit('sortTabs', oldIndex, newIndex);
        }
        resetElState();
      },
      onMove(evt) {
        const parent = findParentElement(evt.related);
        if (parent?.classList.contains('draggable') && props.draggable) {
          const isCurrentAffix = evt.dragged.classList.contains('affix-tab');
          const isRelatedAffix = evt.related.classList.contains('affix-tab');
          // 不允许在固定的tab和非固定的tab之间互相拖拽
          return isCurrentAffix === isRelatedAffix;
        } else {
          return false;
        }
      },
      onStart: () => {
        el.style.cursor = 'grabbing';
        el.querySelector('.draggable')?.classList.add('dragging');
        // el.classList.add('dragging');
      },
    });

    return initializeSortable();
  }

  async function syncTabsSortable() {
    const currentVersion = ++initializationVersion;
    destroySortable();

    if (isMobile.value || !props.draggable) {
      return;
    }

    const instance = await createTabsSortable();

    if (
      currentVersion !== initializationVersion ||
      isMobile.value ||
      !props.draggable
    ) {
      instance?.destroy();
      return;
    }

    sortableInstance.value = instance;
  }

  onMounted(() => {
    isMounted = true;
    void syncTabsSortable();
  });

  watch(
    [
      () => isMobile.value,
      () => props.contentClass,
      () => props.draggable,
      () => props.styleType,
    ],
    () => {
      if (isMounted) {
        void syncTabsSortable();
      }
    },
  );

  onUnmounted(() => {
    isMounted = false;
    initializationVersion++;
    destroySortable();
  });
}
