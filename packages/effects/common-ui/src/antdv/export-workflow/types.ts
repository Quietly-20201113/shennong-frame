export interface ShennongExportField {
  defaultSelected?: boolean;
  disabled?: boolean;
  key: string;
  label: string;
}

export interface ShennongExportRunContext {
  fieldKeys: string[];
  reportProgress: (percent: number) => void;
  reportStatus?: (status: ShennongExportStatus) => void;
  signal: AbortSignal;
}

export type ShennongExportStage = 'prepare' | 'read' | 'write' | 'finish';

export interface ShennongExportStatus {
  completedPages?: number;
  completedRecords?: number;
  generatedRows?: number;
  percent?: number;
  stage?: ShennongExportStage;
  totalPages?: number;
  totalRecords?: number;
}

export interface ShennongExportDisplayOptions {
  confirmLeave?: boolean;
  elapsed?: boolean;
  generatedRows?: boolean;
  minimize?: boolean;
  pages?: boolean;
  percent?: boolean;
  records?: boolean;
  stage?: boolean;
}

export interface ShennongExportResult {
  blob: Blob;
  fileName?: string;
}

export type ShennongExportRunner = (
  context: ShennongExportRunContext,
) => Promise<ShennongExportResult>;

export interface ShennongExportWorkflowProps {
  defaultFileName?: string;
  display?: ShennongExportDisplayOptions;
  fields: ShennongExportField[];
  open: boolean;
  run: ShennongExportRunner;
  title?: string;
}
