// @vitest-environment node
import { mkdtemp, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { createCssBudget, inspectPreviewCss } from '../css-preflight';

const KIBIBYTE = 1024;
const records: { name: string; sourceBytes: number; elapsedMs: number; rules: number; declarations: number; selectors: number; error: string }[] = [];
function measure(name: string, css: string) {
  const budget = createCssBudget(); const started = performance.now(); let error = '';
  try { inspectPreviewCss(css, 'stylesheet', budget); }
  catch (failure) { error = failure instanceof Error ? failure.message : String(failure); }
  const record = { name, sourceBytes: new TextEncoder().encode(css).length, elapsedMs: performance.now() - started,
    rules: budget.rules, declarations: budget.declarations, selectors: budget.selectors, error };
  records.push(record); return record;
}
afterAll(async () => {
  const directory = await mkdtemp(resolve('node_modules/.docx-css-pressure-'));
  await writeFile(resolve(directory, 'measurements.json'), JSON.stringify({
    evidence: 'Exact CSS parser default budgets only, not public DOCX or same-tar evidence',
    recordedAt: new Date().toISOString(), node: process.version, records,
  }, null, 2));
  console.log('CSS pressure evidence:', resolve(directory, 'measurements.json'));
});
describe('CSS exact default ceilings and +1', () => {
  it('accepts exactly 256 KiB UTF-8 source including discarded comments', () => {
    const prefix = '.docx{color:red}/*'; const suffix = '*/';
    const exact = prefix + 'x'.repeat(256 * KIBIBYTE - prefix.length - suffix.length) + suffix;
    expect(measure('bytes=256KiB', exact).error).toBe('');
    expect(measure('bytes=256KiB+1', exact + ' ').error).toMatch(/budget/i);
  });
  it('accepts 1024 rules and refuses 1025', () => {
    expect(measure('rules=1024', '.docx{color:red}'.repeat(1024)).rules).toBe(1024);
    expect(records.at(-1)!.error).toBe('');
    expect(measure('rules=1025', '.docx{color:red}'.repeat(1025)).error).toMatch(/budget/i);
  });
  it('accepts 8192 declarations, including ignored ones, and refuses 8193', () => {
    expect(measure('declarations=8192', '.docx{' + 'unknown:1;'.repeat(8192) + '}').error).toBe('');
    expect(records.at(-1)!.declarations).toBe(8192);
    expect(measure('declarations=8193', '.docx{' + 'unknown:1;'.repeat(8193) + '}').error).toMatch(/budget/i);
  });
  it('accepts 2048 selectors in one rule and refuses 2049', () => {
    expect(measure('selectors=2048', Array<string>(2048).fill('.docx').join(',') + '{color:red}').error).toBe('');
    expect(records.at(-1)!.selectors).toBe(2048);
    expect(measure('selectors=2049', Array<string>(2049).fill('.docx').join(',') + '{color:red}').error).toMatch(/budget/i);
  });
  it('accepts AST depth eight and refuses nine', () => {
    expect(measure('AST-depth=8', '.docx{unknown:f(f(1))}').error).toBe('');
    expect(measure('AST-depth=9', '.docx{unknown:f(f(f(1)))}').error).toMatch(/budget/i);
  });
  it('accepts sixteen simple selector items and refuses seventeen', () => {
    expect(measure('selector-items=16', Array<string>(16).fill('.docx').join(' ') + '{color:red}').error).toBe('');
    expect(measure('selector-items=17', Array<string>(17).fill('.docx').join(' ') + '{color:red}').error).toMatch(/budget/i);
  });
});
