import { shallowMount } from '@vue/test-utils';
import { computed, nextTick, ref } from 'vue';

import { useIsMobile } from '@shennong-core/composables';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import Drawer from '../src/drawer/drawer.vue';
import Modal from '../src/modal/modal.vue';

vi.mock('@shennong-core/composables', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@shennong-core/composables')>();

  return {
    ...actual,
    useIsMobile: vi.fn(),
  };
});

const contentStub = {
  name: 'PopupContentStub',
  inheritAttrs: false,
  props: ['style'],
  template:
    '<div data-testid="popup-content" :class="$attrs.class" :style="style"><slot /></div>',
};

const global = {
  stubs: {
    Dialog: {
      template: '<div><slot /></div>',
    },
    DialogContent: contentStub,
    Sheet: {
      template: '<div><slot /></div>',
    },
    SheetContent: contentStub,
  },
};

describe('popup mobile contracts', () => {
  const mobileState = ref(false);
  const isMobile = computed(() => mobileState.value);

  beforeEach(() => {
    mobileState.value = false;
    vi.mocked(useIsMobile).mockReturnValue({ isMobile });
  });

  it('makes Modal fullscreen and non-draggable on mobile', async () => {
    const wrapper = shallowMount(Modal, {
      global,
      props: {
        draggable: true,
        fullscreen: false,
        header: true,
      },
    });

    const content = wrapper.get('[data-testid="popup-content"]');

    expect(content.classes()).not.toContain('size-full');

    mobileState.value = true;
    await nextTick();

    expect(content.classes()).toContain('size-full');
    expect(
      wrapper.getComponent({ name: 'PopupContentStub' }).vm.$.vnode.props
        ?.style,
    ).toMatchObject({
      paddingTop: 'var(--sn-safe-area-top, 0px)',
    });
    expect(wrapper.html()).not.toContain('cursor-move');
  });

  it('makes Drawer full width on mobile and keeps desktop width otherwise', async () => {
    const wrapper = shallowMount(Drawer, {
      global,
      props: {
        placement: 'right',
      },
    });

    const content = wrapper.get('[data-testid="popup-content"]');

    expect(content.classes()).toContain('w-130');
    expect(content.classes()).not.toContain('w-full!');

    mobileState.value = true;
    await nextTick();

    expect(content.classes()).toContain('w-full!');
    expect(
      wrapper.getComponent({ name: 'PopupContentStub' }).vm.$.vnode.props
        ?.style,
    ).toMatchObject({
      paddingBottom: 'var(--sn-safe-area-bottom, 0px)',
    });
  });
});
