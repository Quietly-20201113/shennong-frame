import { chromium } from 'playwright';

export async function createBrowserImageFixture() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const encoded = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 3;
    canvas.height = 2;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#ef4444';
    context.fillRect(0, 0, 3, 2);
    return [canvas.toDataURL('image/png'), canvas.toDataURL('image/jpeg')];
  });
  return {
    png: Uint8Array.from(Buffer.from(encoded[0]!.split(',')[1]!, 'base64')),
    jpeg: Uint8Array.from(Buffer.from(encoded[1]!.split(',')[1]!, 'base64')),
    async decode(blob: Blob) {
      const dimensions = await page.evaluate(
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
      return { ...dimensions, close() {} };
    },
    async dispose() {
      await page.close();
      await browser.close();
    },
  };
}
