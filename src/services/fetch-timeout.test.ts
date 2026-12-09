// @ts-expect-error Bun provides the test module at runtime.
import { describe, expect, it } from 'bun:test';

import { FetchTimeoutError, fetchWithTimeout, withTimeout } from './fetch-timeout';

const hang = (signal: AbortSignal) =>
  new Promise<never>((_, reject) => {
    const abort = () => reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort);
  });

describe('withTimeout', () => {
  it('rejects a stalled task with a timeout error and aborts it', async () => {
    let seen: AbortSignal | null = null;
    const run = withTimeout(signal => {
      seen = signal;
      return hang(signal);
    }, undefined, 10);
    await expect(run).rejects.toBeInstanceOf(FetchTimeoutError);
    expect(seen!.aborted).toBe(true);
  });

  it('rejects on time even when the transport ignores the abort', async () => {
    await expect(withTimeout(() => new Promise(() => {}), undefined, 10)).rejects.toBeInstanceOf(FetchTimeoutError);
  });

  it('forwards a caller abort as a cancellation, not a timeout', async () => {
    const controller = new AbortController();
    const run = withTimeout(hang, controller.signal, 10_000);
    controller.abort();
    await expect(run).rejects.toThrow('Aborted');
  });

  it('starts aborted when the caller signal already is', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(withTimeout(hang, controller.signal, 10_000)).rejects.toThrow('Aborted');
  });

  it('passes results through', async () => {
    expect(await withTimeout(async () => 7, undefined, 10)).toBe(7);
  });
});

it('fetchWithTimeout gives up on a stalled fetch', async () => {
  const fetcher = ((_: unknown, init?: RequestInit) => hang(init!.signal!)) as unknown as typeof fetch;
  await expect(fetchWithTimeout('https://example.test', {}, 10, fetcher)).rejects.toBeInstanceOf(FetchTimeoutError);
});
