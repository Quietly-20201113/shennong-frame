<script setup lang="ts">
import type {
  ShennongImageUploadItem,
  ShennongImageUploadProps,
  ShennongImageUploadState,
} from './types';

import { computed, onBeforeUnmount, ref, watch } from 'vue';

import {
  Button,
  Image,
  Popconfirm,
  Popover,
  Progress,
  Spin,
  Upload,
} from 'ant-design-vue';

import ImageUploadDropzone from './image-upload-dropzone.vue';

defineOptions({ name: 'ShennongImageUpload' });

const props = withDefaults(defineProps<ShennongImageUploadProps>(), {
  buttonText: '选择图片',
  disabled: false,
  multiple: false,
  resolvePreview: undefined,
  selectionMode: 'compact',
  showFullName: false,
});

const emit = defineEmits<{
  remove: [item: ShennongImageUploadItem];
  statusChange: [state: ShennongImageUploadState];
  'update:modelValue': [items: ShennongImageUploadItem[]];
  uploadError: [file: File, error: Error];
}>();

const TEMPORARY_KEY_PREFIX = 'pending-image-';
const SUCCESS_FEEDBACK_DURATION_MS = 1200;
const items = ref<ShennongImageUploadItem[]>(cloneItems(props.modelValue));
const validationMessage = ref('');
const previewUrl = ref('');
const isPreviewVisible = ref(false);
const previewErrors = ref<Record<string, string>>({});
const previewingKeys = ref(new Set<string>());
const removingKeys = new Set<string>();
const pendingFiles = new Map<string, File>();
const objectUrls = new Map<string, string>();
const currentSelectionFiles = new Set<File>();
const statusMessage = ref('');
let temporarySequence = 0;
let successMessageTimer: ReturnType<typeof setTimeout> | undefined;
let isUnmounted = false;

const accept = computed(() => props.acceptedTypes.join(','));
const uploadingCount = computed(
  () => items.value.filter((item) => item.status === 'uploading').length,
);
const failedCount = computed(
  () => items.value.filter((item) => item.status === 'error').length,
);
const isUploading = computed(() => uploadingCount.value > 0);
const canShowSelect = computed(() => items.value.length < props.maxCount);
const isSelectDisabled = computed(() => props.disabled || isUploading.value);
const isDropzone = computed(() => props.selectionMode === 'dropzone');
const dropzoneEvents = computed(() =>
  isDropzone.value ? { dragover: preventFileOpen, drop: preventFileOpen } : {},
);

function preventFileOpen(event: DragEvent) {
  if (Array.from(event.dataTransfer?.types ?? []).includes('Files')) {
    event.preventDefault();
  }
}

watch(
  [uploadingCount, failedCount],
  ([currentUploadingCount, currentFailedCount]) => {
    if (isUnmounted) return;
    emit('statusChange', {
      failedCount: currentFailedCount,
      isUploading: currentUploadingCount > 0,
      uploadingCount: currentUploadingCount,
    });
  },
  { flush: 'sync', immediate: true },
);

watch(
  () => props.modelValue,
  (nextItems) => {
    items.value = cloneItems(nextItems);
    releaseRemovedObjectUrls(new Set(nextItems.map((item) => item.key)));
  },
  { deep: true },
);

function cloneItems(source: ShennongImageUploadItem[]) {
  return source.map((item) => ({ ...item, status: item.status ?? 'done' }));
}

function emitItems() {
  if (isUnmounted) return;
  emit('update:modelValue', cloneItems(items.value));
}

function showSuccessMessage() {
  if (successMessageTimer) clearTimeout(successMessageTimer);
  statusMessage.value = '图片上传成功';
  successMessageTimer = setTimeout(() => {
    if (!isUnmounted) statusMessage.value = '';
  }, SUCCESS_FEEDBACK_DURATION_MS);
}

function setPreviewVisible(visible: boolean) {
  isPreviewVisible.value = visible;
  if (!visible) previewUrl.value = '';
}

function updateItem(
  key: string,
  updater: (item: ShennongImageUploadItem) => ShennongImageUploadItem,
) {
  items.value = items.value.map((item) =>
    item.key === key ? updater(item) : item,
  );
}

function normalizePercent(percent: number) {
  return Math.min(100, Math.max(0, Math.round(percent)));
}

function matchesAcceptedType(file: File) {
  const fileName = file.name.toLowerCase();
  return props.acceptedTypes.some((acceptedType) => {
    const normalizedType = acceptedType.trim().toLowerCase();
    if (normalizedType.startsWith('.'))
      return fileName.endsWith(normalizedType);
    if (normalizedType.endsWith('/*')) {
      return file.type.toLowerCase().startsWith(normalizedType.slice(0, -1));
    }
    return file.type.toLowerCase() === normalizedType;
  });
}

function validateFile(file: File) {
  if (!matchesAcceptedType(file)) {
    return `请选择以下格式的图片：${props.acceptedTypes.join('、')}`;
  }
  if (file.size > props.maxSizeMb * 1024 * 1024) {
    return `单张图片不能超过 ${props.maxSizeMb} MB`;
  }
  if (items.value.length >= props.maxCount) {
    return `最多上传 ${props.maxCount} 张图片`;
  }
  return '';
}

function createObjectUrl(file: File) {
  if (typeof URL.createObjectURL !== 'function') return undefined;
  return URL.createObjectURL(file);
}

function releaseObjectUrl(key: string) {
  const url = objectUrls.get(key);
  if (!url) return;
  URL.revokeObjectURL(url);
  objectUrls.delete(key);
}

function releaseRemovedObjectUrls(activeKeys: Set<string>) {
  for (const key of objectUrls.keys()) {
    if (!activeKeys.has(key)) releaseObjectUrl(key);
  }
}

async function uploadFile(file: File, existingKey?: string) {
  const itemKey =
    existingKey ??
    `${TEMPORARY_KEY_PREFIX}${Date.now()}-${temporarySequence++}`;
  if (
    items.value.some(
      (item) => item.key === itemKey && item.status === 'uploading',
    )
  ) {
    return;
  }

  pendingFiles.set(itemKey, file);
  if (successMessageTimer) clearTimeout(successMessageTimer);
  statusMessage.value = '';
  let localUrl = objectUrls.get(itemKey);
  if (!localUrl) {
    localUrl = createObjectUrl(file);
    if (localUrl) objectUrls.set(itemKey, localUrl);
  }

  if (existingKey) {
    updateItem(itemKey, (item) => ({
      ...item,
      errorMessage: undefined,
      percent: 0,
      status: 'uploading',
    }));
  } else {
    items.value = [
      ...items.value,
      {
        key: itemKey,
        name: file.name,
        percent: 0,
        status: 'uploading',
        url: localUrl,
      },
    ];
  }
  emitItems();

  try {
    const result = await props.upload(file, (percent) => {
      if (isUnmounted) return;
      updateItem(itemKey, (item) => ({
        ...item,
        percent: normalizePercent(percent),
      }));
      emitItems();
    });
    if (isUnmounted) return;
    const currentIndex = items.value.findIndex((item) => item.key === itemKey);
    if (currentIndex < 0) return;
    const completedItem: ShennongImageUploadItem = {
      key: result.key,
      name: result.name || file.name,
      percent: 100,
      status: 'done',
      url: result.url || localUrl,
    };
    items.value = items.value.map((item, index) =>
      index === currentIndex ? completedItem : item,
    );
    pendingFiles.delete(itemKey);
    if (localUrl) {
      objectUrls.delete(itemKey);
      objectUrls.set(result.key, localUrl);
    }
    emitItems();
    showSuccessMessage();
  } catch (error) {
    if (isUnmounted) return;
    const resolvedError =
      error instanceof Error ? error : new Error('图片上传失败，请重试');
    updateItem(itemKey, (item) => ({
      ...item,
      errorMessage: resolvedError.message,
      status: 'error',
    }));
    emitItems();
    emit('uploadError', file, resolvedError);
  }
}

function handleBeforeUpload(file: File, selectedFiles: File[] = [file]) {
  const isCurrentSelection = currentSelectionFiles.has(file);
  if (isUploading.value && !isCurrentSelection) {
    validationMessage.value = '当前图片上传完成后再选择';
    return false;
  }
  if (!isUploading.value && currentSelectionFiles.size === 0) {
    for (const selectedFile of selectedFiles)
      currentSelectionFiles.add(selectedFile);
  }
  const errorMessage = validateFile(file);
  validationMessage.value = errorMessage;
  currentSelectionFiles.delete(file);
  if (!errorMessage) void uploadFile(file);
  return false;
}

function handleRejectedFiles(files: File[]) {
  validationMessage.value = files.map(validateFile).find(Boolean) || '';
}

function retryUpload(item: ShennongImageUploadItem) {
  const file = pendingFiles.get(item.key);
  if (file) void uploadFile(file, item.key);
}

async function openPreview(item: ShennongImageUploadItem) {
  if (previewingKeys.value.has(item.key)) return;
  previewErrors.value = { ...previewErrors.value, [item.key]: '' };
  let resolvedUrl = item.url;
  if (!resolvedUrl && props.resolvePreview) {
    previewingKeys.value = new Set(previewingKeys.value).add(item.key);
    try {
      resolvedUrl = await props.resolvePreview({ ...item });
      updateItem(item.key, (currentItem) => ({
        ...currentItem,
        url: resolvedUrl,
      }));
      emitItems();
    } catch (error) {
      previewErrors.value = {
        ...previewErrors.value,
        [item.key]:
          error instanceof Error ? error.message : '图片预览加载失败，请重试',
      };
      return;
    } finally {
      const nextKeys = new Set(previewingKeys.value);
      nextKeys.delete(item.key);
      previewingKeys.value = nextKeys;
    }
  }
  if (!resolvedUrl) {
    previewErrors.value = {
      ...previewErrors.value,
      [item.key]: '暂时无法预览这张图片',
    };
    return;
  }
  previewUrl.value = resolvedUrl;
  isPreviewVisible.value = true;
}

function removeItem(item: ShennongImageUploadItem) {
  if (removingKeys.has(item.key)) return;
  removingKeys.add(item.key);
  items.value = items.value.filter(
    (currentItem) => currentItem.key !== item.key,
  );
  pendingFiles.delete(item.key);
  releaseObjectUrl(item.key);
  emitItems();
  emit('remove', { ...item });
  removingKeys.delete(item.key);
}

onBeforeUnmount(() => {
  isUnmounted = true;
  if (successMessageTimer) clearTimeout(successMessageTimer);
  currentSelectionFiles.clear();
  pendingFiles.clear();
  for (const key of [...objectUrls.keys()]) releaseObjectUrl(key);
});
</script>

<template>
  <div
    data-shennong-image-upload
    :aria-busy="isUploading"
    :style="{ maxWidth: '100%', minWidth: 0 }"
    v-on="dropzoneEvents"
  >
    <ImageUploadDropzone
      v-if="isDropzone"
      :accept="accept"
      :accepted-types="acceptedTypes"
      :before-upload="handleBeforeUpload"
      :button-text="buttonText"
      :disabled="isSelectDisabled"
      :is-full="!canShowSelect"
      :is-uploading="isUploading"
      :max-count="maxCount"
      :max-size-mb="maxSizeMb"
      :multiple="multiple"
      :selection-hint="selectionHint"
      @reject="handleRejectedFiles"
    />
    <div
      :style="{
        alignItems: 'stretch',
        display: 'flex',
        flexWrap: 'wrap',
        gap: '12px',
        maxWidth: '100%',
      }"
    >
      <article
        v-for="item in items"
        :key="item.key"
        :data-status="item.status || 'done'"
        :style="{
          border: '1px solid var(--ant-color-border, #d9d9d9)',
          borderRadius: '8px',
          boxSizing: 'border-box',
          display: 'grid',
          gap: '8px',
          minWidth: 0,
          padding: '8px',
          position: 'relative',
          width: 'min(100%, 156px)',
        }"
      >
        <button
          type="button"
          :aria-label="`预览${item.name}`"
          :disabled="item.status === 'uploading'"
          :style="{
            alignItems: 'center',
            background: '#f5f5f5',
            border: 0,
            borderRadius: '6px',
            cursor: item.status === 'uploading' ? 'default' : 'pointer',
            display: 'flex',
            height: '104px',
            justifyContent: 'center',
            overflow: 'hidden',
            padding: 0,
            position: 'relative',
            width: '100%',
          }"
          @click="openPreview(item)"
        >
          <img
            v-if="item.url"
            :alt="item.name"
            :src="item.url"
            :style="{ height: '100%', objectFit: 'cover', width: '100%' }"
          />
          <span v-else>{{
            item.status === 'error' ? '上传失败' : '图片'
          }}</span>
          <span
            v-if="item.status === 'uploading'"
            :style="{
              alignItems: 'center',
              background: 'rgba(255, 255, 255, 0.88)',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
              inset: 0,
              justifyContent: 'center',
              position: 'absolute',
            }"
          >
            <Spin size="small" />
            <strong>正在上传</strong>
            <span v-if="(item.percent || 0) > 0">{{ item.percent }}%</span>
          </span>
        </button>

        <Progress
          v-if="item.status === 'uploading'"
          :percent="item.percent || 0"
          size="small"
          :show-info="true"
        />
        <div
          :title="item.name"
          :style="{
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }"
        >
          {{ item.name }}
        </div>
        <div
          v-if="item.errorMessage || previewErrors[item.key]"
          role="alert"
          :style="{
            color: '#ff4d4f',
            fontSize: '12px',
            overflowWrap: 'anywhere',
          }"
        >
          {{ item.errorMessage || previewErrors[item.key] }}
        </div>
        <div :style="{ display: 'flex', flexWrap: 'wrap', gap: '4px' }">
          <Button
            size="small"
            type="link"
            :aria-label="`预览${item.name}`"
            :disabled="item.status === 'uploading'"
            :loading="previewingKeys.has(item.key)"
            @click="openPreview(item)"
          >
            {{ previewErrors[item.key] ? '重新预览' : '预览' }}
          </Button>
          <Popover v-if="showFullName" title="完整文件名" trigger="click">
            <template #content>
              <span :style="{ display: 'block', maxWidth: 'min(24rem, calc(100vw - 4rem))', overflowWrap: 'anywhere' }">{{ item.name }}</span>
            </template>
            <Button size="small" type="text" :aria-label="`查看${item.name}完整名称`" :style="{ minHeight: '44px' }">
              查看全名
            </Button>
          </Popover>
          <Button
            v-if="item.status === 'error' && pendingFiles.has(item.key)"
            size="small"
            type="link"
            :aria-label="`重新上传${item.name}`"
            @click="retryUpload(item)"
          >
            重试
          </Button>
          <Popconfirm
            v-if="!disabled"
            title="确认从当前表单中移除这张图片吗？"
            ok-text="移除"
            cancel-text="取消"
            @confirm="removeItem(item)"
          >
            <Button
              danger
              :disabled="item.status === 'uploading'"
              size="small"
              type="link"
              :aria-label="`移除${item.name}`"
            >
              移除
            </Button>
          </Popconfirm>
        </div>
      </article>

      <Upload
        v-if="!isDropzone && canShowSelect"
        :accept="accept"
        :before-upload="handleBeforeUpload"
        :disabled="isSelectDisabled"
        :multiple="multiple"
        :show-upload-list="false"
      >
        <Button
          type="dashed"
          :aria-label="buttonText"
          :disabled="isSelectDisabled"
          :loading="isUploading"
          :style="{ minHeight: '44px', width: 'min(100%, 156px)' }"
        >
          {{ isUploading ? `正在上传（${uploadingCount}）` : buttonText }}
        </Button>
      </Upload>
    </div>

    <div
      v-if="isUploading"
      aria-live="polite"
      role="status"
      :style="{
        alignItems: 'center',
        display: 'flex',
        gap: '8px',
        marginTop: '8px',
      }"
    >
      <Spin size="small" />
      <span>正在上传 {{ uploadingCount }} 张图片，请稍候</span>
    </div>
    <div
      v-else-if="statusMessage"
      aria-live="polite"
      role="status"
      :style="{ color: '#389e0d', marginTop: '8px' }"
    >
      {{ statusMessage }}
    </div>

    <div
      v-if="validationMessage"
      role="alert"
      :style="{ color: '#ff4d4f', marginTop: '8px', overflowWrap: 'anywhere' }"
    >
      {{ validationMessage }}
    </div>

    <Image
      v-if="previewUrl"
      :preview="{
        visible: isPreviewVisible,
        onVisibleChange: setPreviewVisible,
      }"
      :src="previewUrl"
      :style="{ display: 'none' }"
    />
  </div>
</template>
