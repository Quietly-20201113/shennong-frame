import { computed } from 'vue';

import { theme } from 'ant-design-vue';

import { resolveExportActionColors } from './export-action-colors';

export function useExportActionTheme() {
  const { token } = theme.useToken();
  return computed(() => resolveExportActionColors(token.value));
}
