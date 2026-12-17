import type { ShennongExportResult } from './types';

export function downloadShennongExport(
  result: ShennongExportResult,
  defaultFileName: string,
) {
  const objectUrl = URL.createObjectURL(result.blob);
  const anchor = document.createElement('a');
  anchor.download = result.fileName || defaultFileName;
  anchor.href = objectUrl;
  anchor.style.display = 'none';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
}
