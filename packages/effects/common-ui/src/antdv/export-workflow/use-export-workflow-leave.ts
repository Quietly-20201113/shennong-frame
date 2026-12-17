import type { PropType } from 'vue';

import { defineComponent, inject, onActivated, onDeactivated, ref, watch } from 'vue';
import { matchedRouteKey, onBeforeRouteLeave } from 'vue-router';

// Mounting this internal component is itself opt-in; ordinary exports install no guards.
export const ExportWorkflowLeaveGuard = defineComponent({
  name: 'ShennongExportLeaveGuard',
  props: {
    isRunning: { required: true, type: Boolean },
    requestLeave: {
      required: true,
      type: Function as PropType<() => boolean | Promise<boolean>>,
    },
  },
  setup(props) {
    const isActive = ref(true);
    const matchedRoute = inject(matchedRouteKey, undefined);
    if (matchedRoute?.value) {
      onBeforeRouteLeave(() => props.isRunning ? props.requestLeave() : true);
    }

    watch([() => props.isRunning, isActive], ([running, active], _previous, onCleanup) => {
      if (!running || !active || typeof window === 'undefined') return;
      function confirmBeforeUnload(event: BeforeUnloadEvent) {
        event.preventDefault();
        event.returnValue = '';
      }
      window.addEventListener('beforeunload', confirmBeforeUnload);
      onCleanup(() => window.removeEventListener('beforeunload', confirmBeforeUnload));
    }, { immediate: true });

    onActivated(() => { isActive.value = true; });
    onDeactivated(() => { isActive.value = false; });
    return () => null;
  },
});
