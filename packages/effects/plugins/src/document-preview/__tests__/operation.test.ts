import { describe, expect, it, vi } from 'vitest';
import { createPreviewOperation } from '../operation';
import { resolvePreviewLimits, snapshotPreviewBytes } from '../budget';

describe('preview owned operation', () => {
  it('disposes before reading begins and double disposal shares one promise', async () => {
    const read = vi.fn();
    const operation = createPreviewOperation(new AbortController().signal, read);
    const rejected = expect(operation.result).rejects.toMatchObject({ name: 'AbortError' });
    const first = operation.dispose();
    expect(operation.dispose()).toBe(first);
    await first;
    await rejected;
    expect(read).not.toHaveBeenCalled();
  });
  it('releases every resource on failure, preserving unknown error identity', async () => {
    const cleanup = vi.fn();
    const error = new Error('program failure');
    const operation = createPreviewOperation(new AbortController().signal, async (context) => {
      context.own(cleanup);
      throw error;
    });
    await expect(operation.result).rejects.toBe(error);
    await operation.dispose();
    expect(cleanup).toHaveBeenCalledTimes(1);
  });
  it('cleans A late resource without cleaning B', async () => {
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => { finish = resolve; });
    const cleanupA = vi.fn();
    const cleanupB = vi.fn();
    const operationA = createPreviewOperation(new AbortController().signal, async (context) => {
      await pending;
      await context.own(cleanupA)();
      return { dispose: context.dispose };
    });
    const operationB = createPreviewOperation(new AbortController().signal, async (context) => {
      context.own(cleanupB);
      return { dispose: context.dispose };
    });
    const rejected = expect(operationA.result).rejects.toMatchObject({ name: 'AbortError' });
    await operationB.result;
    const disposal = operationA.dispose();
    finish();
    await rejected;
    await disposal;
    expect(cleanupA).toHaveBeenCalledTimes(1);
    expect(cleanupB).not.toHaveBeenCalled();
    await operationB.dispose();
  });
  it('tracks an ignored late-own cleanup failure in both result and idempotent disposal', async () => {
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => { finish = resolve; });
    const failure = new Error('late cleanup failed');
    const cleanup = vi.fn(async () => { throw failure; });
    const operation = createPreviewOperation(new AbortController().signal, async (context) => {
      await pending;
      context.own(cleanup);
      return { dispose: context.dispose };
    });
    await Promise.resolve();
    const disposal = operation.dispose();
    const resultFailure = expect(operation.result).rejects.toBe(failure);
    const disposalFailure = expect(disposal).rejects.toBe(failure);
    finish();
    await Promise.all([resultFailure, disposalFailure]);
    expect(operation.dispose()).toBe(disposal);
    expect(cleanup).toHaveBeenCalledTimes(1);
  });
  it('does not drop a cleanup already started by an explicit release', async () => {
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => { finish = resolve; });
    let release!: () => Promise<void>;
    const operation = createPreviewOperation(new AbortController().signal, async (context) => {
      release = context.own(() => pending);
      return { dispose: context.dispose };
    });
    await operation.result;
    const released = release();
    let completed = false;
    const disposal = operation.dispose().then(() => { completed = true; });
    await Promise.resolve();
    await Promise.resolve();
    expect(completed).toBe(false);
    finish();
    await Promise.all([released, disposal]);
  });
  it('makes an abort-event cleanup failure observable after a ready handle', async () => {
    const controller = new AbortController();
    const failure = new Error('abort cleanup failed');
    const cleanup = vi.fn(async () => { throw failure; });
    const operation = createPreviewOperation(controller.signal, async (context) => {
      context.own(cleanup);
      return { dispose: context.dispose };
    });
    const handle = await operation.result;
    controller.abort();
    await expect(handle.dispose()).rejects.toBe(failure);
    await expect(operation.dispose()).rejects.toBe(failure);
    expect(cleanup).toHaveBeenCalledTimes(1);
  });
  it('settles dependent resources in reverse ownership order before terminating their owner', async () => {
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => { finish = resolve; });
    const terminate = vi.fn();
    const destroy = vi.fn(() => pending);
    const operation = createPreviewOperation(new AbortController().signal, async (context) => {
      context.own(terminate);
      context.own(destroy);
      return { dispose: context.dispose };
    });
    await operation.result;
    const disposal = operation.dispose();
    await Promise.resolve();
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(terminate).not.toHaveBeenCalled();
    finish();
    await disposal;
    expect(terminate).toHaveBeenCalledTimes(1);
  });
  it.each([0, -1, 2.5, Infinity, 11])('does not widen or disable a limit (%s)', (value) => {
    expect(() => resolvePreviewLimits({ maximum: 10 }, { maximum: value })).toThrow(RangeError);
  });
  it('rejects unknown limits and snapshots without retaining mutable input', () => {
    expect(() => resolvePreviewLimits({ maximum: 10 }, { unknown: 1 } as never)).toThrow(RangeError);
    const bytes = new Uint8Array([1, 2]);
    const snapshot = snapshotPreviewBytes(bytes.buffer, 2);
    bytes[0] = 9;
    expect([...new Uint8Array(snapshot)]).toEqual([1, 2]);
  });
});
