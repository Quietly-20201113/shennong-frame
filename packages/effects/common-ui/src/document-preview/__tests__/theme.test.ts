import type { ShennongDocumentPreviewProps } from '../types';

import { readFileSync } from 'node:fs';

import { defineComponent, h, ref } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { ConfigProvider, theme } from 'ant-design-vue';

import DocumentPreview from '../document-preview.vue';

const previewStyles = readFileSync('packages/effects/common-ui/src/document-preview/style.css', 'utf8');

const tokenNames = ['colorText', 'colorTextSecondary', 'colorBorder', 'colorBgContainer'] as const;
const variables = ['--sn-document-preview-text', '--sn-document-preview-text-secondary', '--sn-document-preview-border', '--sn-document-preview-bg-container'] as const;
const wrappers: ReturnType<typeof mount>[] = [];
const TokenProbe = defineComponent({
  setup() {
    const { token } = theme.useToken();
    return () => h('output', { 'data-tokens': JSON.stringify(tokenNames.map((name) => token.value[name])) });
  },
});
function harness(isDark = false, isNested = false, format: 'docx' | 'xlsx' = 'xlsx') {
  const dark = ref(isDark);
  const read = vi.fn(async () => new Uint8Array([1]));
  const settings: ShennongDocumentPreviewProps = {
    active: true, sourceKey: 'theme', format, read,
    loaders: {
      xlsx: () => ({ result: Promise.resolve({ format: 'xlsx', sheets: [{ name: '工作表', rows: [['正文']] }], dispose: async () => {} }), dispose: async () => {} }),
      docx: () => ({ result: Promise.resolve({ format: 'docx', html: '<p>原文</p>', css: '.safe p{color:black}', scopeClass: 'safe', dispose: async () => {} }), dispose: async () => {} }),
    },
  };
  const contents = () => [h(TokenProbe), h(DocumentPreview, settings)];
  const root = defineComponent({ setup: () => () => h(ConfigProvider, { theme: { algorithm: dark.value ? theme.darkAlgorithm : theme.defaultAlgorithm } }, {
    default: () => isNested ? h(ConfigProvider, { theme: { algorithm: theme.defaultAlgorithm, token: { colorText: '#123456', colorBgContainer: '#fefefe' } } }, { default: contents }) : contents(),
  }) });
  const wrapper = mount(root, { attachTo: document.body });
  wrappers.push(wrapper);
  return { wrapper, dark, read };
}
function assertTokens(wrapper: ReturnType<typeof mount>) {
  const serialized = wrapper.get('output').attributes('data-tokens');
  if (serialized === undefined) throw new Error('Real token probe is missing');
  const expected: string[] = JSON.parse(serialized);
  const element = wrapper.get('.sn-document-preview').element as HTMLElement;
  expect(variables.map((name) => element.style.getPropertyValue(name))).toEqual(expected);
  return expected;
}
afterEach(async () => { wrappers.splice(0).forEach((wrapper) => wrapper.unmount()); await flushPromises(); });

describe('real ConfigProvider preview theme', () => {
  for (const isDark of [false, true]) it(`keeps the real workbook format notice on the primary token in ${isDark ? 'dark' : 'light'} mode`, async () => {
    const { wrapper } = harness(isDark);
    await flushPromises();
    const tokens = assertTokens(wrapper);
    expect(wrapper.get('.sn-document-preview__notice').text()).toBe('仅显示单元格内容，不保留原表格格式；完整样式请下载查看。');
    const noticeRule = previewStyles.match(/\.sn-document-preview__notice\s*\{([^}]*)\}/)?.[1];
    expect(noticeRule).toContain('color: var(--sn-document-preview-text, #222)');
    const rootRule = previewStyles.match(/\.sn-document-preview\s*\{([^}]*)\}/)?.[1];
    expect(rootRule).toContain('background: var(--sn-document-preview-bg-container, white)');
    const element = wrapper.get('.sn-document-preview').element as HTMLElement;
    expect(element.style.getPropertyValue('--sn-document-preview-text')).toBe(tokens[0]);
  });
  for (const isDark of [false, true]) it(`owns all four real tokens in ${isDark ? 'dark' : 'light'} mode without enabling provider cssVar`, async () => {
    const { wrapper } = harness(isDark);
    await flushPromises();
    assertTokens(wrapper);
    expect(wrapper.get('td').text()).toBe('正文');
  });
  it('updates tokens on live light/dark/light switching without rereading the document', async () => {
    const { wrapper, dark, read } = harness();
    await flushPromises();
    const light = assertTokens(wrapper);
    dark.value = true;
    await flushPromises();
    const darkTokens = assertTokens(wrapper);
    expect(darkTokens).not.toEqual(light);
    dark.value = false;
    await flushPromises();
    expect(assertTokens(wrapper)).toEqual(light);
    expect(read).toHaveBeenCalledOnce();
  });
  it('uses the closest nested provider instead of the outer dark provider', async () => {
    const { wrapper } = harness(true, true);
    await flushPromises();
    const tokens = assertTokens(wrapper);
    expect(tokens[0]).toBe('#123456');
    expect(tokens[3]).toBe('#fefefe');
  });
  it('does not theme or replace the isolated DOCX original on a provider switch', async () => {
    const { wrapper, dark, read } = harness(false, false, 'docx');
    await flushPromises();
    const original = wrapper.get('iframe').attributes('srcdoc');
    expect(original).toContain('background:white;color:#222');
    dark.value = true;
    await flushPromises();
    assertTokens(wrapper);
    expect(wrapper.get('iframe').attributes('srcdoc')).toBe(original);
    expect(wrapper.get('iframe').attributes('sandbox')).toBe('');
    expect(read).toHaveBeenCalledOnce();
  });
});
