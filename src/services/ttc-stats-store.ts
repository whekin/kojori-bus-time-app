import AsyncStorage from '@react-native-async-storage/async-storage';

import { FetchTimeoutError, fetchWithTimeout } from '@/services/fetch-timeout';
import { dueDays, emptyStats, foldAsks, readServiceAsks, tbilisiDay, ttcReport, type TtcAsk, type TtcStats } from '@/services/ttc-stats';

/**
 * Keeps the counts of ttc-stats.ts on the phone and sends the finished days, at
 * most once a day. Requests wait in memory; they are counted and saved at most
 * this often, and when the app leaves the foreground.
 */
const STORAGE_KEY = '@gzaap_ttc_stats_v1';
const SAVE_DELAY_MS = 45_000;
const MAX_WAITING = 1000;

type Options = {
  apiUrl: string;
  platform: 'android' | 'ios';
  appVersion: string;
  /** Hands over what the follow service asked by itself, once. */
  takeServiceAsks?: () => string | null;
  now?: () => number;
  fetcher?: typeof fetch;
  timeoutMs?: number;
};

let options: Options | null = null;
/** Off once the rider has said so. Until the settings are read, requests wait. */
let off = false;
let waiting: TtcAsk[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let stats: TtcStats | null = null;
let work = Promise.resolve();

export function countTtcRequest(ask: TtcAsk) {
  if (off) return;
  waiting.push(ask);
  if (waiting.length > MAX_WAITING) waiting.shift();
  if (options) schedule();
}

function schedule() {
  timer ??= setTimeout(() => { void saveTtcStats(); }, SAVE_DELAY_MS);
}

function queue(task: () => Promise<void>) {
  // Statistics never get in the rider's way: whatever fails here is tried again with the next requests.
  work = work.then(task).catch(() => {});
  return work;
}

async function read(): Promise<TtcStats> {
  try {
    const saved = JSON.parse((await AsyncStorage.getItem(STORAGE_KEY)) ?? 'null') as TtcStats | null;
    if (saved?.version === 1 && Array.isArray(saved.days) && Array.isArray(saved.recent?.counts)) return saved;
  } catch { /* start anew */ }
  return emptyStats();
}

const write = (next: TtcStats) => {
  stats = next;
  return AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
};

function serviceAsks({ takeServiceAsks }: Options) {
  try {
    return readServiceAsks(takeServiceAsks?.());
  } catch {
    // The app's own requests count without the native part.
    return [];
  }
}

/** Counts what has been asked since the last time and saves it, then sends the finished days if it is time to. */
export async function saveTtcStats() {
  if (timer) clearTimeout(timer);
  timer = null;
  await queue(async () => {
    if (!options) return;
    stats ??= await read();
    const asks = [...waiting, ...serviceAsks(options)];
    waiting = [];
    if (asks.length) await write(foldAsks(stats, asks));
  });
  await send();
}

/** The request itself stays out of the queue, so a slow server never holds up what is saved on leaving the app. */
async function send() {
  let body: string | null = null;
  let sent: string[] = [];
  const using = options;
  await queue(async () => {
    if (!using || options !== using || !stats) return;
    const at = using.now?.() ?? Date.now();
    const days = dueDays(stats, at);
    if (!days.length) return;
    // Noted first: an app closed half-way must not send the same days again today.
    await write({ ...stats, triedOn: tbilisiDay(at) });
    sent = days.map(({ day }) => day);
    body = JSON.stringify(ttcReport(days, using.platform, using.appVersion));
  });
  if (!using || !body) return;
  const arrived = await fetchWithTimeout(
    `${using.apiUrl}/v1/ttc-counts`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body },
    using.timeoutMs,
    using.fetcher ?? fetch,
    // Without an answer in time it may have been counted all the same, and a day lost is better than one counted twice.
  ).then(response => response.ok, error => error instanceof FetchTimeoutError);
  if (arrived) await queue(async () => { if (stats) await write({ ...stats, days: stats.days.filter(({ day }) => !sent.includes(day)) }); });
}

/** The rider lets the app count. Call it again whenever the app comes back to the front. */
export function startTtcStats(next: Options) {
  off = false;
  options = next;
  return saveTtcStats();
}

/** The rider does not want to be counted: nothing more is counted, and what was counted is forgotten. */
export function forgetTtcStats(takeServiceAsks?: () => string | null) {
  off = true;
  options = null;
  waiting = [];
  if (timer) clearTimeout(timer);
  timer = null;
  return queue(async () => {
    if (!off) return;
    stats = null;
    await AsyncStorage.removeItem(STORAGE_KEY);
    takeServiceAsks?.();
  });
}
