import type { XlsxRange } from './xlsx-ranges';
import type { XlsxReadLimits } from './xlsx-types';
import { assertXlsxBudget, assertXlsxNotAborted } from './xlsx-budget';
import { readXlsxPosition, readXlsxRange } from './xlsx-ranges';
import { parseXlsxNumber, parseXlsxUtcDate } from './xlsx-scalar-values';
import { getSheetElements } from './xlsx-xml';

export type XlsxCellSource = {
  address: string;
  row: number;
  column: number;
  valueText?: string;
  cellType: string;
  hasFormula: boolean;
};
export type XlsxSheetSource = {
  name: string;
  path: string;
  rows: number;
  columns: number;
  cells: Map<string, XlsxCellSource>;
  merges: XlsxRange[];
};
export type XlsxMetadataBudget = {
  merges: number;
  validationRanges: number;
  metadataCells: number;
  matrixCells: number;
  sourceCells: number;
};

function readCellSource(
  cell: Element,
  rowNumber: number,
  limits: XlsxReadLimits,
) {
  const address = cell.getAttribute('r') ?? '';
  if (!/^[A-Z]{1,3}[1-9]\d*$/.test(address))
    throw new TypeError('Invalid cell coordinate');
  const position = readXlsxPosition(address, limits);
  if (position.row !== rowNumber)
    throw new TypeError('Cell and row coordinates disagree');
  const cellType = cell.getAttribute('t') ?? 'n';
  const hasFormula = getSheetElements(cell, 'f').length > 0;
  const values = getSheetElements(cell, 'v');
  if (
    values.length > 1 ||
    !['n', 's', 'str', 'inlineStr', 'b', 'd', 'e'].includes(cellType)
  )
    throw new TypeError('Unsupported XLSX cell value');
  if (cellType === 'e') throw new TypeError('Workbook contains error cells');
  const valueText = values[0]?.textContent ?? undefined;
  if (
    hasFormula &&
    (valueText === undefined ||
      !['str', 'b', 'n', 's', 'd'].includes(cellType) ||
      (valueText === '' && cellType !== 'str'))
  )
    throw new TypeError('Formula has no valid cached result');
  if (valueText !== undefined && cellType === 'n') parseXlsxNumber(valueText);
  if (valueText !== undefined && cellType === 'd') parseXlsxUtcDate(valueText);
  if (
    valueText !== undefined &&
    cellType === 'b' &&
    !['0', '1'].includes(valueText)
  )
    throw new TypeError('Invalid boolean cell');
  return { address, ...position, valueText, cellType, hasFormula };
}

function inspectMerges(
  document: Document,
  limits: XlsxReadLimits,
  budget: XlsxMetadataBudget,
) {
  const elements = getSheetElements(document, 'mergeCell');
  assertXlsxBudget(elements.length, limits.maxMergesPerSheet, 'sheet merges');
  budget.merges += elements.length;
  assertXlsxBudget(budget.merges, limits.maxMerges, 'workbook merges');
  const merges = elements.map((element) =>
    readXlsxRange(element.getAttribute('ref') ?? '', limits),
  );
  for (let index = 0; index < merges.length; index++) {
    const current = merges[index]!;
    for (const previous of merges.slice(0, index))
      if (
        current.first.row <= previous.last.row &&
        current.last.row >= previous.first.row &&
        current.first.column <= previous.last.column &&
        current.last.column >= previous.first.column
      )
        throw new TypeError('Overlapping XLSX merges');
  }
  return merges;
}

function inspectValidations(
  document: Document,
  limits: XlsxReadLimits,
  budget: XlsxMetadataBudget,
) {
  let sheetRanges = 0;
  for (const validation of getSheetElements(document, 'dataValidation')) {
    const refs = (validation.getAttribute('sqref') ?? '').trim().split(/\s+/);
    for (const ref of refs) {
      const range = readXlsxRange(ref, limits);
      sheetRanges++;
      budget.validationRanges++;
      budget.metadataCells += range.cells;
      assertXlsxBudget(
        sheetRanges,
        limits.maxValidationRangesPerSheet,
        'sheet validation ranges',
      );
      assertXlsxBudget(
        budget.validationRanges,
        limits.maxValidationRanges,
        'workbook validation ranges',
      );
      assertXlsxBudget(
        budget.metadataCells,
        limits.maxMetadataCells,
        'metadata cells',
      );
    }
  }
}

export function inspectXlsxSheet(
  document: Document,
  name: string,
  path: string,
  limits: XlsxReadLimits,
  budget: XlsxMetadataBudget,
  signal?: AbortSignal,
): XlsxSheetSource {
  const cells = new Map<string, XlsxCellSource>();
  let rows = 0;
  let columns = 0;
  const rowNumbers = new Set<number>();
  for (const row of getSheetElements(document, 'row')) {
    assertXlsxNotAborted(signal);
    const rowNumber = Number(row.getAttribute('r'));
    assertXlsxBudget(rowNumber, limits.maxRows, 'rows');
    if (rowNumber === 0 || rowNumbers.has(rowNumber))
      throw new TypeError('Invalid or duplicate XLSX row');
    rowNumbers.add(rowNumber);
    for (const cell of getSheetElements(row, 'c')) {
      const source = readCellSource(cell, rowNumber, limits);
      if (cells.has(source.address)) throw new TypeError('Duplicate XLSX cell');
      // Blank styled cells still create engine cells even when excluded from output.
      budget.sourceCells++;
      assertXlsxBudget(budget.sourceCells, limits.maxCells, 'source cells');
      cells.set(source.address, source);
      if (
        source.valueText !== undefined ||
        getSheetElements(cell, 'is').length > 0
      ) {
        rows = Math.max(rows, source.row);
        columns = Math.max(columns, source.column);
      }
    }
  }
  // Column metadata creates sparse engine arrays even without any cell values.
  for (const column of getSheetElements(document, 'col')) {
    const first = Number(column.getAttribute('min'));
    const last = Number(column.getAttribute('max'));
    assertXlsxBudget(first, limits.maxColumns, 'column metadata');
    assertXlsxBudget(last, limits.maxColumns, 'column metadata');
    if (first < 1 || last < first) throw new TypeError('Invalid column range');
  }
  const merges = inspectMerges(document, limits, budget);
  for (const merge of merges) {
    rows = Math.max(rows, merge.last.row);
    columns = Math.max(columns, merge.last.column);
  }
  inspectValidations(document, limits, budget);
  budget.matrixCells += rows * columns;
  assertXlsxBudget(budget.matrixCells, limits.maxCells, 'matrix cells');
  return { name, path, rows, columns, cells, merges };
}
