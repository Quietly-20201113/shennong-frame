<script setup lang="ts">
import { computed, ref, watch } from 'vue';

import { theme, Upload } from 'ant-design-vue';

const props = defineProps<{
  accept: string;
  acceptedTypes: string[];
  beforeUpload: (file: File, selectedFiles: File[]) => boolean;
  buttonText: string;
  disabled: boolean;
  isFull: boolean;
  isUploading: boolean;
  maxCount: number;
  maxSizeMb: number;
  multiple: boolean;
  selectionHint?: string;
}>();
const emit = defineEmits<{ reject: [files: File[]] }>();

const { token } = theme.useToken();
const isDragging = ref(false);
const isUnavailable = computed(() => props.disabled || props.isFull);
const selectionLabel = computed(() =>
  props.multiple ? '图片附件上传区（可多选）' : '图片附件上传区（一次一张）',
);
const prompt = computed(() => {
  if (props.isUploading) return '图片上传中，请稍候';
  if (props.isFull) return '已达图片数量上限，可移除后继续添加';
  if (props.disabled) return '当前不可添加图片';
  return isDragging.value ? '松开即可添加图片' : '拖拽图片到此处，或点击选择';
});
const formatLabel = computed(() =>
  props.acceptedTypes
    .map((acceptedType) => acceptedType.replace(/^image\//i, '').replace(/^\./, '').toUpperCase())
    .join('、'),
);
const zoneStyle = computed(() => ({
  '--sn-upload-background': token.value.colorFillAlter,
  '--sn-upload-border': token.value.colorBorder,
  '--sn-upload-focus': token.value.colorPrimary,
  '--sn-upload-highlight': token.value.colorPrimaryBg,
  '--sn-upload-text': token.value.colorText,
}));

watch(isUnavailable, (unavailable) => {
  if (unavailable) isDragging.value = false;
});

function hasFiles(event: DragEvent) {
  return Array.from(event.dataTransfer?.types ?? []).includes('Files');
}

function handleDrag(event: DragEvent) {
  if (!hasFiles(event)) return;
  event.preventDefault();
  isDragging.value = !isUnavailable.value;
  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = isUnavailable.value ? 'none' : 'copy';
  }
}

function handleDragLeave(event: DragEvent) {
  const target = event.currentTarget as HTMLElement;
  if (event.relatedTarget instanceof Node && target.contains(event.relatedTarget)) return;
  isDragging.value = false;
}

function handleDrop(event: DragEvent) {
  if (hasFiles(event)) event.preventDefault();
  // Ant Upload owns selection and beforeUpload; this guard only prevents file navigation.
  isDragging.value = false;
}

function handleReject(files: File[]) {
  if (!isUnavailable.value) emit('reject', files);
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key !== ' ' || isUnavailable.value || event.defaultPrevented) return;
  const target = event.target;
  if (target instanceof HTMLElement && target.getAttribute('role') === 'button') {
    event.preventDefault();
    target.click();
  }
}
</script>

<template>
  <div
    data-shennong-image-upload-dropzone
    role="group"
    class="shennong-image-upload-dropzone"
    :aria-busy="isUploading"
    :aria-disabled="isUnavailable"
    :aria-label="selectionLabel"
    :class="{ 'is-dragging': isDragging, 'is-unavailable': isUnavailable }"
    :style="zoneStyle"
    @dragenter="handleDrag"
    @dragover="handleDrag"
    @dragleave="handleDragLeave"
    @drop="handleDrop"
    @keydown="handleKeydown"
  >
    <Upload
      type="drag"
      :accept="accept"
      :before-upload="beforeUpload"
      :disabled="isUnavailable"
      :multiple="multiple"
      :show-upload-list="false"
      @reject="handleReject"
    >
      <div class="shennong-image-upload-dropzone-content">
        <svg aria-hidden="true" viewBox="0 0 24 24" class="shennong-image-upload-dropzone-icon">
          <path d="M12 16V4m-4 4 4-4 4 4M4 15v5h16v-5" />
        </svg>
        <strong>{{ prompt }}</strong>
        <span class="shennong-image-upload-dropzone-choose">{{ buttonText }}</span>
        <span v-if="selectionHint !== undefined">{{ selectionHint }}</span>
        <span v-else>支持 {{ formatLabel }}，单张不超过 {{ maxSizeMb }} MB，最多 {{ maxCount }} 张</span>
        <span>{{ multiple ? '可多选图片' : '一次选择一张，可继续添加' }}</span>
      </div>
    </Upload>
  </div>
</template>

<style scoped>
.shennong-image-upload-dropzone {
  color: var(--sn-upload-text);
  margin-bottom: 12px;
  min-width: 0;
  width: 100%;
}

.shennong-image-upload-dropzone :deep(.ant-upload-drag) {
  background: var(--sn-upload-background);
  border-color: var(--sn-upload-border);
  color: inherit;
  width: 100%;
}

.shennong-image-upload-dropzone :deep(.ant-upload-btn) {
  box-sizing: border-box;
  min-height: 176px;
  padding: 16px;
}

.shennong-image-upload-dropzone :deep(.ant-upload-btn:focus-visible) {
  outline: 2px solid var(--sn-upload-focus);
  outline-offset: 2px;
}

.shennong-image-upload-dropzone.is-dragging :deep(.ant-upload-drag) {
  background: var(--sn-upload-highlight);
  border-color: var(--sn-upload-focus);
}

.shennong-image-upload-dropzone-content {
  align-items: center;
  display: flex;
  flex-direction: column;
  gap: 8px;
  line-height: 1.5;
  overflow-wrap: anywhere;
  text-align: center;
}

.shennong-image-upload-dropzone-icon {
  fill: none;
  height: 24px;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.5;
  width: 24px;
}

.shennong-image-upload-dropzone-choose {
  border: 1px solid var(--sn-upload-border);
  border-radius: 6px;
  display: inline-flex;
  min-height: 44px;
  padding: 10px 20px;
}

.shennong-image-upload-dropzone.is-unavailable :deep(.ant-upload-drag) {
  cursor: not-allowed;
}
</style>
