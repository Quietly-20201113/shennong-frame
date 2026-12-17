export interface ShennongReportDownloadResult {
  blob: Blob;
  fileName?: string;
}

export interface ShennongReportPreviewProps {
  download?: (html: string) => Promise<Blob | ShennongReportDownloadResult>;
  downloadLabel?: string;
  fileName?: string;
  html: string;
  loading?: boolean;
  previewTitle: string;
  printLabel?: string;
}
