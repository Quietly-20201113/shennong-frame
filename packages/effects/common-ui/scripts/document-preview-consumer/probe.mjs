import { createApp, defineComponent, h, KeepAlive, nextTick, ref } from 'vue';
import { setupI18n } from '@shennong/locales';
import { useAntdDesignTokens } from '@shennong/hooks';
import { App as AntApp, ConfigProvider, theme } from 'ant-design-vue';
import { useShennongModal } from '@shennong/common-ui';
import { ShennongDocumentPreview } from '@shennong/common-ui/document-preview';
import { readDocxPreview } from '@shennong/plugins/document-preview/docx';
import { createXlsxPreviewOperation } from '@shennong/plugins/document-preview/xlsx';
import { generateWordDocument } from '@shennong/plugins/office';
import '@shennong-core/design/style.css';
import { createResourceLedger } from './resources.mjs';
import './parent.css';

const ledger = createResourceLedger(), format = ref('docx'), sourceKey = ref('initial'), active = ref(false), mounted = ref(true), limits = ref();
const isDark = ref(false);
const ThemeProbe = defineComponent({ setup() {
  const { token } = theme.useToken();
  return () => h('output', { hidden: true, 'data-theme-tokens': JSON.stringify([token.value.colorText, token.value.colorTextSecondary, token.value.colorBorder, token.value.colorBgContainer]), style: { color: token.value.colorText, backgroundColor: token.value.colorBgContainer, borderColor: token.value.colorBorder } });
} });
const counts = { ready: 0, errors: 0, downloads: 0, reads: 0 }, sources = new Map();
let holdRead, releaseRead, modalApi, shouldFailRead = false;
const loaders = { docx: ledger.wrapReader(readDocxPreview, 'docx'), xlsx: ledger.wrapReader(createXlsxPreviewOperation, 'xlsx') };
async function read(signal) {
  counts.reads++;
  const requestedFormat = format.value;
  if (holdRead) { const pending = holdRead; holdRead = undefined; await pending; }
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
  if (shouldFailRead) { shouldFailRead = false; throw new Error('受控夹具：首次读取失败'); }
  return sources.get(requestedFormat).slice();
}
const FixturePage = defineComponent({
  setup() {
    const [Modal, api] = useShennongModal({
      title: '文档查看', class: 'preview-gate-dialog', contentClass: 'preview-gate-body',
      showCancelButton: false, showConfirmButton: false, fullscreenButton: true, footer: false,
      onOpenChange: (open) => { active.value = open; },
    });
    modalApi = api;
    return () => h(Modal, {}, { default: () => h(ShennongDocumentPreview, {
      active: active.value, sourceKey: sourceKey.value, format: format.value, limits: limits.value,
      read,
      loaders, canDownload: true, title: '测试文档',
      onReady: () => counts.ready++, onError: () => counts.errors++, onDownload: () => counts.downloads++,
    }) });
  },
});
const Idle = defineComponent({ render: () => h('div', 'idle') });
const ConsumerRoot = defineComponent({ setup() {
  const { tokens } = useAntdDesignTokens();
  return () => h(ConfigProvider, { theme: { algorithm: isDark.value ? theme.darkAlgorithm : theme.defaultAlgorithm, token: { zIndexPopupBase: tokens.zIndexPopupBase, colorTextBase: isDark.value ? '#fff' : 'rgb(50, 54, 57)' } } }, {
    default: () => h(AntApp, {}, { default: () => [h(ThemeProbe), h(KeepAlive, {}, { default: () => mounted.value ? h(FixturePage) : h(Idle) })] }),
  });
} });
const app = createApp(ConsumerRoot);
async function initialize() {
  await setupI18n(app, { defaultLocale: 'zh-CN', missingWarn: false });
  app.mount('#app');
  window.jointPreview = {
  async prepare() {
    sources.set('xlsx', new Uint8Array(await (await fetch('./fixture.xlsx')).arrayBuffer()));
    const paragraph = (text) => ({ type: 'paragraph', children: [{ type: 'text', text }] });
    const fixtureCanvas = document.createElement('canvas'); fixtureCanvas.width = 3; fixtureCanvas.height = 2;
    const context = fixtureCanvas.getContext('2d'); context.fillStyle = '#ef4444'; context.fillRect(0, 0, 3, 2);
    const images = ['png', 'jpeg'].map((format) => ({ format, bytes: Uint8Array.from(atob(fixtureCanvas.toDataURL(`image/${format}`).split(',')[1]), (char) => char.charCodeAt(0)) }));
    fixtureCanvas.width = 0; fixtureCanvas.height = 0;
    const word = await generateWordDocument({ title: '真实文档', pages: [{ size: 'A4', orientation: 'portrait', marginsMm: { top: 10, right: 10, bottom: 10, left: 10 }, blocks: [
      paragraph('免疫时间表：组织与养殖批次'), ...Array.from({ length: 30 }, (_, index) => paragraph(`preview-body-${index}`)),
      { type: 'table', columnWidthsPercent: [50, 50], borders: true, rows: [{ cells: [{ children: [paragraph('table-left'), paragraph('免疫项目')] }, { children: [paragraph('table-right'), paragraph('计划日期：2026年10月09日')] }] }] },
      ...images.map(({ bytes, format }) => ({ type: 'paragraph', children: [{ type: 'image', bytes, format, widthPx: 40, heightPx: 40, alt: `internal-picture-${format}` }] })),
    ] }] });
    sources.set('docx', new Uint8Array(await word.arrayBuffer()));
    const hashes = {};
    for (const [kind, bytes] of sources) hashes[kind] = { bytes: bytes.length, sha256: [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((value) => value.toString(16).padStart(2, '0')).join('') };
    return hashes;
  },
  async open(kind, overrides) { format.value = kind; limits.value = overrides; sourceKey.value = `${kind}-${crypto.randomUUID()}`; modalApi.open(); active.value = true; await nextTick(); },
  close: () => modalApi.close(),
  async replace(kind) { format.value = kind; sourceKey.value = `${kind}-${crypto.randomUUID()}`; await nextTick(); },
  async setLimits(value) { limits.value = value; await nextTick(); },
  async setTheme(value) { isDark.value = value === 'dark'; await nextTick(); },
  failNextRead() { shouldFailRead = true; },
  maximize: () => modalApi.setState({ fullscreen: true }),
  restore: () => modalApi.setState({ fullscreen: false }),
  holdNextRead() { holdRead = new Promise((resolve) => { releaseRead = resolve; }); },
  releaseRead: () => { releaseRead?.(); releaseRead = undefined; },
  async deactivate() { mounted.value = false; await nextTick(); },
  async reactivate() { mounted.value = true; await nextTick(); },
  unmount: () => app.unmount(),
  snapshot: () => ({ ...ledger.snapshot(), counts: { ...counts }, fullscreen: modalApi.store.state.fullscreen }),
  };
}
initialize().catch((cause) => { window.jointPreviewInitializationError = String(cause); throw cause; });
