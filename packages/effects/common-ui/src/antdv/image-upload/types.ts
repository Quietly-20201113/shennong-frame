export type ShennongImageUploadStatus = 'done' | 'error' | 'uploading';

export interface ShennongImageUploadItem {
  errorMessage?: string;
  key: string;
  name: string;
  percent?: number;
  status?: ShennongImageUploadStatus;
  url?: string;
}

export interface ShennongImageUploadResult {
  key: string;
  name?: string;
  url?: string;
}

export interface ShennongImageUploadState {
  failedCount: number;
  isUploading: boolean;
  uploadingCount: number;
}

export interface ShennongImageUploadProps {
  acceptedTypes: string[];
  buttonText?: string;
  disabled?: boolean;
  maxCount: number;
  maxSizeMb: number;
  modelValue: ShennongImageUploadItem[];
  multiple?: boolean;
  resolvePreview?: (item: ShennongImageUploadItem) => Promise<string>;
  selectionHint?: string;
  selectionMode?: 'compact' | 'dropzone';
  showFullName?: boolean;
  upload: (
    file: File,
    reportProgress: (percent: number) => void,
  ) => Promise<ShennongImageUploadResult>;
}
