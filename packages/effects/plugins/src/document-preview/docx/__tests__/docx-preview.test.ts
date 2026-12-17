import { Document as WordDocument, Packer, Paragraph, Table, TableCell, TableRow } from 'docx';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it, vi } from 'vitest';
import { readDocxPreview } from '../index';

async function fixture() {
  const document = new WordDocument({
    sections: [{ children: [
      new Paragraph({ text: '预览中文 0', numbering: { reference: 'ordinary', level: 0 } }),
      new Table({ rows: [new TableRow({ children: [
        new TableCell({ children: [new Paragraph('表格内容')] }),
      ] })] }),
    ] }],
    numbering: { config: [
      { reference: 'ordinary', levels: [{ level: 0, format: 'decimal', text: '%1.', start: 1 }] },
      { reference: 'unused', levels: [{ level: 0, format: 'decimal', text: '%1.', start: 1 }] },
    ] },
  });
  return Uint8Array.from(await Packer.toBuffer(document)).buffer;
}
const controller = () => new AbortController();
async function mutate(change: (parts: Record<string, Uint8Array>) => void) {
  const parts = unzipSync(new Uint8Array(await fixture()));
  change(parts);
  return Uint8Array.from(zipSync(parts)).buffer;
}
describe('actual DOCX preview', () => {
  it('renders genuine OOXML table and used/unused numbering without losing text', async () => {
    const bytes = await fixture();
    const urls = vi.spyOn(URL, 'createObjectURL');
    const operation = readDocxPreview({ bytes, signal: controller().signal });
    const result = await operation.result;
    expect(result.html).toContain('预览中文 0');
    expect(result.html).toContain('表格内容');
    expect(result.html).toContain('<table');
    expect(result.css).toContain('.sn-docx-root');
    expect(result.css).not.toContain(':before');
    expect(result.html).not.toMatch(/<style|<script|onclick|href=/);
    expect(urls).not.toHaveBeenCalled();
    await operation.dispose();
    await operation.dispose();
    expect(result.html).toBe('');
    expect(result.css).toBe('');
    urls.mockRestore();
  });
  it('snapshots input bytes synchronously', async () => {
    const bytes = await fixture();
    const operation = readDocxPreview({ bytes, signal: controller().signal });
    new Uint8Array(bytes).fill(0);
    const result = await operation.result;
    expect(result.html).toContain('预览中文');
    await operation.dispose();
  });
  it('rejects external relationships in non-root parts before render', async () => {
    const bytes = await mutate((parts) => {
      const path = 'word/_rels/document.xml.rels';
      const text = strFromU8(parts[path]!);
      parts[path] = strToU8(text.replace('</Relationships>', '<Relationship Id="danger" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://blocked.invalid" TargetMode="External"/></Relationships>'));
    });
    await expect(readDocxPreview({ bytes, signal: controller().signal }).result).rejects.toThrow(/External/);
  });
  it('rejects altChunk, entities and macros instead of showing partial content', async () => {
    for (const addition of ['<w:altChunk r:id="x"/>', '<w:object/>']) {
      const bytes = await mutate((parts) => {
        parts['word/document.xml'] = strToU8(strFromU8(parts['word/document.xml']!).replace('</w:body>', addition + '</w:body>'));
      });
      await expect(readDocxPreview({ bytes, signal: controller().signal }).result).rejects.toThrow(/Embedded/);
    }
    const bytes = await mutate((parts) => { parts['word/vbaProject.bin'] = new Uint8Array([1]); });
    await expect(readDocxPreview({ bytes, signal: controller().signal }).result).rejects.toThrow(/Executable/);
  });
  it.each([{ maxParagraphs: 1 }, { maxEntryBytes: 128 }, { maxDomNodes: 1 }, { maxCssBytes: 1 }])('rejects strict budget %j, never truncates', async (limits) => {
    const bytes = await fixture();
    await expect(readDocxPreview({ bytes, signal: controller().signal, limits }).result).rejects.toThrow(/budget/i);
  });
  it('does not start an already-cancelled operation', async () => {
    const owner = controller();
    owner.abort();
    await expect(readDocxPreview({ bytes: await fixture(), signal: owner.signal }).result)
      .rejects.toMatchObject({ name: 'AbortError' });
  });
  it('cancellation and a new independent operation do not share output ownership', async () => {
    const bytes = await fixture();
    const first = readDocxPreview({ bytes, signal: controller().signal });
    await first.dispose();
    await expect(first.result).rejects.toMatchObject({ name: 'AbortError' });
    const second = readDocxPreview({ bytes, signal: controller().signal });
    const result = await second.result;
    await first.dispose();
    expect(result.html).toContain('预览中文');
    await second.dispose();
  });
});
