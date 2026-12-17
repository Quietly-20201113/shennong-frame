import { describe, expect, it } from 'vitest';

import type {
  ShennongImageUploadItem,
  ShennongImageUploadProps,
  ShennongImageUploadResult,
  ShennongImageUploadState,
} from '../../index';

describe('antdv image upload public types', () => {
  it('supports a minimal external consumer contract', () => {
    const item: ShennongImageUploadItem = {
      key: 'opaque-key',
      name: 'image.png',
      status: 'done',
    };
    const upload = async (): Promise<ShennongImageUploadResult> => ({
      key: 'uploaded-key',
    });
    const props: ShennongImageUploadProps = {
      acceptedTypes: ['image/png'],
      maxCount: 1,
      maxSizeMb: 8,
      modelValue: [item],
      upload,
    };
    const state: ShennongImageUploadState = {
      failedCount: 0,
      isUploading: true,
      uploadingCount: 1,
    };

    expect(props.modelValue[0]).toEqual(item);
    expect(state.isUploading).toBe(true);
  });

  it('supports an explicit opt-in selection mode without changing required props', () => {
    const props: ShennongImageUploadProps = {
      acceptedTypes: ['image/png'],
      maxCount: 1,
      maxSizeMb: 8,
      modelValue: [],
      selectionMode: 'dropzone',
      upload: async () => ({ key: 'uploaded-key' }),
    };

    expect(props.selectionMode).toBe('dropzone');
  });

  it('accepts optional guidance and full-name display without changing the selection contract', () => {
    const props: ShennongImageUploadProps = {
      acceptedTypes: ['image/gif'], maxCount: 3, maxSizeMb: Infinity, modelValue: [], multiple: false,
      selectionHint: '支持 GIF，每次选择一张，最多3张', showFullName: true,
      upload: async () => ({ key: 'uploaded-key' }),
    };
    expect(props.selectionHint).toBe('支持 GIF，每次选择一张，最多3张');
    expect(props.showFullName).toBe(true);
    expect(props.multiple).toBe(false);
  });
});
