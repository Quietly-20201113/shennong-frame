import {
  getRelationships,
  OFFICE_RELATIONSHIP_NAMESPACE,
  parseXlsxXml,
  resolveXlsxPart,
} from './xlsx-xml';

const CONTENT_TYPE_NAMESPACE =
  'http://schemas.openxmlformats.org/package/2006/content-types';
const PRINTER_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.printerSettings';
const PRINTER_PATH = /^xl\/printerSettings\/printerSettings[1-9]\d*\.bin$/;

export function inspectXlsxBinaryParts(
  files: Map<string, Uint8Array>,
  contentTypes: Document,
) {
  const binaries = [...files.keys()].filter((path) => /\.bin$/i.test(path));
  if (!binaries.length) return;
  const defaults = Array.from(
    contentTypes.getElementsByTagNameNS(CONTENT_TYPE_NAMESPACE, 'Default'),
  ).filter((element) => element.getAttribute('Extension') === 'bin');
  if (defaults.length > 1) throw new TypeError('Ambiguous binary content type');
  const overrides = new Map<string, string>();
  for (const element of Array.from(
    contentTypes.getElementsByTagNameNS(CONTENT_TYPE_NAMESPACE, 'Override'),
  )) {
    const path = element.getAttribute('PartName') ?? '';
    if (overrides.has(path)) throw new TypeError('Duplicate part content type');
    overrides.set(path, element.getAttribute('ContentType') ?? '');
  }
  const linked = new Set<string>();
  for (const [path, bytes] of files) {
    const match = /^xl\/worksheets\/_rels\/(sheet[1-9]\d*\.xml)\.rels$/.exec(
      path,
    );
    if (!match) continue;
    const source = `xl/worksheets/${match[1]}`;
    const printerLinks = getRelationships(
      parseXlsxXml(bytes, 'Relationships'),
    ).filter(
      (element) =>
        element.getAttribute('Type') ===
        `${OFFICE_RELATIONSHIP_NAMESPACE}/printerSettings`,
    );
    if (printerLinks.length > 1)
      throw new TypeError('Multiple printer settings for a worksheet');
    for (const link of printerLinks) {
      const target = resolveXlsxPart(source, link.getAttribute('Target') ?? '');
      if (
        !files.has(source) ||
        link.getAttribute('TargetMode') === 'External' ||
        !PRINTER_PATH.test(target) ||
        !files.has(target)
      )
        throw new TypeError('Unsupported printer settings relationship');
      linked.add(target);
    }
  }
  for (const path of binaries) {
    const contentType =
      overrides.get(`/${path}`) ?? defaults[0]?.getAttribute('ContentType');
    // These already bounded opaque bytes are ignored, never executed or returned.
    if (
      !PRINTER_PATH.test(path) ||
      contentType !== PRINTER_CONTENT_TYPE ||
      !linked.has(path)
    )
      throw new TypeError('Unsupported binary workbook part');
  }
}
