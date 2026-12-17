import type { XlsxReadLimits } from './xlsx-types';
import { assertXlsxBudget } from './xlsx-budget';

const ALPHABET_LENGTH = 26;
const LETTER_OFFSET = 64;
export type XlsxPosition = { row: number; column: number };
export type XlsxRange = {
  first: XlsxPosition;
  last: XlsxPosition;
  cells: number;
};

export function readXlsxPosition(
  address: string,
  limits: XlsxReadLimits,
): XlsxPosition {
  const match = /^\$?([A-Z]{1,3})\$?([1-9]\d*)$/.exec(address);
  if (!match) throw new TypeError('Unsupported XLSX coordinate');
  let column = 0;
  for (const letter of match[1]!)
    column = column * ALPHABET_LENGTH + letter.charCodeAt(0) - LETTER_OFFSET;
  const row = Number(match[2]);
  assertXlsxBudget(row, limits.maxRows, 'rows');
  assertXlsxBudget(column, limits.maxColumns, 'columns');
  return { row, column };
}

export function readXlsxRange(
  address: string,
  limits: XlsxReadLimits,
): XlsxRange {
  const parts = address.split(':');
  if (parts.length > 2 || !parts[0])
    throw new TypeError('Unsupported XLSX range');
  const first = readXlsxPosition(parts[0], limits);
  const last = readXlsxPosition(parts[1] ?? parts[0], limits);
  if (last.row < first.row || last.column < first.column)
    throw new TypeError('Reversed XLSX range');
  return {
    first,
    last,
    cells: (last.row - first.row + 1) * (last.column - first.column + 1),
  };
}

export function isXlsxMergeSlave(position: XlsxPosition, merges: XlsxRange[]) {
  return merges.some(
    ({ first, last }) =>
      position.row >= first.row &&
      position.row <= last.row &&
      position.column >= first.column &&
      position.column <= last.column &&
      (position.row !== first.row || position.column !== first.column),
  );
}

export function splitDefinedRanges(text: string) {
  const ranges: string[] = [];
  let start = 0;
  let quoted = false;
  for (let index = 0; index < text.length; index++) {
    if (text[index] === "'") {
      if (quoted && text[index + 1] === "'") index++;
      else quoted = !quoted;
    } else if (text[index] === ',' && !quoted) {
      ranges.push(text.slice(start, index));
      start = index + 1;
    }
  }
  if (quoted) throw new TypeError('Invalid named XLSX range');
  ranges.push(text.slice(start));
  // ExcelJS parses the original segments, so trimming would validate different bytes.
  if (ranges.some((range) => range !== range.trim()))
    throw new TypeError('Unsupported whitespace in named XLSX range');
  return ranges;
}
