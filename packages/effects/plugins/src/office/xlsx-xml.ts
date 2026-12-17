export const SPREADSHEET_NAMESPACE =
  'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const RELATIONSHIP_NAMESPACE =
  'http://schemas.openxmlformats.org/package/2006/relationships';
export const OFFICE_RELATIONSHIP_NAMESPACE =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

export function parseXlsxXml(bytes: Uint8Array, rootName?: string) {
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  if (/<!DOCTYPE|<!ENTITY/i.test(text))
    throw new TypeError('XML declarations with entities are unsupported');
  const document = new DOMParser().parseFromString(text, 'application/xml');
  if (
    !document.documentElement ||
    document.getElementsByTagName('parsererror').length ||
    (rootName && document.documentElement.localName !== rootName)
  )
    throw new TypeError('Invalid workbook XML');
  return document;
}

export function assertSheetNamespaces(document: Document) {
  for (const element of Array.from(document.getElementsByTagName('*')))
    if (
      [
        'workbook',
        'sheet',
        'worksheet',
        'row',
        'c',
        'col',
        'mergeCell',
        'dataValidation',
        'definedName',
        'f',
        'v',
        'is',
        'si',
      ].includes(element.localName) &&
      element.namespaceURI !== SPREADSHEET_NAMESPACE
    )
      throw new TypeError('Unsupported spreadsheet namespace');
}

export function getSheetElements(parent: Document | Element, name: string) {
  return Array.from(parent.getElementsByTagNameNS(SPREADSHEET_NAMESPACE, name));
}

export function getRelationships(document: Document) {
  return Array.from(
    document.getElementsByTagNameNS(RELATIONSHIP_NAMESPACE, 'Relationship'),
  );
}

export function readRelationshipId(element: Element) {
  for (const attribute of Array.from(element.attributes)) {
    const [prefix, localName] = attribute.name.split(':');
    if (!prefix || localName !== 'id') continue;
    let ancestor: Element | null = element;
    while (ancestor) {
      const namespace = ancestor.getAttribute(`xmlns:${prefix}`);
      if (namespace !== null) {
        if (namespace === OFFICE_RELATIONSHIP_NAMESPACE) return attribute.value;
        break;
      }
      ancestor = ancestor.parentElement;
    }
  }
  return '';
}

export function requireXlsxPart(files: Map<string, Uint8Array>, path: string) {
  const bytes = files.get(path);
  if (!bytes) throw new TypeError(`Missing workbook part: ${path}`);
  return bytes;
}

export function resolveXlsxPart(base: string, target: string) {
  if (!target || /[\\:#?\u0000]/.test(target) || target.includes('%'))
    throw new TypeError('Unsupported workbook relationship target');
  const parts = target.startsWith('/') ? [] : base.split('/').slice(0, -1);
  for (const part of target.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (!parts.length)
        throw new TypeError('Workbook relationship escapes archive');
      parts.pop();
    } else parts.push(part);
  }
  return parts.join('/');
}
