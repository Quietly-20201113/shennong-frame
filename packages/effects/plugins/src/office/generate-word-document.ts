import type {
  WordBlock,
  WordDocument,
  WordGenerationOptions,
  WordParagraph,
} from './types';
import type { ParagraphChild } from 'docx';

import { validateWordDocument } from './validate-word-document';
import { assertWordNotAborted, validateWordImage } from './validate-word-image';

type WordEngine = typeof import('docx');
const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;
const HALF_POINTS_PER_POINT = 2;
const TABLE_PERCENT = 100;
const TABLE_BORDER_SIZE = 4;

function createParagraph(paragraph: WordParagraph, engine: WordEngine) {
  const children = paragraph.children.flatMap<ParagraphChild>((inline) => {
    if (inline.type === 'image')
      return [
        new engine.ImageRun({
          type: inline.format === 'jpeg' ? 'jpg' : 'png',
          data: inline.bytes,
          transformation: { width: inline.widthPx, height: inline.heightPx },
          altText:
            inline.alt === undefined
              ? undefined
              : {
                  name: inline.alt,
                  description: inline.alt,
                  title: inline.alt,
                },
        }),
      ];
    return inline.text.split(/\r\n|\n|\r/).map(
      (text, index) =>
        new engine.TextRun({
          text,
          break: index === 0 ? undefined : 1,
          bold: inline.bold,
          size:
            inline.fontSizePt === undefined
              ? undefined
              : inline.fontSizePt * HALF_POINTS_PER_POINT,
        }),
    );
  });
  return new engine.Paragraph({ children, alignment: paragraph.alignment });
}

function createBlock(block: WordBlock, pageWidth: number, engine: WordEngine) {
  if (block.type === 'paragraph') return createParagraph(block, engine);
  const widths = block.columnWidthsPercent.map((percent) =>
    Math.round((pageWidth * percent) / TABLE_PERCENT),
  );
  widths[widths.length - 1]! +=
    pageWidth - widths.reduce((total, width) => total + width, 0);
  const border = {
    style:
      block.borders === false
        ? engine.BorderStyle.NONE
        : engine.BorderStyle.SINGLE,
    size: TABLE_BORDER_SIZE,
    color: '000000',
  };
  return new engine.Table({
    layout: engine.TableLayoutType.FIXED,
    columnWidths: widths,
    width: { size: pageWidth, type: engine.WidthType.DXA },
    borders: {
      top: border,
      right: border,
      bottom: border,
      left: border,
      insideHorizontal: border,
      insideVertical: border,
    },
    rows: block.rows.map((row) => {
      let column = 0;
      return new engine.TableRow({
        children: row.cells.map((cell) => {
          const span = cell.columnSpan ?? 1;
          const width = widths
            .slice(column, column + span)
            .reduce((total, value) => total + value, 0);
          column += span;
          return new engine.TableCell({
            columnSpan: span,
            width: { size: width, type: engine.WidthType.DXA },
            children:
              cell.children.length === 0
                ? [new engine.Paragraph({})]
                : cell.children.map((paragraph) =>
                    createParagraph(paragraph, engine),
                  ),
          });
        }),
      });
    }),
  });
}

async function validateImages(document: WordDocument, signal?: AbortSignal) {
  for (const page of document.pages) {
    for (const block of page.blocks) {
      const paragraphs =
        block.type === 'paragraph'
          ? [block]
          : block.rows.flatMap((row) =>
              row.cells.flatMap((cell) => cell.children),
            );
      for (const paragraph of paragraphs) {
        for (const inline of paragraph.children) {
          assertWordNotAborted(signal);
          if (inline.type === 'image') await validateWordImage(inline, signal);
        }
      }
    }
  }
}

export async function generateWordDocument(
  document: WordDocument,
  options: WordGenerationOptions = {},
): Promise<Blob> {
  assertWordNotAborted(options.signal);
  validateWordDocument(document);
  // Snapshot before the first await so caller edits cannot alter an in-flight document.
  const snapshot = structuredClone(document);
  await validateImages(snapshot, options.signal);
  assertWordNotAborted(options.signal);
  const engine = await import('docx');
  assertWordNotAborted(options.signal);
  const file = new engine.Document({
    title: snapshot.title,
    styles:
      snapshot.fontFamily === undefined
        ? undefined
        : { default: { document: { run: { font: snapshot.fontFamily } } } },
    sections: snapshot.pages.map((page) => {
      const margins = Object.fromEntries(
        Object.entries(page.marginsMm).map(([side, millimeters]) => [
          side,
          engine.convertMillimetersToTwip(millimeters),
        ]),
      );
      const widthMm =
        page.orientation === 'landscape' ? A4_HEIGHT_MM : A4_WIDTH_MM;
      const pageWidth = engine.convertMillimetersToTwip(
        widthMm - page.marginsMm.left - page.marginsMm.right,
      );
      return {
        properties: {
          type: engine.SectionType.NEXT_PAGE,
          page: {
            size: {
              width: engine.convertMillimetersToTwip(A4_WIDTH_MM),
              height: engine.convertMillimetersToTwip(A4_HEIGHT_MM),
              orientation: page.orientation,
            },
            margin: margins,
          },
        },
        children:
          page.blocks.length === 0
            ? [new engine.Paragraph({})]
            : page.blocks.map((block) => createBlock(block, pageWidth, engine)),
      };
    }),
  });
  assertWordNotAborted(options.signal);
  const blob = await engine.Packer.toBlob(file);
  // Packer has no cancellation API; cancelled compression must not deliver stale output.
  assertWordNotAborted(options.signal);
  return blob;
}
