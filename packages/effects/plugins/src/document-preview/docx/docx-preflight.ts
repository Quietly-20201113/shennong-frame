import type { DocxPreviewLimits } from '../types';
import { resolveXlsxLimits } from '../../office/xlsx-budget';
import { unpackXlsx } from '../../office/xlsx-unzip';
import { parseXlsxXml, resolveXlsxPart } from '../../office/xlsx-xml';
import { assertDocxMaximum } from './docx-limits';
import { validateDocxImages } from './docx-images';

const WORD_NAMESPACE = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const REL_NAMESPACE = 'http://schemas.openxmlformats.org/package/2006/relationships';
const CT_NAMESPACE = 'http://schemas.openxmlformats.org/package/2006/content-types';
const OFFICE_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
const ALLOWED_RELATIONS = new Set([
  'officeDocument', 'styles', 'settings', 'numbering', 'theme', 'fontTable',
  'header', 'footer', 'footnotes', 'endnotes', 'comments', 'image', 'hyperlink',
  'customXml', 'customXmlProps', 'webSettings',
]);
const PROPERTY_RELATIONS = new Set([
  'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties',
  OFFICE_REL + 'extended-properties', OFFICE_REL + 'custom-properties',
  'http://schemas.openxmlformats.org/package/2006/relationships/metadata/thumbnail',
]);
function relationshipBase(path: string) {
  if (path === '_rels/.rels') return '';
  const separator = path.lastIndexOf('/_rels/');
  if (separator < 0 || !path.endsWith('.rels')) throw new TypeError('Invalid DOCX relationship part');
  return path.slice(0, separator + 1) + path.slice(separator + '/_rels/'.length, -'.rels'.length);
}
function validateRelationships(path: string, document: Document, files: ReadonlyMap<string, Uint8Array>, pictures: Set<string>) {
  if (document.documentElement.namespaceURI !== REL_NAMESPACE || document.documentElement.localName !== 'Relationships')
    throw new TypeError('Invalid DOCX relationships');
  const ids = new Set<string>();
  let mainPart = '';
  for (const element of Array.from(document.documentElement.children)) {
    const id = element.getAttribute('Id');
    const type = element.getAttribute('Type') ?? '';
    const mode = element.getAttribute('TargetMode');
    if (element.namespaceURI !== REL_NAMESPACE || element.localName !== 'Relationship' || !id || ids.has(id))
      throw new TypeError('Invalid DOCX relationship identity');
    ids.add(id);
    if (mode && mode !== 'Internal') throw new TypeError('External DOCX relationships are unsupported');
    if (!PROPERTY_RELATIONS.has(type) && !(type.startsWith(OFFICE_REL) && ALLOWED_RELATIONS.has(type.slice(OFFICE_REL.length))))
      throw new TypeError('Embedded or unsupported DOCX relationship');
    const target = resolveXlsxPart(relationshipBase(path), element.getAttribute('Target') ?? '');
    if (!files.has(target)) throw new TypeError('Missing DOCX relationship target');
    if (type === OFFICE_REL + 'image' || type.endsWith('/metadata/thumbnail')) pictures.add(target);
    if (path === '_rels/.rels' && type === OFFICE_REL + 'officeDocument') {
      if (mainPart) throw new TypeError('Ambiguous DOCX main part');
      mainPart = target;
    }
  }
  return mainPart;
}
function validateContentTypes(document: Document, mainPart: string) {
  if (document.documentElement.namespaceURI !== CT_NAMESPACE || document.documentElement.localName !== 'Types')
    throw new TypeError('Invalid DOCX content types');
  let hasMain = false;
  for (const element of Array.from(document.documentElement.children)) {
    const contentType = element.getAttribute('ContentType') ?? '';
    if (/macroEnabled|vbaProject|oleObject|activeX|html/i.test(contentType))
      throw new TypeError('Executable DOCX content is unsupported');
    if (element.getAttribute('PartName') === '/' + mainPart &&
        contentType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml')
      hasMain = true;
  }
  if (!hasMain) throw new TypeError('Not a DOCX document');
}
export async function inspectDocxArchive(snapshot: ArrayBuffer, limits: DocxPreviewLimits, signal: AbortSignal) {
  // Reuse the already audited bounded ZIP engine without changing its XLSX public contract.
  const zipLimits = resolveXlsxLimits({
    maxInputBytes: limits.maxInputBytes, maxUncompressedBytes: limits.maxUncompressedBytes,
    maxEntryBytes: limits.maxEntryBytes, maxZipEntries: limits.maxZipEntries,
  });
  const files = await unpackXlsx(new Uint8Array(snapshot), zipLimits, signal);
  try {
    const documents = new Map<string, Document>();
    const pictures = new Set<string>();
    let paragraphs = 0;
    let cells = 0;
    let mainPart = '';
    for (const [path, bytes] of files) {
      if (/vbaProject|activeX|embeddings/i.test(path)) throw new TypeError('Executable DOCX parts are unsupported');
      if (/^word\/media\//.test(path) && !path.endsWith('/')) pictures.add(path);
      if (!path.endsWith('.xml') && !path.endsWith('.rels')) continue;
      const document = parseXlsxXml(bytes);
      documents.set(path, document);
      if (path.endsWith('.rels')) {
        const candidate = validateRelationships(path, document, files, pictures);
        if (candidate) mainPart = candidate;
      }
      for (const node of Array.from(document.getElementsByTagName('*'))) {
        if (['altChunk', 'object', 'OLEObject', 'control', 'subDoc'].includes(node.localName))
          throw new TypeError('Embedded DOCX content is unsupported');
        if (node.namespaceURI === WORD_NAMESPACE) {
          if (node.localName === 'p') assertDocxMaximum(++paragraphs, limits.maxParagraphs, 'paragraphs');
          if (node.localName === 'tc') assertDocxMaximum(++cells, limits.maxTableCells, 'table cells');
        }
        if (['p', 'tc', 'altChunk'].includes(node.localName) && node.namespaceURI !== WORD_NAMESPACE)
          throw new TypeError('Unsupported DOCX namespace');
      }
    }
    const main = documents.get(mainPart);
    const types = documents.get('[Content_Types].xml');
    if (!main || !types || main.documentElement.namespaceURI !== WORD_NAMESPACE || main.documentElement.localName !== 'document')
      throw new TypeError('Missing DOCX document part');
    validateContentTypes(types, mainPart);
    return await validateDocxImages([...pictures].map((path) => files.get(path)!), limits, signal);
  } finally { files.clear(); }
}
