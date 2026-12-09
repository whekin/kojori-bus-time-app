// @ts-expect-error Bun provides the test module at runtime.
import { afterEach, beforeEach, expect, it, jest, mock } from 'bun:test';

const store = new Map<string, string>();
let writes = 0;
mock.module('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => store.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      writes += 1;
      store.set(key, value);
    },
    removeItem: async (key: string) => {
      store.delete(key);
    },
  },
}));
const log = await import('@/services/ttc-query-log');

const entry = (startedAt: number) => ({
  kind: 'vehicle-positions' as const,
  endpoint: 'v3/routes/1:R97505/positions?patternSuffixes=0:01',
  startedAt,
  finishedAt: startedAt + 300,
  durationMs: 300,
  ok: true,
  statusCode: 200,
  errorCode: null,
});

beforeEach(async () => {
  jest.useFakeTimers();
  await log.clearTtcQueryLog();
  store.clear();
  writes = 0;
});
afterEach(() => {
  jest.useRealTimers();
});

it('keeps requests in memory and saves them in one debounced write', async () => {
  for (let i = 0; i < 50; i++) log.recordTtcQuery(entry(i));
  expect(log.getTtcQueryLogSnapshot().entries).toHaveLength(50);
  await Promise.resolve();
  expect(writes).toBe(0);

  jest.advanceTimersByTime(60_000);
  await log.flushTtcQueryLog();
  expect(writes).toBe(1);
  expect(JSON.parse(store.get('@ttc_query_log_v1')!)).toHaveLength(50);
});

it('saves pending entries at once on flush and skips a flush with nothing new', async () => {
  log.recordTtcQuery(entry(1));
  await log.flushTtcQueryLog();
  await log.flushTtcQueryLog();
  expect(writes).toBe(1);
  jest.advanceTimersByTime(60_000);
  await log.flushTtcQueryLog();
  expect(writes).toBe(1);
});

it('keeps requests recorded while the stored log was loading', async () => {
  store.set('@ttc_query_log_v1', JSON.stringify([{ ...entry(1), id: 'old' }]));
  log.recordTtcQuery(entry(2));
  await log.hydrateTtcQueryLog();
  expect(log.getTtcQueryLogSnapshot().entries.map(e => e.startedAt)).toEqual([2, 1]);
});
