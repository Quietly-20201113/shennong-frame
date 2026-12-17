import { computed, createApp, defineComponent, h, ref } from 'vue';
import { createRouter, createWebHashHistory, RouterLink, RouterView } from 'vue-router';
import { Button, ConfigProvider, theme } from 'ant-design-vue';
import { useAntdDesignTokens } from '@shennong/hooks';
import { BUILT_IN_THEME_PRESETS, initPreferences, preferences, updatePreferences, usePreferences } from '@shennong/preferences';

import type { ShennongExportDisplayOptions, ShennongExportField, ShennongExportResult, ShennongExportRunContext, ShennongExportStatus } from '@shennong/common-ui/antdv';

import { ShennongExportWorkflow } from '@shennong/common-ui/antdv';
import '@shennong-core/design/style.css';
import '@shennong/common-ui/style.css';
import 'ant-design-vue/dist/reset.css';

type FixtureMode = 'legacy' | 'extended';
interface FixtureRun {
  context: ShennongExportRunContext;
  reject: (error: Error) => void;
  resolve: (result: { blob: Blob; fileName: string }) => void;
}

const EXTRA_FIELD_COUNT = 18;
const EXPORT_TITLE = '公共导出验证';
const FILE_NAME = '公共导出.csv';
const requestedMode = new URLSearchParams(location.search).get('theme') === 'dark' ? 'dark' : 'light';
const preset = BUILT_IN_THEME_PRESETS.find(candidate => candidate.type === 'deep-green');
if (!preset) throw new Error('The installed application deep-green preset is unavailable.');
await initPreferences({
  namespace: 'public-export-verification',
  overrides: { theme: { builtinType: preset.type, colorPrimary: preset.color, mode: requestedMode } },
});
const runs: FixtureRun[] = [];
const completed: string[] = [];
const failures: string[] = [];
const openEvents: boolean[] = [];
const mode = ref<FixtureMode>('legacy');
const isOpen = ref(false);
const isNarrow = ref(false);
const operationCount = ref(0);
const configuredDisplay = ref<ShennongExportDisplayOptions>({});
const configuredFields = ref<ShennongExportField[]>();
const fields = [
  { defaultSelected: true, key: 'name', label: '名称' },
  { key: 'quantity', label: '数量' },
  { defaultSelected: true, disabled: true, key: 'restricted', label: '受限字段' },
  ...Array.from({ length: EXTRA_FIELD_COUNT }, (_, index) => ({
    key: `long-${index + 1}`,
    label: `长名称导出字段${index + 1}：用于核对窄窗口中的完整文字与选择操作`,
  })),
];
const activeFields = computed(() => configuredFields.value ?? fields);
const display = computed<ShennongExportDisplayOptions | undefined>(() => mode.value === 'legacy' ? undefined : {
  confirmLeave: true,
  elapsed: true,
  generatedRows: true,
  minimize: true,
  pages: true,
  percent: true,
  records: true,
  stage: true,
  ...configuredDisplay.value,
});

function openExport(nextMode: FixtureMode) {
  mode.value = nextMode;
  isOpen.value = true;
}

function runExport(context: ShennongExportRunContext) {
  return new Promise<{ blob: Blob; fileName: string }>((resolve, reject) => {
    runs.push({ context, resolve, reject });
  });
}

function resolveRun(index: number) {
  const run = runs[index];
  if (!run) throw new Error(`Unknown fixture run: ${index}`);
  const selected = run.context.fieldKeys.map(key => {
    const field = activeFields.value.find(candidate => candidate.key === key);
    if (!field) throw new Error(`Unknown selected fixture field: ${key}`);
    return field;
  });
  const cells: Record<string, string> = { name: '示例', quantity: '2' };
  const content = `${selected.map(field => field.label).join(',')}\r\n${selected.map(field => cells[field.key] ?? '').join(',')}\r\n`;
  run.resolve({ blob: new Blob([content], { type: 'text/csv;charset=utf-8' }), fileName: FILE_NAME });
}

window.exportFixture = {
  configure(nextDisplay: ShennongExportDisplayOptions) { configuredDisplay.value = { ...nextDisplay }; },
  configureFields(count: number, longLabels = false) {
    if (isOpen.value) throw new Error('Configure fixture fields before opening the export dialog.');
    if (!Number.isSafeInteger(count) || count < 0) throw new Error('Fixture field count must be a non-negative integer.');
    configuredFields.value = Array.from({ length: count }, (_, index) => fields[index] && index < 3 ? { ...fields[index] } : {
      key: `field-${index + 1}`,
      label: longLabels ? `字段${index + 1}：包含较长名称与说明的导出字段，用于完整显示、自动换行和选择状态验证` : `字段${index + 1}`,
    });
  },
  report(index: number, status: ShennongExportStatus) {
    const run = runs[index];
    if (!run) throw new Error(`Unknown fixture run: ${index}`);
    run.context.reportStatus?.(status);
  },
  reportLegacy(index: number, percent: number) {
    const run = runs[index];
    if (!run) throw new Error(`Unknown fixture run: ${index}`);
    run.context.reportProgress(percent);
  },
  resolve: resolveRun,
  reject(index: number) {
    const run = runs[index];
    if (!run) throw new Error(`Unknown fixture run: ${index}`);
    run.reject(new Error('示例导出暂不可用，请重试'));
  },
  closeExternally() { isOpen.value = false; },
  beforeUnloadPrevented() {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  },
  snapshot() {
    return {
      completed: [...completed], failures: [...failures], isOpen: isOpen.value,
      openEvents: [...openEvents], operationCount: operationCount.value,
      runs: runs.map(run => ({ aborted: run.context.signal.aborted, fieldKeys: [...run.context.fieldKeys] })),
      fieldCount: activeFields.value.length,
      themeInput: { builtinType: preferences.theme.builtinType, colorPrimary: preferences.theme.colorPrimary, mode: preferences.theme.mode, compact: preferences.app.compact },
    };
  },
};

declare global {
  interface Window {
    exportFixture: {
      beforeUnloadPrevented: () => boolean;
      closeExternally: () => void;
      configure: (display: ShennongExportDisplayOptions) => void;
      configureFields: (count: number, longLabels?: boolean) => void;
      reject: (index: number) => void;
      report: (index: number, status: ShennongExportStatus) => void;
      reportLegacy: (index: number, percent: number) => void;
      resolve: (index: number) => void;
      snapshot: () => {
        completed: string[];
        failures: string[];
        isOpen: boolean;
        openEvents: boolean[];
        operationCount: number;
        runs: { aborted: boolean; fieldKeys: string[] }[];
        fieldCount: number;
        themeInput: { builtinType: string; colorPrimary: string; mode: string; compact: boolean };
      };
    };
  }
}

const ExportPage = defineComponent({
  name: 'ExportFixturePage',
  setup() {
    return () => h('main', [
      h('h1', '公共导出安装态验证'),
      h('div', { class: 'fixture-controls' }, [
        h('button', { onClick: () => openExport('legacy') }, '打开旧模式导出'),
        h('button', { onClick: () => openExport('extended') }, '打开新模式导出'),
        h('button', { onClick: () => updatePreferences({ theme: { mode: preferences.theme.mode === 'dark' ? 'light' : 'dark' } }) }, '切换主题'),
        h('button', { onClick: () => { isNarrow.value = !isNarrow.value; } }, '切换窄容器'),
        h('button', { onClick: () => { operationCount.value += 1; } }, '继续当前页面操作'),
        h(RouterLink, { to: '/other' }, { default: () => '离开导出页面' }),
        h(Button, { type: 'primary', 'data-reference': 'primary' }, { default: () => '主题继承对照' }),
        h(Button, { 'data-reference': 'default' }, { default: () => '普通按钮对照' }),
        h(Button, { type: 'link', 'data-reference': 'link' }, { default: () => '普通链接对照' }),
        h(Button, { danger: true, 'data-reference': 'danger' }, { default: () => '危险按钮对照' }),
      ]),
      h('p', { role: 'status', 'aria-label': '当前页面操作次数' }, `页面操作次数：${operationCount.value}`),
      h('div', { class: 'fixture-export-host', style: { maxWidth: isNarrow.value ? '320px' : '100%' } }, [
        h(ShennongExportWorkflow, {
          defaultFileName: FILE_NAME,
          display: display.value,
          fields: activeFields.value,
          open: isOpen.value,
          run: runExport,
          title: EXPORT_TITLE,
          onCompleted: (result: ShennongExportResult) => completed.push(result.fileName ?? FILE_NAME),
          onFailed: (error: unknown) => failures.push(error instanceof Error ? error.message : String(error)),
          'onUpdate:open': (value: boolean) => { openEvents.push(value); isOpen.value = value; },
        }),
      ]),
      h('p', { class: 'fixture-record' }, '这是公共组件隔离验证页面，页面操作不会发起业务请求。'),
    ]);
  },
});

const OtherPage = defineComponent({
  setup: () => () => h('main', [
    h('h1', '已离开导出页面'),
    h('div', { class: 'fixture-controls' }, [h(RouterLink, { to: '/export' }, { default: () => '返回导出验证' })]),
  ]),
});
const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { component: ExportPage, path: '/export' },
    { component: OtherPage, path: '/other' },
    { path: '/', redirect: '/export' },
  ],
});
const App = defineComponent({
  setup() {
    const { isDark } = usePreferences();
    const { tokens } = useAntdDesignTokens();
    const providerTheme = computed(() => {
      const algorithm = [isDark.value ? theme.darkAlgorithm : theme.defaultAlgorithm];
      if (preferences.app.compact) algorithm.push(theme.compactAlgorithm);
      return {
        algorithm,
        token: tokens,
      };
    });
    return () => h(ConfigProvider, { theme: providerTheme.value }, { default: () => h(RouterView) });
  },
});
const app = createApp(App);
app.use(router);
await router.isReady();
app.mount('#app');
