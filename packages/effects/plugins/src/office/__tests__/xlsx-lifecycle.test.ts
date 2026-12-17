import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readXlsxWorkbook } from '../read-xlsx-workbook';
import { createXlsxFixture } from './xlsx-fixture';

const { loadEngine, readCell } = vi.hoisted(() => ({
  loadEngine: vi.fn(),
  readCell: vi.fn(),
}));
vi.mock('exceljs/dist/exceljs.js', () => ({
  default: {
    Workbook: class {
      worksheets = [{}];
      xlsx = { load: (buffer: ArrayBuffer) => loadEngine(buffer) };
      getWorksheet() {
        return { getCell: readCell };
      }
    },
  },
}));
beforeEach(() => {
  loadEngine.mockReset().mockResolvedValue(undefined);
  readCell.mockReset().mockReturnValue({ address: 'A1', value: 7 });
});

describe('XLSX engine lifecycle without late partial results', () => {
  it('rejects cancellation after engine load starts, even if the engine completes', async () => {
    let announceLoad!: () => void;
    let finishLoad!: () => void;
    const entered = new Promise<void>((resolve) => {
      announceLoad = resolve;
    });
    loadEngine.mockImplementation(() => {
      announceLoad();
      return new Promise<void>((resolve) => {
        finishLoad = resolve;
      });
    });
    const controller = new AbortController();
    const pending = readXlsxWorkbook(
      createXlsxFixture(
        '<sheetData><row r="1"><c r="A1"><v>7</v></c></row></sheetData>',
      ),
      { signal: controller.signal },
    );
    await entered;
    controller.abort();
    finishLoad();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(loadEngine).toHaveBeenCalledTimes(1);
    expect(readCell).not.toHaveBeenCalled();
  });
  it('rejects cancellation during row conversion without exposing partial sheets', async () => {
    const controller = new AbortController();
    readCell.mockImplementation(() => {
      controller.abort();
      return { address: 'A1', value: 7 };
    });
    await expect(
      readXlsxWorkbook(
        createXlsxFixture(
          '<sheetData><row r="260"><c r="A260"><v>7</v></c></row></sheetData>',
        ),
        { signal: controller.signal },
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(readCell.mock.calls.length).toBeLessThan(260);
  });
  it('preserves unknown engine failures and allows a fresh independent retry', async () => {
    const failure = new Error('Engine failure fixture');
    const buffer = createXlsxFixture(
      '<sheetData><row r="1"><c r="A1"><v>7</v></c></row></sheetData>',
    );
    loadEngine.mockRejectedValueOnce(failure);
    await expect(readXlsxWorkbook(buffer)).rejects.toBe(failure);
    expect((await readXlsxWorkbook(buffer)).sheets[0]?.rows).toEqual([[7]]);
    expect(loadEngine).toHaveBeenCalledTimes(2);
  });
});
