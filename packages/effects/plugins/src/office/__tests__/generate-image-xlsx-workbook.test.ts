// @vitest-environment node
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import ExcelJS from 'exceljs';
import type { ImageXlsxImage, ImageXlsxSheet, ImageXlsxWriteLimits } from '../image-xlsx-types';
import { DEFAULT_IMAGE_XLSX_LIMITS, generateImageXlsxWorkbook, generateXlsxWorkbook, XLSX_MIME_TYPE } from '../index';
import { createBrowserImageFixture } from './browser-image-fixture';

let fixture: Awaited<ReturnType<typeof createBrowserImageFixture>>;
beforeAll(async () => { fixture = await createBrowserImageFixture(); vi.stubGlobal('createImageBitmap', fixture.decode); });
afterEach(() => { vi.restoreAllMocks(); vi.stubGlobal('createImageBitmap', fixture.decode); });
afterAll(async () => { vi.unstubAllGlobals(); await fixture?.dispose(); });
const picture = (changes: Partial<ImageXlsxImage> = {}): ImageXlsxImage => ({ bytes: fixture.png, format: 'png', anchor: { row: 0, column: 0 }, widthPx: 227, heightPx: 151, ...changes });
const book = (changes: Partial<ImageXlsxSheet> = {}) => ({ sheets: [{ name: 'Images', images: [picture()], ...changes }] });
async function unzip(blob: Blob) { return unzipSync(new Uint8Array(await blob.arrayBuffer())); }

describe('optional image XLSX generation', () => {
  it('embeds real PNG/JPEG bytes with internal relationships, zero-based anchors and point heights', async () => {
    const output = await generateImageXlsxWorkbook({ sheets: [
      { name: 'Images & text', images: [picture({ alt: '<&>"\'' }), picture({ bytes: fixture.jpeg, format: 'jpeg', anchor: { row: 1, column: 1 }, widthPx: 100, heightPx: 50 })], rowHeightsPt: [120, 80], columnWidths: [30, 15] },
      { name: 'Other', images: [picture({ anchor: { row: 2, column: 0 } })], rowHeightsPt: [null, null, 120] },
    ] });
    expect(output.type).toBe(XLSX_MIME_TYPE);
    const files = await unzip(output);
    expect(files['xl/media/image1.png']).toEqual(fixture.png);
    expect(files['xl/media/image2.jpeg']).toEqual(fixture.jpeg);
    expect(files['xl/media/image3.png']).toEqual(fixture.png);
    const sheet = strFromU8(files['xl/worksheets/sheet1.xml']!);
    expect(sheet).toContain('<row r="1" ht="120" customHeight="1">');
    expect(sheet).toContain('<row r="2" ht="80" customHeight="1">');
    expect(sheet).toContain('width="30"');
    expect(sheet).toContain('<drawing r:id="imageDrawing"/>');
    const drawing = strFromU8(files['xl/drawings/drawing1.xml']!);
    expect(drawing).toContain('<xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>0</xdr:row>');
    expect(drawing).toContain('<xdr:col>1</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>1</xdr:row>');
    expect(drawing).toContain('cx="2162175" cy="1438275"');
    expect(drawing).toContain('descr="&lt;&amp;&gt;&quot;&apos;"');
    expect(strFromU8(files['xl/worksheets/_rels/sheet1.xml.rels']!)).toContain('Target="../drawings/drawing1.xml"');
    expect(strFromU8(files['xl/drawings/_rels/drawing1.xml.rels']!)).toContain('Target="../media/image2.jpeg"');
    expect(strFromU8(files['[Content_Types].xml']!)).toContain('Extension="jpeg" ContentType="image/jpeg"');
    expect(Object.values(files).filter(bytes => bytes[0] === 60).map(bytes => strFromU8(bytes)).join('')).not.toContain('TargetMode="External"');
    const loaded = new ExcelJS.Workbook();
    await loaded.xlsx.load(await output.arrayBuffer());
    expect(loaded.worksheets.map(worksheet => worksheet.name)).toEqual(['Images & text', 'Other']);
    expect(loaded.worksheets[0]!.getImages()).toHaveLength(2);
    expect(loaded.worksheets[0]!.getImages()[0]!.range).toMatchObject({ ext: { width: 227, height: 151 } });
    expect(loaded.worksheets[0]!.getImages()[1]!.range.tl).toMatchObject({ nativeRow: 1, nativeCol: 1 });
    expect(loaded.worksheets[0]!.getRow(1).height).toBe(120);
    expect(loaded.worksheets[0]!.getColumn(1).width).toBe(30);
    expect(loaded.worksheets[1]!.getImages()).toHaveLength(1);
  });

  it('preserves literal values and the original value writer without adding image parts to it', async () => {
    const rows = [['0001', '=HYPERLINK("https://invalid")', 0, false, null, new Date('2026-10-20T06:12:00Z')]];
    const before = await unzip(await generateXlsxWorkbook({ sheets: [{ name: 'Values', rows, widths: [24] }] }));
    const imageOutput = await generateImageXlsxWorkbook(book({ rows }));
    const loaded = new ExcelJS.Workbook();
    await loaded.xlsx.load(await imageOutput.arrayBuffer());
    expect(loaded.worksheets[0]!.getRow(1).values).toEqual([undefined, ...rows[0]!.slice(0, 4), undefined, rows[0]![5]]);
    const after = await unzip(await generateXlsxWorkbook({ sheets: [{ name: 'Values', rows, widths: [24] }] }));
    expect(after).toEqual(before);
    expect(Object.keys(after).some(path => /media|drawing/.test(path))).toBe(false);
  });

  it('supports omitted/empty rows and null row-height defaults without changing caller arrays', async () => {
    const input = book({ rows: [], images: [picture({ anchor: { row: 1, column: 0 } })], rowHeightsPt: [null, 120] });
    const files = await unzip(await generateImageXlsxWorkbook(input));
    const sheet = strFromU8(files['xl/worksheets/sheet1.xml']!);
    expect(sheet).toContain('<row r="1">');
    expect(sheet).toContain('<row r="2" ht="120" customHeight="1">');
    expect(input.sheets[0]!.rows).toEqual([]);
    expect(input.sheets[0]!.images[0]!.anchor.row).toBe(1);
    expect(await generateImageXlsxWorkbook(book({ images: [] }))).toBeInstanceOf(Blob);
  });

  it('applies explicit RGB fill only to declared cells and image anchors while preserving dates and literals', async () => {
    const date = new Date('2026-10-20T06:12:00Z');
    const output = await generateImageXlsxWorkbook({ sheets: [
      { name: 'White', rows: [['', null, 0, false, date, '0001', '=SUM(A1)']], images: [picture({ anchor: { row: 1, column: 0 } })], cellFill: 'ffffff' },
      { name: 'Color', rows: [['color']], images: [picture({ anchor: { row: 0, column: 2 } })], cellFill: 'ABCDEF' },
      { name: 'Plain', rows: [['plain']], images: [picture()] },
      { name: 'Height only', images: [], rowHeightsPt: [120], cellFill: 'FFFFFF' },
    ] });
    const loaded = new ExcelJS.Workbook(); await loaded.xlsx.load(await output.arrayBuffer());
    const white = loaded.getWorksheet('White')!;
    const fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' }, bgColor: { indexed: 64 } };
    expect(white.getCell('A1').fill).toEqual(fill);
    expect(white.getCell('B1').fill).toEqual(fill);
    expect(white.getCell('A2').fill).toEqual(fill);
    expect(white.getCell('E1').fill).toEqual(fill);
    expect(white.getCell('E1').value).toEqual(date);
    expect(white.getCell('E1').numFmt).toBe('yyyy-mm-dd hh:mm:ss.000');
    const original = new ExcelJS.Workbook();
    await original.xlsx.load(await (await generateXlsxWorkbook({ sheets: [{ name: 'Original', rows: [['', null, 0, false, date, '0001', '=SUM(A1)']] }] })).arrayBuffer());
    expect(white.getRow(1).values).toEqual(original.worksheets[0]!.getRow(1).values);
    expect(white.getCell('C1').value).toBe(0);
    expect(white.getCell('D1').value).toBe(false);
    expect(white.getCell('F1').value).toBe('0001');
    expect(white.getCell('G1').value).toBe('=SUM(A1)');
    expect(loaded.getWorksheet('Color')!.getCell('C1').fill).toEqual({ ...fill, fgColor: { argb: 'FFABCDEF' } });
    const parts = await unzip(output);
    const plain = strFromU8(parts['xl/worksheets/sheet3.xml']!);
    expect(plain).toContain('<c r="A1" t="inlineStr">');
    expect(plain).not.toContain(' s="');
    const whiteXml = strFromU8(parts['xl/worksheets/sheet1.xml']!);
    expect(whiteXml.match(/<c\b[^>]*r="A1"[^>]*t="inlineStr"[^>]*><is><t xml:space="preserve">([\s\S]*?)<\/t><\/is><\/c>/u)?.[1]).toBe('');
    expect(whiteXml).not.toContain('r="B2"');
    expect(strFromU8(parts['xl/worksheets/sheet4.xml']!)).toContain('<row r="1" ht="120" customHeight="1"></row>');
  });

  it('demonstrates the existing reader normalizes an empty inline string even without cell fill', async () => {
    const output = await generateXlsxWorkbook({ sheets: [{ name: 'Original', rows: [['', null, 0, false]] }] });
    const parts = await unzip(output);
    const xml = strFromU8(parts['xl/worksheets/sheet1.xml']!);
    const inlineText = xml.match(/<c r="A1" t="inlineStr"><is><t xml:space="preserve">([\s\S]*?)<\/t><\/is><\/c>/u);
    expect(inlineText?.[1]).toBe('');
    const loaded = new ExcelJS.Workbook(); await loaded.xlsx.load(await output.arrayBuffer());
    const values = loaded.worksheets[0]!.getRow(1).values;
    if (!Array.isArray(values)) throw new Error('Expected positional worksheet values');
    expect(values[1]).toBeUndefined();
    expect(loaded.worksheets[0]!.getCell('A1').value).toBeNull();
    expect(loaded.worksheets[0]!.getCell('C1').value).toBe(0);
    expect(loaded.worksheets[0]!.getCell('D1').value).toBe(false);
  });

  it.each(['FFF', '#FFFFFF', 'FFFFFFFF', 'zzzzzz', 'FFFFFF ', 123])('rejects invalid RGB cell fill %s', async cellFill => {
    await expect(generateImageXlsxWorkbook(book({ cellFill: cellFill as never }))).rejects.toThrow(/fill RGB/);
  });

  it('bounds fill metadata including an additional anchored cell without filling intermediate columns', async () => {
    const input = book({ rows: [['a']], images: [picture({ anchor: { row: 0, column: 2 } })], cellFill: 'FFFFFF' });
    await expect(generateImageXlsxWorkbook(input, { limits: { maxCells: 1 } })).rejects.toThrow(/cell fill metadata budget/);
    const parts = await unzip(await generateImageXlsxWorkbook(input, { limits: { maxCells: 2 } }));
    const sheet = strFromU8(parts['xl/worksheets/sheet1.xml']!);
    expect(sheet).toContain('r="A1"'); expect(sheet).toContain('r="C1"'); expect(sheet).not.toContain('r="B1"');
  });

  it.each(['png', 'jpeg'] as const)('rejects truncated or mismatched %s bytes', async format => {
    await expect(generateImageXlsxWorkbook(book({ images: [picture({ bytes: fixture[format].slice(0, -2), format })] }))).rejects.toThrow(/image/i);
    await expect(generateImageXlsxWorkbook(book({ images: [picture({ bytes: fixture[format], format: format === 'png' ? 'jpeg' : 'png' })] }))).rejects.toThrow();
  });

  it('rejects corrupt PNG pixels and complete JPEG markers without decodable pixels', async () => {
    const bytes = fixture.png.slice(); bytes[45] = bytes[45]! ^ 0xff;
    await expect(generateImageXlsxWorkbook(book({ images: [picture({ bytes })] }))).rejects.toThrow(/image/i);
    await expect(generateImageXlsxWorkbook(book({ images: [picture({ bytes: Uint8Array.from([255, 216, 255, 217]), format: 'jpeg' })] }))).rejects.toThrow(/image/i);
  });

  it.each([
    { anchor: { row: -1, column: 0 } }, { anchor: { row: 0.5, column: 0 } }, { anchor: { row: 100001, column: 0 } },
    { anchor: { row: 0, column: 256 } }, { widthPx: 0 }, { heightPx: Infinity }, { widthPx: 0.000001 }, { alt: '\u0000' },
  ])('rejects invalid drawing input %j', async changes => { await expect(generateImageXlsxWorkbook(book({ images: [picture(changes)] }))).rejects.toThrow(); });

  it.each([{ rowHeightsPt: [0] }, { rowHeightsPt: [410] }, { rowHeightsPt: [NaN] }, { columnWidths: [256] }, { columnWidths: [-1] }])('rejects invalid dimensions %j', async changes => {
    await expect(generateImageXlsxWorkbook(book(changes))).rejects.toThrow();
  });

  it.each(['maxImages', 'maxImageBytes', 'maxTotalImageBytes', 'maxImagePixels', 'maxTotalImagePixels', 'maxUncompressedBytes', 'maxOutputBytes'] as const)('enforces independent %s without truncating', async key => {
    const limits: Partial<ImageXlsxWriteLimits> = { [key]: key === 'maxImages' ? 1 : 5 };
    await expect(generateImageXlsxWorkbook(book({ images: [picture(), picture()] }), { limits })).rejects.toThrow(/budget/);
  });

  it('rejects weakened/unknown limits and invalid runtime format or bytes', async () => {
    await expect(generateImageXlsxWorkbook(book(), { limits: { maxImages: 513 } })).rejects.toThrow(/limit/);
    await expect(generateImageXlsxWorkbook(book(), { limits: { maxImages: 0 } })).rejects.toThrow(/limit/);
    await expect(generateImageXlsxWorkbook(book(), { limits: { unknown: 1 } as never })).rejects.toThrow(/limit/);
    await expect(generateImageXlsxWorkbook(book({ images: [picture({ format: 'svg' as never })] }))).rejects.toThrow(/format/);
    await expect(generateImageXlsxWorkbook(book({ images: [picture({ bytes: [] as never })] }))).rejects.toThrow(/bytes/);
  });

  it('exposes frozen independent budgets for preflight and accepts only a tightened valid request', async () => {
    expect(Object.isFrozen(DEFAULT_IMAGE_XLSX_LIMITS)).toBe(true);
    expect(Reflect.set(DEFAULT_IMAGE_XLSX_LIMITS, 'maxImages', 100000)).toBe(false);
    expect(DEFAULT_IMAGE_XLSX_LIMITS.maxImages).toBe(512);
    expect(DEFAULT_IMAGE_XLSX_LIMITS.maxTotalImagePixels).toBe(67108864);
    await expect(generateImageXlsxWorkbook(book(), { limits: { maxImages: 1, maxTotalImagePixels: 6 } })).resolves.toBeInstanceOf(Blob);
    expect(DEFAULT_IMAGE_XLSX_LIMITS.maxImages).toBe(512);
  });

  it('counts embedded media and drawing expansion beyond the already bounded value ZIP', async () => {
    const base = await generateXlsxWorkbook({ sheets: [{ name: 'Images', rows: [[]] }] });
    const parts = await unzip(base);
    const expandedBytes = Object.values(parts).reduce((sum, bytes) => sum + bytes.length, 0);
    await expect(generateImageXlsxWorkbook(book(), { limits: { maxUncompressedBytes: expandedBytes + fixture.png.length - 1 } })).rejects.toThrow(/image write expansion budget/);
  });

  it('rejects before decoding when already cancelled and closes a bitmap after late cancellation', async () => {
    const controller = new AbortController(); controller.abort();
    const decoder = vi.fn(fixture.decode); vi.stubGlobal('createImageBitmap', decoder);
    await expect(generateImageXlsxWorkbook(book(), { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(decoder).not.toHaveBeenCalled();
    const pending = new AbortController(), close = vi.fn();
    vi.stubGlobal('createImageBitmap', async (blob: Blob) => { const bitmap = await fixture.decode(blob); pending.abort(); return { ...bitmap, close }; });
    await expect(generateImageXlsxWorkbook(book(), { signal: pending.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(close).toHaveBeenCalledOnce();
  });

  it('snapshots every image, coordinate, row and Date before the first asynchronous decode', async () => {
    const date = new Date('2026-10-20T06:12:00Z'), second = fixture.png.slice();
    const input = book({ rows: [['before', date]], images: [picture(), picture({ bytes: second, anchor: { row: 1, column: 0 } })], rowHeightsPt: [120, 120], columnWidths: [30] });
    const pending = generateImageXlsxWorkbook(input);
    second.fill(0); date.setUTCFullYear(2000); input.sheets[0]!.name = 'after'; input.sheets[0]!.rows = [['after']]; input.sheets[0]!.images[1]!.anchor.row = 8;
    const files = await unzip(await pending);
    expect(files['xl/media/image2.png']).toEqual(fixture.png);
    expect(strFromU8(files['xl/workbook.xml']!)).toContain('name="Images"');
    expect(strFromU8(files['xl/worksheets/sheet1.xml']!)).toContain('>before<');
    expect(strFromU8(files['xl/drawings/drawing1.xml']!)).toContain('<xdr:row>1</xdr:row>');
    const loaded = new ExcelJS.Workbook(); await loaded.xlsx.load(await (await pending).arrayBuffer());
    expect(loaded.worksheets[0]!.getCell('B1').value).toEqual(new Date('2026-10-20T06:12:00Z'));
  });

  it('rejects cancellation after the value ZIP is produced without returning a partial image workbook', async () => {
    const controller = new AbortController();
    const readBuffer = Blob.prototype.arrayBuffer;
    let readValueZip = false;
    vi.spyOn(Blob.prototype, 'arrayBuffer').mockImplementation(async function (this: Blob) {
      const buffer = await readBuffer.call(this);
      if (this.type === XLSX_MIME_TYPE) { readValueZip = true; controller.abort(); }
      return buffer;
    });
    await expect(generateImageXlsxWorkbook(book(), { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(readValueZip).toBe(true);
  });

  it('keeps the original cancellation identity when the caller reuses its mutable options', async () => {
    const original = new AbortController(), replacement = new AbortController();
    const options = { signal: original.signal };
    const pending = generateImageXlsxWorkbook(book(), options);
    options.signal = replacement.signal;
    replacement.abort();
    await expect(pending).resolves.toBeInstanceOf(Blob);
  });

  it('propagates decoder absence instead of producing an apparently valid workbook', async () => {
    vi.stubGlobal('createImageBitmap', undefined);
    await expect(generateImageXlsxWorkbook(book())).rejects.toThrow(/decoding/i);
  });
});
