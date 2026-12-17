<script setup lang="ts">
import type { ShennongDocumentPreviewProps } from './types';

import { computed, nextTick, onActivated, onDeactivated, onUnmounted, ref, watch } from 'vue';
import { Alert, Button, Empty, Spin, theme } from 'ant-design-vue';

import { buildDocumentPreviewSrcdoc, resolvePreviewLimits } from './preview-contract';
import { useDocumentPreview } from './use-document-preview';
import WorkbookGrid from './workbook-grid.vue';

defineOptions({ name: 'ShennongDocumentPreview' });
const props = withDefaults(defineProps<ShennongDocumentPreviewProps>(), { title: '文件查看', canDownload: false });
const emit = defineEmits<{ error: [cause: unknown]; ready: []; download: [] }>();
const { token } = theme.useToken();
const themeVariables = computed(() => ({
  '--sn-document-preview-text': token.value.colorText,
  '--sn-document-preview-text-secondary': token.value.colorTextSecondary,
  '--sn-document-preview-border': token.value.colorBorder,
  '--sn-document-preview-bg-container': token.value.colorBgContainer,
}));
const preview = useDocumentPreview(props, (cause) => emit('error', cause), () => emit('ready'));
const { status, result, page, pageNumber, isRendering } = preview;
const viewport = ref<HTMLElement>();
const canvas = ref<HTMLCanvasElement>();
const srcdoc = computed(() => result.value?.format === 'docx' ? buildDocumentPreviewSrcdoc(result.value.html, result.value.css, result.value.scopeClass) : '');
let observer: ResizeObserver | undefined;
function clearCanvas(element?: HTMLCanvasElement) { if (element) { element.width = 0; element.height = 0; } }
watch(page, async (current, _previous, onCleanup) => {
  clearCanvas(canvas.value);
  await nextTick();
  if (!current || page.value !== current || !canvas.value) return;
  const element = canvas.value;
  onCleanup(() => clearCanvas(element));
  element.width = current.widthPx;
  element.height = current.heightPx;
  try {
    const context = element.getContext('2d');
    if (!context) throw new Error('文件页面无法显示');
    context.putImageData(new ImageData(new Uint8ClampedArray(current.rgba), current.widthPx, current.heightPx), 0, 0);
    emit('ready');
  } catch (cause) { preview.failDisplay(cause); }
}, { flush: 'post' });
watch(viewport, (element) => {
  observer?.disconnect();
  if (!element) return;
  preview.fit(element.clientWidth);
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver((entries) => { if (viewport.value === element) preview.fit(entries[0]?.contentRect.width ?? 0); });
    observer.observe(element);
  }
}, { flush: 'post' });
onActivated(preview.activate);
onDeactivated(() => observer?.disconnect());
onUnmounted(() => { observer?.disconnect(); clearCanvas(canvas.value); });
defineExpose({ dispose: preview.dispose });
</script>

<template>
  <section class="sn-document-preview" :style="themeVariables" :aria-label="title" :aria-busy="status === 'loading' || isRendering">
    <div class="sn-document-preview__toolbar">
      <strong>{{ title }}</strong>
      <Button v-if="canDownload" @click="emit('download')">下载原文件</Button>
    </div>
    <div v-if="status === 'loading'" class="sn-document-preview__state" role="status"><Spin /><span>文件读取中，请稍候</span></div>
    <div v-else-if="status === 'error'" class="sn-document-preview__state">
      <Alert type="error" show-icon message="文件暂时无法查看，请重试或下载原文件" />
      <Button @click="preview.open">重新查看</Button>
    </div>
    <Empty v-else-if="status === 'empty'" description="文件暂无内容" class="sn-document-preview__state" />
    <template v-else-if="result?.format === 'pdf'">
      <div class="sn-document-preview__toolbar" aria-label="文件页码与大小">
        <Button aria-label="上一页" :disabled="pageNumber <= 1" @click="preview.renderPage(pageNumber - 1)">上一页</Button>
        <span>{{ pageNumber }} / {{ result.pageCount }} 页</span>
        <Button aria-label="下一页" :disabled="pageNumber >= result.pageCount" @click="preview.renderPage(pageNumber + 1)">下一页</Button>
        <Button @click="preview.zoom(1)">适合宽度</Button>
        <Button @click="preview.zoom(0.5)">缩小</Button>
        <Button @click="preview.zoom(1.5)">放大</Button>
      </div>
      <div ref="viewport" class="sn-document-preview__viewport" tabindex="0" aria-label="文件内容">
        <div v-if="isRendering" role="status"><Spin /><span>页面读取中</span></div>
        <canvas v-if="page" ref="canvas" :aria-label="`第 ${pageNumber} 页`" />
      </div>
    </template>
    <iframe v-else-if="result?.format === 'docx'" class="sn-document-preview__document" sandbox="" :srcdoc="srcdoc" :title="title" referrerpolicy="no-referrer" />
    <WorkbookGrid v-else-if="result?.format === 'xlsx'" :sheets="result.sheets" :limits="resolvePreviewLimits(limits)" />
  </section>
</template>
