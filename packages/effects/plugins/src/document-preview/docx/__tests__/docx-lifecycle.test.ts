import { Document as WordDocument, Packer, Paragraph } from 'docx';
import { describe, expect, it, vi } from 'vitest';
import { readDocxPreview } from '../index';

const renderer = vi.hoisted(() => ({
  calls: [] as { body: HTMLElement; styles: HTMLElement; options: Record<string, unknown> }[],
  hold: undefined as Promise<void> | undefined,
  announce: undefined as (() => void) | undefined,
  failure: undefined as Error | undefined,
}));
vi.mock('docx-preview', () => ({
  async renderAsync(_bytes: ArrayBuffer, body: HTMLElement, styles: HTMLElement, options: Record<string, unknown>) {
    renderer.calls.push({ body, styles, options });
    renderer.announce?.();
    if (renderer.hold) { const hold = renderer.hold; renderer.hold = undefined; await hold; }
    body.innerHTML = '<div class="docx"><p>当前会话文字</p></div>';
    styles.innerHTML = '<style>.docx{color:red}</style>';
    if (renderer.failure) throw renderer.failure;
  },
}));
async function createDocument() {
  return Uint8Array.from(await Packer.toBuffer(new WordDocument({
    sections: [{ children: [new Paragraph('生命周期测试')] }],
  }))).buffer;
}
describe('DOCX renderer ownership (controlled late render, not a real engine test)', () => {
  it('fixes stable renderAsync security options and never connects unreviewed hosts', async () => {
    renderer.calls = []; renderer.failure = undefined;
    const operation = readDocxPreview({ bytes: await createDocument(), signal: new AbortController().signal });
    const handle = await operation.result;
    expect(renderer.calls).toHaveLength(1);
    expect(renderer.calls[0]!.options).toMatchObject({
      useBase64URL: true, ignoreFonts: true, renderAltChunks: false,
      experimental: false, renderChanges: false, renderComments: false,
    });
    expect(renderer.calls[0]!.body.isConnected).toBe(false);
    expect(renderer.calls[0]!.styles.isConnected).toBe(false);
    expect(handle.html).toContain('当前会话文字');
    expect(renderer.calls[0]!.body.childNodes.length).toBe(0);
    expect(renderer.calls[0]!.styles.childNodes.length).toBe(0);
    await handle.dispose();
    expect(handle.html).toBe(''); expect(handle.css).toBe('');
  });
  it('cleans late A body/style nodes without clearing the successful B result', async () => {
    renderer.calls = []; renderer.failure = undefined;
    let release!: () => void;
    const late = new Promise<void>((resolve) => { release = resolve; });
    renderer.hold = late;
    let announce!: () => void;
    const started = new Promise<void>((resolve) => { announce = resolve; });
    renderer.announce = announce;
    const bytes = await createDocument();
    const first = readDocxPreview({ bytes, signal: new AbortController().signal });
    const failed = first.result.then(() => 'UNEXPECTED_SUCCESS', (error: Error) => error.name);
    await started;
    renderer.announce = undefined;
    const disposal = first.dispose();
    const second = readDocxPreview({ bytes, signal: new AbortController().signal });
    const handle = await second.result;
    const current = handle.html;
    release();
    await disposal;
    expect(await failed).toBe('AbortError');
    expect(handle.html).toBe(current);
    expect(renderer.calls[0]!.body.childNodes.length).toBe(0);
    expect(renderer.calls[0]!.styles.childNodes.length).toBe(0);
    expect(renderer.calls.every(({ body, styles }) => !body.isConnected && !styles.isConnected)).toBe(true);
    await first.dispose(); await second.dispose();
  });
  it('preserves an unknown engine exception and cleans both temporary hosts', async () => {
    renderer.calls = [];
    const failure = new Error('Unclassified renderer failure'); renderer.failure = failure;
    const operation = readDocxPreview({ bytes: await createDocument(), signal: new AbortController().signal });
    try {
      await expect(operation.result).rejects.toBe(failure);
      await operation.dispose();
      expect(renderer.calls[0]!.body.childNodes.length).toBe(0);
      expect(renderer.calls[0]!.styles.childNodes.length).toBe(0);
    } finally { renderer.failure = undefined; }
  });
});
