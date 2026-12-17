import type { WordDocument, WordInline, WordParagraph } from './types';

const A4_SHORT_MM = 210;
const A4_LONG_MM = 297;
const COLUMN_TOTAL_PERCENT = 100;
const COLUMN_TOLERANCE = 0.000001;
const INVALID_XML_TEXT =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u;

function validateText(text: string) {
  if (typeof text !== 'string' || INVALID_XML_TEXT.test(text))
    throw new TypeError('Invalid document text');
}

function validateInline(inline: WordInline) {
  if (inline.type === 'text') {
    validateText(inline.text);
    if (
      inline.fontSizePt !== undefined &&
      (!Number.isFinite(inline.fontSizePt) || inline.fontSizePt <= 0)
    )
      throw new TypeError('Invalid text font size');
  } else if (inline.type === 'image') {
    if (
      !(inline.bytes instanceof Uint8Array) ||
      !['png', 'jpeg'].includes(inline.format)
    )
      throw new TypeError('Invalid image bytes or format');
    if (
      ![inline.widthPx, inline.heightPx].every(
        (dimension) => Number.isFinite(dimension) && dimension > 0,
      )
    )
      throw new TypeError('Invalid image dimensions');
    if (inline.alt !== undefined) validateText(inline.alt);
  } else {
    throw new TypeError('Invalid paragraph inline');
  }
}

function validateParagraph(paragraph: WordParagraph) {
  if (paragraph.type !== 'paragraph' || !Array.isArray(paragraph.children))
    throw new TypeError('Invalid paragraph');
  if (
    paragraph.alignment !== undefined &&
    !['left', 'center', 'right'].includes(paragraph.alignment)
  )
    throw new TypeError('Invalid paragraph alignment');
  paragraph.children.forEach(validateInline);
}

export function validateWordDocument(document: WordDocument) {
  validateText(document.title);
  if (document.fontFamily !== undefined) validateText(document.fontFamily);
  if (!Array.isArray(document.pages) || document.pages.length === 0)
    throw new TypeError('Document requires a page');
  for (const page of document.pages) {
    if (
      page.size !== 'A4' ||
      !['portrait', 'landscape'].includes(page.orientation)
    )
      throw new TypeError('Invalid page size or orientation');
    const width = page.orientation === 'landscape' ? A4_LONG_MM : A4_SHORT_MM;
    const height = page.orientation === 'landscape' ? A4_SHORT_MM : A4_LONG_MM;
    const { top, right, bottom, left } = page.marginsMm;
    if (
      ![top, right, bottom, left].every(
        (margin) => Number.isFinite(margin) && margin >= 0,
      ) ||
      left + right >= width ||
      top + bottom >= height
    )
      throw new TypeError('Invalid page margins');
    for (const block of page.blocks) {
      if (block.type === 'paragraph') {
        validateParagraph(block);
      } else if (block.type === 'table') {
        const widths = block.columnWidthsPercent;
        if (
          widths.length === 0 ||
          !widths.every((value) => Number.isFinite(value) && value > 0) ||
          Math.abs(
            widths.reduce((sum, value) => sum + value, 0) -
              COLUMN_TOTAL_PERCENT,
          ) > COLUMN_TOLERANCE
        )
          throw new TypeError('Invalid table column widths');
        if (block.rows.length === 0)
          throw new TypeError('Table requires a row');
        for (const row of block.rows) {
          let columnCount = 0;
          for (const cell of row.cells) {
            const span = cell.columnSpan ?? 1;
            if (!Number.isInteger(span) || span <= 0 || span > widths.length)
              throw new TypeError('Invalid table column span');
            columnCount += span;
            cell.children.forEach(validateParagraph);
          }
          if (columnCount !== widths.length)
            throw new TypeError('Table row must cover every column');
        }
      } else {
        throw new TypeError('Invalid document block');
      }
    }
  }
}
