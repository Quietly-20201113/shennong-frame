import type {
  XlsxMetadataBudget,
  XlsxSheetSource,
} from './xlsx-sheet-preflight';
import type { XlsxReadLimits } from './xlsx-types';
import {
  assertXlsxBudget,
  assertXlsxNotAborted,
  yieldXlsxReading,
} from './xlsx-budget';
import { inspectXlsxBinaryParts } from './xlsx-binary-parts';
import { readXlsxRange, splitDefinedRanges } from './xlsx-ranges';
import { inspectXlsxSheet } from './xlsx-sheet-preflight';
import {
  assertSheetNamespaces,
  getRelationships,
  getSheetElements,
  OFFICE_RELATIONSHIP_NAMESPACE,
  parseXlsxXml,
  readRelationshipId,
  requireXlsxPart,
  resolveXlsxPart,
} from './xlsx-xml';

const MAX_WORKSHEET_ID = 65535;

function inspectDefinedNames(
  workbook: Document,
  sheets: { name: string }[],
  limits: XlsxReadLimits,
  budget: XlsxMetadataBudget,
) {
  const definitions = getSheetElements(workbook, 'definedName');
  assertXlsxBudget(definitions.length, limits.maxDefinedNames, 'defined names');
  let rangeCount = 0;
  for (const definition of definitions) {
    for (const text of splitDefinedRanges(definition.textContent ?? '')) {
      // Unquoted whitespace or caret is parsed as a cell reference by ExcelJS.
      const match = /^(?:'((?:[^']|'')+)'|([^'\s^!]+))!([^!]+)$/.exec(text);
      if (!match) throw new TypeError('Unsupported named XLSX range');
      const name = (match[1] ?? match[2] ?? '').replace(/''/g, "'");
      if (!sheets.some((sheet) => sheet.name === name))
        throw new TypeError('Unknown sheet in named range');
      const range = readXlsxRange(match[3]!, limits);
      rangeCount++;
      budget.metadataCells += range.cells;
      assertXlsxBudget(
        rangeCount,
        limits.maxDefinedNameRanges,
        'defined name ranges',
      );
      assertXlsxBudget(
        budget.metadataCells,
        limits.maxMetadataCells,
        'metadata cells',
      );
    }
  }
}

export async function inspectXlsxParts(
  files: Map<string, Uint8Array>,
  limits: XlsxReadLimits,
  signal?: AbortSignal,
) {
  // Validate all XML before ExcelJS sees it, including otherwise unused package parts.
  for (const [path, bytes] of files) {
    assertXlsxNotAborted(signal);
    if (/vbaProject|macrosheet|dialogsheet/i.test(path))
      throw new TypeError('Macro workbooks are unsupported');
    if (/\.(?:xml|rels)$/i.test(path)) {
      const document = parseXlsxXml(bytes);
      assertSheetNamespaces(document);
      for (const element of Array.from(document.getElementsByTagName('*')))
        if (
          Array.from(element.attributes).some((attribute) =>
            /macroenabled|vbaProject/i.test(attribute.value),
          ) &&
          // Some ordinary XLSX writers declare an unused XLSB default; no binary part may use it.
          !(path === '[Content_Types].xml' && element.localName === 'Default' &&
            element.getAttribute('Extension') === 'bin' &&
            element.getAttribute('ContentType') === 'application/vnd.ms-excel.sheet.binary.macroEnabled.main' &&
            !Array.from(files.keys()).some((name) => /\.bin$/i.test(name)))
        )
          throw new TypeError('Macro workbooks are unsupported');
    }
  }
  const contentTypes = parseXlsxXml(
    requireXlsxPart(files, '[Content_Types].xml'),
    'Types',
  );
  inspectXlsxBinaryParts(files, contentTypes);
  const rootRelationships = parseXlsxXml(
    requireXlsxPart(files, '_rels/.rels'),
    'Relationships',
  );
  const root = getRelationships(rootRelationships).filter(
    (element) =>
      element.getAttribute('Type') ===
      `${OFFICE_RELATIONSHIP_NAMESPACE}/officeDocument`,
  );
  if (
    root.length !== 1 ||
    root[0]!.getAttribute('TargetMode') === 'External' ||
    resolveXlsxPart('', root[0]!.getAttribute('Target') ?? '') !==
      'xl/workbook.xml'
  )
    throw new TypeError('Unsupported workbook root relationship');
  const workbook = parseXlsxXml(
    requireXlsxPart(files, 'xl/workbook.xml'),
    'workbook',
  );
  const relationships = parseXlsxXml(
    requireXlsxPart(files, 'xl/_rels/workbook.xml.rels'),
    'Relationships',
  );
  const links = new Map<string, Element>();
  for (const relationship of getRelationships(relationships)) {
    const id = relationship.getAttribute('Id') ?? '';
    if (!id || links.has(id))
      throw new TypeError('Invalid workbook relationship');
    links.set(id, relationship);
  }
  const definitions = getSheetElements(workbook, 'sheet');
  assertXlsxBudget(definitions.length, limits.maxSheets, 'sheets');
  if (definitions.length === 0) throw new TypeError('Workbook has no sheets');
  const budget: XlsxMetadataBudget = {
    merges: 0,
    validationRanges: 0,
    metadataCells: 0,
    matrixCells: 0,
    sourceCells: 0,
  };
  const sheets: XlsxSheetSource[] = [];
  const names = new Set<string>();
  const paths = new Set<string>();
  const ids = new Set<number>();
  for (const definition of definitions) {
    await yieldXlsxReading(signal);
    const name = definition.getAttribute('name') ?? '';
    const id = Number(definition.getAttribute('sheetId'));
    if (
      !name ||
      names.has(name) ||
      !Number.isSafeInteger(id) ||
      id <= 0 ||
      id > MAX_WORKSHEET_ID ||
      ids.has(id)
    )
      throw new TypeError('Invalid workbook sheet identity');
    names.add(name);
    ids.add(id);
    const relationship = links.get(readRelationshipId(definition));
    if (
      !relationship ||
      relationship.getAttribute('TargetMode') === 'External' ||
      relationship.getAttribute('Type') !==
        `${OFFICE_RELATIONSHIP_NAMESPACE}/worksheet`
    )
      throw new TypeError('Unsupported worksheet relationship');
    const path = resolveXlsxPart(
      'xl/workbook.xml',
      relationship.getAttribute('Target') ?? '',
    );
    if (!/^xl\/worksheets\/sheet[1-9]\d*\.xml$/.test(path) || paths.has(path))
      throw new TypeError('Unsupported worksheet part');
    paths.add(path);
    const document = parseXlsxXml(requireXlsxPart(files, path), 'worksheet');
    sheets.push(inspectXlsxSheet(document, name, path, limits, budget, signal));
  }
  for (const path of files.keys())
    if (/^xl\/worksheets\/[^/]+\.xml$/.test(path) && !paths.has(path))
      throw new TypeError('Unlisted worksheet part');
  inspectDefinedNames(workbook, sheets, limits, budget);
  const date1904 = getSheetElements(workbook, 'workbookPr')[0]?.getAttribute(
    'date1904',
  );
  if (
    date1904 !== null &&
    date1904 !== undefined &&
    !['0', '1', 'true', 'false'].includes(date1904)
  )
    throw new TypeError('Invalid workbook date system');
  return { sheets, date1904: date1904 === '1' || date1904 === 'true' };
}
