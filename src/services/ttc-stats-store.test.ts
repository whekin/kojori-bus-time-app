// @ts-expect-error Bun provides the test module at runtime.
import { afterEach, beforeEach, expect, it, jest, mock } from 'bun:test';

import type { Boarding } from '@/transit/model';

const disk = new Map<string, string>();
let writes = 0;
mock.module('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => disk.get(key) ?? null,
    setItem: async (key: string, value: string) => { writes += 1; disk.set(key, value); },
    removeItem: async (key: string) => { disk.delete(key); },
    multiGet: async (keys: string[]) => keys.map(key => [key, disk.get(key) ?? null]),
  },
}));
const { countTtcRequest, forgetTtcStats, saveTtcStats, startTtcStats } = await import('@/services/ttc-stats-store');
const { fetchTtcJson } = await import('@/services/ttc');

const KEY = '@gzaap_ttc_stats_v1';
const at = (day: number, hour = 10) => Date.parse(`2026-12-${day}T${hour}:00:00+04:00`);
const ask = (startedAt: number, result: number | 'offline' = 200) => ({ startedAt, finishedAt: startedAt + 100, kind: 'positions' as const, result });
const saved = () => JSON.parse(disk.get(KEY) ?? 'null');

function server(answer: () => Promise<Response> = async () => new Response(null, { status: 204 })) {
  const bodies: { days: { day: string }[] }[] = [];
  const urls: string[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    urls.push(url);
    bodies.push(JSON.parse(String(init.body)));
    return answer();
  }) as unknown as typeof fetch;
  return { bodies, urls, fetcher, days: () => bodies.map(body => body.days.map(({ day }) => day)) };
}
const options = (now: number, fetcher: typeof fetch) => ({ apiUrl: 'https://api.example', platform: 'android' as const, appVersion: '2026.12.27', now: () => now, fetcher });

beforeEach(async () => {
  await forgetTtcStats();
  disk.clear();
  writes = 0;
  await startTtcStats(options(at(20), server().fetcher));
});
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

it('writes once for many requests', async () => {
  jest.useFakeTimers();
  try {
    const { fetcher } = server();
    await startTtcStats(options(at(28), fetcher));
    for (let i = 0; i < 50; i += 1) countTtcRequest(ask(at(28) + i * 1_000));
    await Promise.resolve();
    expect(writes).toBe(0);
    jest.advanceTimersByTime(45_000);
    await saveTtcStats();
    expect(writes).toBe(1);
    expect(saved().days[0].requests).toBe(50);
    await saveTtcStats();
    expect(writes).toBe(1);
  } finally {
    jest.useRealTimers();
  }
});

it('sends a finished day once, and the next one the day after', async () => {
  const { days, urls, bodies, fetcher } = server();
  await startTtcStats(options(at(27), fetcher));
  countTtcRequest(ask(at(27)));
  await saveTtcStats();
  expect(bodies).toHaveLength(0);
  await startTtcStats(options(at(28), fetcher));
  await startTtcStats(options(at(28, 18), fetcher));
  countTtcRequest(ask(at(28)));
  await saveTtcStats();
  expect(days()).toEqual([['2026-12-27']]);
  await startTtcStats(options(at(29), fetcher));
  await startTtcStats(options(at(30), fetcher));
  expect(days()).toEqual([['2026-12-27'], ['2026-12-28']]);
  expect(urls[0]).toBe('https://api.example/v1/ttc-counts');
  expect(saved().days).toEqual([]);
});

it('keeps the days when the server refuses or is missing, and tries again only the next day', async () => {
  const refusing = server(async () => new Response(null, { status: 503 }));
  countTtcRequest(ask(at(26)));
  await startTtcStats(options(at(27), refusing.fetcher));
  await startTtcStats(options(at(27, 20), refusing.fetcher));
  expect(refusing.bodies).toHaveLength(1);
  const missing = server(async () => { throw new TypeError('Network request failed'); });
  await startTtcStats(options(at(28), missing.fetcher));
  const { days, fetcher } = server();
  await startTtcStats(options(at(29), fetcher));
  expect(days()).toEqual([['2026-12-26']]);
});

it('does not send a day again that may have arrived', async () => {
  const silent = server(() => new Promise(() => {}));
  countTtcRequest(ask(at(26)));
  await startTtcStats({ ...options(at(27), silent.fetcher), timeoutMs: 10 });
  const { bodies, fetcher } = server();
  await startTtcStats(options(at(28), fetcher));
  expect(silent.bodies).toHaveLength(1);
  expect(bodies).toHaveLength(0);
});

it('saves on leaving the app while a report is still on its way', async () => {
  let answer = (_: Response) => {};
  const slow = server(() => new Promise(resolve => { answer = resolve; }));
  countTtcRequest(ask(at(26)));
  const sending = startTtcStats(options(at(27), slow.fetcher));
  while (!slow.bodies.length) await new Promise(resolve => setTimeout(resolve, 1));
  countTtcRequest(ask(at(27)));
  await saveTtcStats();
  expect(saved().days.map((d: { day: string }) => d.day)).toEqual(['2026-12-26', '2026-12-27']);
  answer(new Response(null, { status: 204 }));
  await sending;
  expect(saved().days.map((d: { day: string }) => d.day)).toEqual(['2026-12-27']);
});

it('takes what the follow service asked, and works with a native part that cannot tell', async () => {
  const { fetcher } = server();
  let service: string | null = JSON.stringify([[at(28), at(28) + 90, 'arrivals', 403, null]]);
  const takeServiceAsks = () => { const all = service; service = null; return all; };
  await startTtcStats({ ...options(at(28), fetcher), takeServiceAsks });
  await saveTtcStats();
  expect(saved().days[0]).toMatchObject({ requests: 1, kinds: { arrivals: 1 }, results: { s403: 1 } });
  countTtcRequest(ask(at(28, 11)));
  await startTtcStats({ ...options(at(28, 11), fetcher), takeServiceAsks: () => { throw new Error('No such function'); } });
  await startTtcStats(options(at(28, 11), fetcher));
  expect(saved().days[0]).toMatchObject({ requests: 2, kinds: { positions: 1, arrivals: 1 } });
});

it('forgets everything when the rider turns the count off, also what the service asked', async () => {
  const { bodies, fetcher } = server();
  await startTtcStats(options(at(27), fetcher));
  countTtcRequest(ask(at(27)));
  await saveTtcStats();
  let taken = 0;
  await forgetTtcStats(() => { taken += 1; return '[]'; });
  countTtcRequest(ask(at(27, 12)));
  await saveTtcStats();
  expect(taken).toBe(1);
  expect(disk.has(KEY)).toBe(false);
  await startTtcStats(options(at(28), fetcher));
  expect(bodies).toHaveLength(0);

  countTtcRequest(ask(at(28)));
  await saveTtcStats();
  await forgetTtcStats(() => { throw new Error('No such function'); });
  expect(disk.has(KEY)).toBe(false);
});

it('starts anew after an unreadable save', async () => {
  const { fetcher } = server();
  await forgetTtcStats();
  disk.set(KEY, '{"version":1,"days":');
  await startTtcStats(options(at(28), fetcher));
  countTtcRequest(ask(at(28)));
  await saveTtcStats();
  expect(saved().days[0].requests).toBe(1);
});

it('counts real answers of TTC, refusals with Retry-After, dead connections and deadlines, but nothing cancelled', async () => {
  const { fetcher } = server();
  const answers: (() => Promise<Response>)[] = [
    async () => Response.json([]),
    async () => new Response('no', { status: 429, headers: { 'Retry-After': '90' } }),
    async () => new Response('<html>', { status: 200 }),
    async () => { throw new TypeError('Network request failed'); },
  ];
  for (const answer of answers) {
    globalThis.fetch = answer as unknown as typeof fetch;
    await fetchTtcJson('https://example.test/x', 'vehicle-positions').catch(() => {});
  }
  const hanging = ((_: unknown, init?: RequestInit) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })));
  })) as typeof fetch;
  globalThis.fetch = hanging;
  const left = new AbortController();
  const cancelled = fetchTtcJson('https://example.test/x', 'arrivals', left.signal).catch(() => {});
  left.abort();
  await cancelled;
  await startTtcStats(options(Date.now(), fetcher));
  expect(saved().days[0]).toMatchObject({
    requests: 3, offline: 1, kinds: { positions: 3, arrivals: 0, other: 0 }, results: { ok: 2, s429: 1, timeout: 0 },
    refusals: [{ status: 429, retryAfterMs: 90_000 }],
  });
});

it('counts a request the data layer gave up on as a timeout, once', async () => {
  const { fetcher } = server();
  const { QueryClient } = await import('@tanstack/react-query');
  const { positionsQuery } = await import('@/transit/data');
  jest.useFakeTimers();
  try {
    globalThis.fetch = ((_: unknown, init?: RequestInit) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })));
    })) as typeof fetch;
    const boarding = { route: { id: '1:R1' }, pattern: { patternSuffix: '0:01' } } as Boarding;
    const asked = new QueryClient().fetchQuery(positionsQuery(boarding, true)).catch(() => {});
    for (let i = 0; i < 10; i += 1) await Promise.resolve();
    jest.advanceTimersByTime(20_001);
    await asked;
  } finally {
    jest.useRealTimers();
  }
  await startTtcStats(options(Date.now(), fetcher));
  expect(saved().days[0].results).toMatchObject({ ok: 0, timeout: 1 });
});
