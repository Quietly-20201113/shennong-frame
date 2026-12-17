import { Document as WordDocument, Packer, Paragraph } from 'docx';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

const MEBIBYTE = 1024 * 1024;
export async function createPressureParts() {
  const bytes = await Packer.toBuffer(new WordDocument({ sections: [{ children: [new Paragraph('默认上限实测')] }] }));
  return unzipSync(Uint8Array.from(bytes));
}
export function replacePressureBody(parts: Record<string, Uint8Array>, body: string) {
  const original = strFromU8(parts['word/document.xml']!);
  const section = original.match(/<w:sectPr[\s\S]*<\/w:sectPr>/)?.[0] ?? '';
  return { ...parts, 'word/document.xml': strToU8(original.replace(/<w:body>[\s\S]*<\/w:body>/, '<w:body>' + body + section + '</w:body>')) };
}
export function createParagraphArchive(parts: Record<string, Uint8Array>, paragraphs: number) {
  const bodyParagraphs = paragraphs - countMetadataParagraphs(parts);
  if (bodyParagraphs < 1) throw new RangeError('Requested paragraph count is below fixture metadata');
  return zipSync(replacePressureBody(parts, '<w:p><w:r><w:t>边界段落</w:t></w:r></w:p>'.repeat(bodyParagraphs)));
}
export function countMetadataParagraphs(parts: Record<string, Uint8Array>) {
  return Object.entries(parts).filter(([path]) => path.endsWith('.xml') && path !== 'word/document.xml')
    .reduce((total, [, bytes]) => total + (strFromU8(bytes).match(/<w:p(?=[\s/>])/g)?.length ?? 0), 0);
}
export function createCellArchive(parts: Record<string, Uint8Array>, cells: number) {
  // Empty cells isolate the cell counter; this fixture is not an Office schema/fidelity positive.
  return zipSync(replacePressureBody(parts, '<w:tbl><w:tr>' + '<w:tc/>'.repeat(cells) + '</w:tr></w:tbl>'));
}
export function createPageArchive(parts: Record<string, Uint8Array>, pages: number) {
  const page = '<w:p><w:r><w:t>边界页面</w:t><w:br w:type="page"/></w:r></w:p>';
  return zipSync(replacePressureBody(parts, page.repeat(pages - 1) + '<w:p><w:r><w:t>最后一页</w:t></w:r></w:p>'));
}
export function createEntryArchive(parts: Record<string, Uint8Array>, entries: number) {
  const padded = { ...parts };
  for (let count = Object.keys(padded).length; count < entries; count++) padded[`padding/${count}.dat`] = new Uint8Array([0]);
  return zipSync(padded);
}
export function createExpandedArchive(parts: Record<string, Uint8Array>, totalBytes: number) {
  const padded = { ...parts };
  let remaining = totalBytes - Object.values(parts).reduce((total, part) => total + part.length, 0);
  for (let index = 0; remaining > 0; index++) {
    const size = Math.min(8 * MEBIBYTE, remaining);
    padded[`padding/${index}.dat`] = new Uint8Array(size);
    remaining -= size;
  }
  return zipSync(padded, { level: 9 });
}
export function createSingleEntryArchive(parts: Record<string, Uint8Array>, bytes: number) {
  return zipSync({ ...parts, 'padding/single.dat': new Uint8Array(bytes) }, { level: 9 });
}
