// @vitest-environment node
import type { Browser, Page } from 'playwright';
import type { WordBlock, WordDocument, WordInline } from '../types';

import { chromium } from 'playwright';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { generateWordDocument } from '../index';
import { readWordZip } from './zip-fixture';

let browser: Browser;
let page: Page;
let png: Uint8Array;
let jpeg: Uint8Array;
const paragraph = (text: string): WordBlock => ({
  type: 'paragraph',
  children: [{ type: 'text', text }],
});
const createDocument = (
  blocks: WordBlock[] = [paragraph('中文 0\r\n第二行\n\n尾行\n')],
): WordDocument => ({
  title: '中性文档',
  fontFamily: 'Arial',
  pages: [
    {
      size: 'A4',
      orientation: 'landscape',
      marginsMm: { top: 25.4, right: 31.75, bottom: 25.4, left: 31.75 },
      blocks,
    },
  ],
});
const image = (
  bytes: Uint8Array,
  format: 'png' | 'jpeg' = 'png',
): WordInline => ({
  type: 'image',
  bytes,
  format,
  widthPx: 120,
  heightPx: 55,
  alt: '示例图',
});
const createImageDocument = (inline: WordInline) =>
  createDocument([{ type: 'paragraph', children: [inline] }]);

beforeAll(async () => {
  browser = await chromium.launch({ headless: true });
  page = await browser.newPage();
  const fixtures = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 3;
    canvas.height = 2;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#ef4444';
    context.fillRect(0, 0, 3, 2);
    return [canvas.toDataURL('image/png'), canvas.toDataURL('image/jpeg')];
  });
  png = Uint8Array.from(Buffer.from(fixtures[0]!.split(',')[1]!, 'base64'));
  jpeg = Uint8Array.from(Buffer.from(fixtures[1]!.split(',')[1]!, 'base64'));
  // Node has no raster decoder. Delegate to real Chromium, not a header-only mock.
  vi.stubGlobal('createImageBitmap', async (blob: Blob) => {
    const decoded = await page.evaluate(
      async (bytes) => {
        const bitmap = await createImageBitmap(
          new Blob([Uint8Array.from(bytes)]),
        );
        const dimensions = { width: bitmap.width, height: bitmap.height };
        bitmap.close();
        return dimensions;
      },
      Array.from(new Uint8Array(await blob.arrayBuffer())),
    );
    return { ...decoded, close: vi.fn() };
  });
}, 30_000);
afterEach(() => vi.restoreAllMocks());
afterAll(async () => {
  vi.unstubAllGlobals();
  await page?.close();
  await browser?.close();
}, 30_000);

describe('generateWordDocument real OOXML', () => {
  it('preserves Chinese, zero and all line breaks in a genuine DOCX ZIP', async () => {
    const blob = await generateWordDocument(createDocument());
    expect(blob.type).toBe(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );
    const files = await readWordZip(blob);
    expect(files.has('[Content_Types].xml')).toBe(true);
    const xml = files.get('word/document.xml')!.toString();
    expect(xml).toContain('中文 0');
    expect(xml).toContain('第二行');
    expect(xml.match(/<w:br\/>/g)).toHaveLength(4);
    expect(xml).toContain('w:orient="landscape"');
    expect(xml).toContain(
      '<w:pgSz w:w="16837" w:h="11905" w:orient="landscape"',
    );
    expect(xml).toContain('w:top="1440"');
    expect(xml).toContain('w:left="1800"');
    expect(xml).toContain('w:right="1800"');
    expect(xml).toContain('w:bottom="1440"');
    expect(
      [...files.keys()].filter(
        (key) => key.startsWith('word/media/') && !key.endsWith('/'),
      ),
    ).toEqual([]);
  });
  it('escapes HTML and preserves spaces, font, bold and point size', async () => {
    const document = createDocument([
      {
        type: 'paragraph',
        alignment: 'center',
        children: [
          { type: 'text', text: '  <b>&"</b>  ', bold: true, fontSizePt: 14 },
        ],
      },
    ]);
    const files = await readWordZip(await generateWordDocument(document));
    const xml = files.get('word/document.xml')!.toString();
    expect(xml).toContain('&lt;b&gt;&amp;');
    expect(xml).not.toContain('<b>');
    expect(xml).toContain('xml:space="preserve"');
    expect(xml).toContain('w:val="28"');
    expect(files.get('word/styles.xml')!.toString()).toContain(
      'w:ascii="Arial"',
    );
    expect(xml).toContain('<w:b/>');
    expect(xml).toContain('w:val="center"');
  });
  it('maps asymmetric margins to the correct page sides', async () => {
    const document = createDocument();
    document.pages[0]!.marginsMm = {
      top: 12.7,
      right: 25.4,
      bottom: 38.1,
      left: 50.8,
    };
    const xml = (await readWordZip(await generateWordDocument(document)))
      .get('word/document.xml')!
      .toString();
    const margin = xml.match(/<w:pgMar [^>]+\/>/)![0];
    expect(margin).toContain('w:top="720"');
    expect(margin).toContain('w:right="1440"');
    expect(margin).toContain('w:bottom="2160"');
    expect(margin).toContain('w:left="2880"');
  });
  it('writes portrait A4 dimensions without swapping width and height', async () => {
    const document = createDocument();
    document.pages[0]!.orientation = 'portrait';
    const xml = (await readWordZip(await generateWordDocument(document)))
      .get('word/document.xml')!
      .toString();
    expect(xml).toContain(
      '<w:pgSz w:w="11905" w:h="16837" w:orient="portrait"',
    );
  });
  it('writes per-page sections with no extra trailing page', async () => {
    const document = createDocument();
    document.pages.push({
      ...document.pages[0]!,
      orientation: 'portrait',
      blocks: [paragraph('第二页')],
    });
    const xml = (await readWordZip(await generateWordDocument(document)))
      .get('word/document.xml')!
      .toString();
    expect(xml.match(/<w:sectPr>/g)).toHaveLength(2);
    expect(xml).toContain('w:orient="portrait"');
    expect(xml).toContain('w:orient="landscape"');
    expect(xml).not.toContain('w:type="page"');
    expect(xml).toContain('第二页');
  });
  it('writes fixed table widths, grid spans and explicit no borders', async () => {
    const document = createDocument([
      {
        type: 'table',
        columnWidthsPercent: [25, 75],
        borders: false,
        rows: [
          {
            cells: [
              {
                columnSpan: 2,
                children: [
                  {
                    type: 'paragraph',
                    children: [{ type: 'text', text: '跨列' }],
                  },
                ],
              },
            ],
          },
        ],
      },
    ]);
    const xml = (await readWordZip(await generateWordDocument(document)))
      .get('word/document.xml')!
      .toString();
    expect(xml).toContain('<w:gridSpan w:val="2"/>');
    expect(xml).toContain('w:type="fixed"');
    expect(xml).toContain('w:val="none"');
    expect(xml.match(/<w:gridCol /g)).toHaveLength(2);
    expect(xml).toContain('<w:tblW w:type="dxa" w:w="13237"/>');
    expect(xml).toContain('<w:gridCol w:w="3309"/><w:gridCol w:w="9928"/>');
    expect(xml).toContain('<w:tcW w:type="dxa" w:w="13237"/>');
    expect(xml).toContain('跨列');
  });
  it.each(['png', 'jpeg'] as const)(
    'embeds original decoded %s bytes, relationship and requested dimensions',
    async (format) => {
      const bytes = format === 'png' ? png : jpeg;
      const files = await readWordZip(
        await generateWordDocument(createImageDocument(image(bytes, format))),
      );
      const media = [...files.entries()].filter(
        ([key]) => key.startsWith('word/media/') && !key.endsWith('/'),
      );
      expect(media).toHaveLength(1);
      expect(media[0]![1]).toEqual(Buffer.from(bytes));
      expect(media[0]![0]).toMatch(format === 'png' ? /\.png$/ : /\.jpg$/);
      expect(files.get('word/_rels/document.xml.rels')!.toString()).toContain(
        'relationships/image',
      );
      const xml = files.get('word/document.xml')!.toString();
      expect(xml).toContain('cx="1143000" cy="523875"');
      expect(xml).toContain('示例图');
    },
  );
  it('does not truncate long content', async () => {
    const text = '完整内容\n'.repeat(1500) + '最后一行';
    const xml = (
      await readWordZip(
        await generateWordDocument(createDocument([paragraph(text)])),
      )
    )
      .get('word/document.xml')!
      .toString();
    expect(xml).toContain('最后一行');
    expect(xml.match(/完整内容/g)).toHaveLength(1500);
  });
});

describe('invalid input and cancellation', () => {
  it.each([0, -1, 1.5, 3])('rejects invalid columnSpan %s', async (span) => {
    const document = createDocument([
      {
        type: 'table',
        columnWidthsPercent: [50, 50],
        rows: [{ cells: [{ columnSpan: span, children: [] }] }],
      },
    ]);
    await expect(generateWordDocument(document)).rejects.toThrow(
      /span|column/i,
    );
  });
  it.each([[25, 25], [0, 100], [-1, 101], [Number.NaN, 100], []])(
    'rejects invalid column widths %j',
    async (...widths) => {
      await expect(
        generateWordDocument(
          createDocument([
            { type: 'table', columnWidthsPercent: widths, rows: [] },
          ]),
        ),
      ).rejects.toThrow(/column/i);
    },
  );
  it('rejects a row that does not cover the grid', async () => {
    await expect(
      generateWordDocument(
        createDocument([
          {
            type: 'table',
            columnWidthsPercent: [50, 50],
            rows: [{ cells: [{ children: [] }] }],
          },
        ]),
      ),
    ).rejects.toThrow(/column/i);
  });
  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects image dimension %s',
    async (widthPx) => {
      await expect(
        generateWordDocument(
          createImageDocument({ ...image(png), widthPx } as WordInline),
        ),
      ).rejects.toThrow(/dimension/i);
    },
  );
  it.each(['png', 'jpeg'] as const)(
    'rejects signature-valid but truncated %s',
    async (format) => {
      const bytes = (format === 'png' ? png : jpeg).slice(0, 30);
      await expect(
        generateWordDocument(createImageDocument(image(bytes, format))),
      ).rejects.toThrow(/image/i);
    },
  );
  it('rejects corrupt PNG payload with valid outer headers', async () => {
    const damaged = png.slice();
    damaged[45] = damaged[45]! ^ 0xff;
    await expect(
      generateWordDocument(createImageDocument(image(damaged))),
    ).rejects.toThrow(/image/i);
  });
  it('rejects mislabeled JPEG, SVG and fake HTML images', async () => {
    for (const bytes of [
      jpeg,
      new TextEncoder().encode('<svg/>'),
      new TextEncoder().encode('<html/>'),
    ]) {
      await expect(
        generateWordDocument(createImageDocument(image(bytes))),
      ).rejects.toThrow(/image/i);
    }
  });
  it('rejects impossible page margins and illegal XML characters', async () => {
    const document = createDocument();
    document.pages[0]!.marginsMm.left = 300;
    await expect(generateWordDocument(document)).rejects.toThrow(/margin/i);
    await expect(
      generateWordDocument(createDocument([paragraph('bad\u0000text')])),
    ).rejects.toThrow(/text/i);
  });
  it('rejects empty pages rather than inventing content', async () => {
    await expect(
      generateWordDocument({ title: 'empty', pages: [] }),
    ).rejects.toThrow(/page/i);
  });
  it('rejects an already aborted signal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      generateWordDocument(createDocument(), { signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
  it('rejects output when cancelled during real compression', async () => {
    const { Packer } = await import('docx');
    const pack = Packer.toBlob.bind(Packer);
    const controller = new AbortController();
    vi.spyOn(Packer, 'toBlob').mockImplementation((...arguments_) => {
      const result = pack(...arguments_);
      controller.abort();
      return result;
    });
    await expect(
      generateWordDocument(createDocument(), { signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
  it('preserves a packer failure rather than returning an empty file', async () => {
    const { Packer } = await import('docx');
    const failure = new Error('compression failed');
    vi.spyOn(Packer, 'toBlob').mockRejectedValueOnce(failure);
    await expect(generateWordDocument(createDocument())).rejects.toBe(failure);
  });
  it('closes the decoded bitmap and aborts before packaging', async () => {
    const controller = new AbortController();
    const close = vi.fn();
    const original = globalThis.createImageBitmap;
    vi.stubGlobal('createImageBitmap', async () => {
      controller.abort();
      return { width: 3, height: 2, close };
    });
    try {
      await expect(
        generateWordDocument(createImageDocument(image(png)), {
          signal: controller.signal,
        }),
      ).rejects.toMatchObject({ name: 'AbortError' });
      expect(close).toHaveBeenCalledOnce();
    } finally {
      vi.stubGlobal('createImageBitmap', original);
    }
  });
  it('fails explicitly if the environment cannot decode raster images', async () => {
    const original = globalThis.createImageBitmap;
    vi.stubGlobal('createImageBitmap', undefined);
    try {
      await expect(
        generateWordDocument(createImageDocument(image(png))),
      ).rejects.toThrow(/decoding/i);
    } finally {
      vi.stubGlobal('createImageBitmap', original);
    }
  });
  it('snapshots text and image bytes before asynchronous work', async () => {
    const document = createDocument([
      paragraph('原内容'),
      { type: 'paragraph', children: [image(png.slice())] },
    ]);
    const pending = generateWordDocument(document);
    const text = document.pages[0]!.blocks[0]!;
    if (text.type === 'paragraph' && text.children[0]?.type === 'text')
      text.children[0].text = '修改内容';
    const picture = document.pages[0]!.blocks[1]!;
    if (picture.type === 'paragraph' && picture.children[0]?.type === 'image')
      picture.children[0].bytes.fill(0);
    const files = await readWordZip(await pending);
    expect(files.get('word/document.xml')!.toString()).toContain('原内容');
    expect(files.get('word/document.xml')!.toString()).not.toContain(
      '修改内容',
    );
    expect(
      [...files.entries()].find(([key]) => key.endsWith('.png'))![1],
    ).toEqual(Buffer.from(png));
  });
  it('does not retain aborted state across independent calls', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      generateWordDocument(createDocument(), { signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    const outputs = await Promise.all([
      generateWordDocument(createDocument([paragraph('A')])),
      generateWordDocument(createDocument([paragraph('B')])),
    ]);
    expect(
      (await readWordZip(outputs[0]!)).get('word/document.xml')!.toString(),
    ).toContain('>A<');
    expect(
      (await readWordZip(outputs[1]!)).get('word/document.xml')!.toString(),
    ).toContain('>B<');
  });
});
