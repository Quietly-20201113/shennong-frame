import type { XlsxReadLimits } from '../../office/xlsx-types';
import type { PreviewRequest, XlsxPreviewHandle, XlsxPreviewLimits } from '../types';
import { readXlsxWorkbook } from '../../office/read-xlsx-workbook';
import { DEFAULT_XLSX_LIMITS } from '../../office/xlsx-budget';
import { resolvePreviewLimits, snapshotPreviewBytes } from '../budget';
import { createPreviewOperation } from '../operation';
import { projectXlsxValues } from './projection';

export type { PreviewDisposable, PreviewReadOperation, PreviewReader, PreviewRequest, XlsxPreviewHandle, XlsxPreviewLimits } from '../types';

const DEFAULT_LIMITS: XlsxPreviewLimits = {
  ...DEFAULT_XLSX_LIMITS,
  maxCellCodePoints: 32767,
  maxTotalCodePoints: 4000000,
};

export function createXlsxPreviewOperation(request: PreviewRequest<XlsxPreviewLimits>) {
  const limits = resolvePreviewLimits(DEFAULT_LIMITS, request.limits);
  let snapshot: ArrayBuffer | undefined = snapshotPreviewBytes(request.bytes, limits.maxInputBytes);
  return createPreviewOperation<XlsxPreviewHandle>(request.signal, async (context) => {
    context.own(() => { snapshot = undefined; });
    // Do not pass projection-only options into the unchanged import reader.
    const { maxCellCodePoints: _cell, maxTotalCodePoints: _total, ...readerLimits } = limits;
    context.assertActive();
    const workbook = await readXlsxWorkbook(snapshot!, { signal: context.signal, limits: readerLimits satisfies XlsxReadLimits });
    try {
      context.assertActive();
      const sheets = await projectXlsxValues(workbook, limits, context);
      return { format: 'xlsx', sheets, dispose: context.dispose };
    } finally {
      for (const sheet of workbook.sheets) {
        for (const row of sheet.rows) row.length = 0;
        sheet.rows.length = 0;
      }
      workbook.sheets.length = 0;
    }
  });
}
