<script setup lang="ts">
import type {
  ShennongReportDownloadResult,
  ShennongReportPreviewProps,
} from './types';

import { ref, watch } from 'vue';

import { Alert, Button, Spin } from 'ant-design-vue';

defineOptions({ name: 'ShennongReportPreview' });

const props = withDefaults(defineProps<ShennongReportPreviewProps>(), {
  download: undefined,
  downloadLabel: '下载',
  fileName: '业务报表.pdf',
  loading: false,
  printLabel: '打印',
});

const emit = defineEmits<{
  downloaded: [fileName: string];
  error: [error: Error];
  printed: [];
}>();

const errorMessage = ref('');
const isDownloading = ref(false);

watch(
  () => props.html,
  () => {
    errorMessage.value = '';
  },
);

function resolveError(error: unknown, fallback: string) {
  return error instanceof Error ? error : new Error(fallback);
}

function printReport() {
  if (!props.html) return;
  const reportWindow = window.open('', '_blank');
  if (!reportWindow) {
    const error = new Error('浏览器阻止了打印窗口，请允许弹出窗口后重试');
    errorMessage.value = error.message;
    emit('error', error);
    return;
  }
  reportWindow.opener = null;
  reportWindow.document.write(props.html);
  reportWindow.document.close();
  reportWindow.addEventListener('load', () => reportWindow.print(), {
    once: true,
  });
  emit('printed');
}

async function downloadReport() {
  if (!props.download || !props.html || isDownloading.value) return;
  isDownloading.value = true;
  errorMessage.value = '';
  try {
    const response = await props.download(props.html);
    const result: ShennongReportDownloadResult =
      response instanceof Blob ? { blob: response } : response;
    const fileName = result.fileName || props.fileName;
    const url = URL.createObjectURL(result.blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    anchor.click();
    URL.revokeObjectURL(url);
    emit('downloaded', fileName);
  } catch (error) {
    const resolvedError = resolveError(error, '报表下载失败，请重试');
    errorMessage.value = resolvedError.message;
    emit('error', resolvedError);
  } finally {
    isDownloading.value = false;
  }
}
</script>

<template>
  <Spin :spinning="loading">
    <div
      :style="{
        display: 'flex',
        flexWrap: 'wrap',
        gap: '8px',
        justifyContent: 'flex-end',
        marginBottom: '12px',
      }"
    >
      <Button type="primary" :disabled="!html" @click="printReport">
        {{ printLabel }}
      </Button>
      <Button
        v-if="download"
        :disabled="!html"
        :loading="isDownloading"
        @click="downloadReport"
      >
        {{ downloadLabel }}
      </Button>
      <slot name="actions" :disabled="!html || loading" />
    </div>
    <Alert
      v-if="errorMessage"
      :message="errorMessage"
      show-icon
      type="error"
      :style="{ marginBottom: '12px' }"
    />
    <iframe
      v-if="html"
      :srcdoc="html"
      :title="previewTitle"
      :style="{
        background: 'white',
        border: '1px solid var(--ant-color-border, #d9d9d9)',
        borderRadius: '8px',
        minHeight: 'min(68vh, 800px)',
        width: '100%',
      }"
    />
  </Spin>
</template>
