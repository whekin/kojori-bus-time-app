/**
 * How often this phone asks TTC and how often TTC refuses, per day in Tbilisi.
 * Why, what the ranges are for and how to read the totals: docs/ttc-limits.md.
 *
 * Everything here is pure: `foldAsks` counts, `ttcReport` says in coarse ranges
 * what may leave the phone. Keeping and sending is ttc-stats-store.ts.
 */
export type TtcAskKind = 'positions' | 'arrivals' | 'other';

/** One finished request. Cancelled ones never get here. */
export type TtcAsk = {
  startedAt: number;
  finishedAt: number;
  kind: TtcAskKind;
  /** The HTTP status, `timeout`, or `offline` when the request never got as far as TTC. */
  result: number | 'timeout' | 'offline';
  /** The Retry-After header as it came. */
  retryAfter?: string | null;
};

type Windows = { minute: number; tenMinutes: number; hour: number };

export type TtcRefusal = {
  status: number;
  at: number;
  before: Windows;
  retryAfterMs: number | null;
  refusedMeanwhile: number;
  /** Null until TTC has answered again. */
  answeredAfterMs: number | null;
  /** False when the phone asked nothing for a while before that answer, so that TTC may have been back much earlier. */
  watched: boolean;
};

export type TtcDay = {
  day: string;
  requests: number;
  kinds: Record<TtcAskKind, number>;
  results: { ok: number; s403: number; s429: number; s520: number; other4xx: number; other5xx: number; timeout: number };
  /** Kept apart: it says something about the phone's network and nothing about TTC. */
  offline: number;
  most: Windows;
  /** Parts of the day in which TTC answered anything, with the statuses it refused with. */
  parts: Partial<Record<DayPart, number[]>>;
  refusals: TtcRefusal[];
  moreRefusals: number;
};

export type TtcStats = {
  version: 1;
  /** Today and the finished days not sent yet, oldest first. */
  days: TtcDay[];
  /** Requests of the last hour in steps of five seconds; `last` is the step of the last number. */
  recent: { last: number; counts: number[] };
  /** The refusal TTC has not answered after yet. */
  open: { day: string; index: number; kind: TtcAskKind; since: number; lastAt: number } | null;
  /** The day of the last attempt to send, so that there is one a day at most. */
  triedOn: string | null;
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const STEP = 5_000;
const HOUR_STEPS = HOUR / STEP;
export const MAX_REFUSALS_A_DAY = 5;
export const MAX_DAYS_SENT = 7;
const REFUSED = [403, 429, 503, 520];
/** The app asks again 60 s after a failure. Silence longer than this means that it had stopped asking. */
const STOPPED_ASKING = 2 * MINUTE;

export const DAY_PARTS = ['00-06', '06-09', '09-12', '12-15', '15-18', '18-21', '21-24'] as const;
export type DayPart = (typeof DAY_PARTS)[number];

/** Tbilisi is four hours ahead of UTC all year round. */
const tbilisi = (at: number) => new Date(at + 4 * HOUR);
export const tbilisiDay = (at: number) => tbilisi(at).toISOString().slice(0, 10);
const dayBefore = (day: string, days: number) => new Date(Date.parse(day) - days * DAY).toISOString().slice(0, 10);
export function dayPart(at: number): DayPart {
  const hour = tbilisi(at).getUTCHours();
  return DAY_PARTS[hour < 6 ? 0 : Math.floor(hour / 3) - 1]!;
}

export const emptyStats = (): TtcStats => ({ version: 1, days: [], recent: { last: 0, counts: [] }, open: null, triedOn: null });

/** Seconds or a date, whichever TTC sends. */
export function parseRetryAfter(value: string | null | undefined, now: number): number | null {
  const raw = value?.trim();
  if (!raw) return null;
  if (/^\d+$/.test(raw)) return Number(raw) * 1000;
  const date = Date.parse(raw);
  return Number.isNaN(date) ? null : Math.max(0, date - now);
}

function windowsAt({ last, counts }: TtcStats['recent'], step: number): Windows {
  const first = last - counts.length + 1;
  const sum = (ms: number) => counts.slice(Math.max(0, step - ms / STEP + 1 - first), Math.max(0, step + 1 - first)).reduce((n, count) => n + count, 0);
  return { minute: sum(MINUTE), tenMinutes: sum(10 * MINUTE), hour: sum(HOUR) };
}

function addRecent({ last, counts }: TtcStats['recent'], step: number): TtcStats['recent'] {
  // The first request, one after a long pause, or a clock that was put back.
  if (!counts.length || Math.abs(step - last) >= HOUR_STEPS) return { last: step, counts: [1] };
  if (step > last) return { last: step, counts: [...counts, ...Array<number>(step - last - 1).fill(0), 1].slice(-HOUR_STEPS) };
  const next = [...Array<number>(Math.max(0, last - step + 1 - counts.length)).fill(0), ...counts];
  next[next.length - 1 - (last - step)]! += 1;
  return { last, counts: next };
}

function dayOf(stats: TtcStats, day: string): TtcDay {
  const known = stats.days.find(d => d.day === day);
  if (known) return known;
  const fresh: TtcDay = {
    day, requests: 0, kinds: { positions: 0, arrivals: 0, other: 0 },
    results: { ok: 0, s403: 0, s429: 0, s520: 0, other4xx: 0, other5xx: 0, timeout: 0 },
    offline: 0, most: { minute: 0, tenMinutes: 0, hour: 0 }, parts: {}, refusals: [], moreRefusals: 0,
  };
  // Later days come only from a clock that was ahead, and would push the real ones out.
  stats.days = [...stats.days.filter(d => d.day < day), fresh].slice(-(MAX_DAYS_SENT + 1));
  return fresh;
}

function resultKey(result: number | 'timeout'): keyof TtcDay['results'] {
  if (result === 'timeout') return 'timeout';
  if (result === 403) return 's403';
  if (result === 429) return 's429';
  if (result === 520) return 's520';
  // Redirects are followed, so anything below 400 is an answer.
  return result < 400 ? 'ok' : result < 500 ? 'other4xx' : 'other5xx';
}

function count(stats: TtcStats, ask: TtcAsk) {
  const day = dayOf(stats, tbilisiDay(ask.startedAt));
  if (ask.result === 'offline') {
    day.offline += 1;
    return;
  }
  const step = Math.floor(ask.startedAt / STEP);
  const before = windowsAt(stats.recent, step);
  stats.recent = addRecent(stats.recent, step);
  const now = windowsAt(stats.recent, step);
  day.requests += 1;
  day.kinds[ask.kind] += 1;
  day.results[resultKey(ask.result)] += 1;
  day.most = {
    minute: Math.max(day.most.minute, now.minute),
    tenMinutes: Math.max(day.most.tenMinutes, now.tenMinutes),
    hour: Math.max(day.most.hour, now.hour),
  };
  if (ask.result === 'timeout') return;

  const refused = REFUSED.includes(ask.result);
  const part = (day.parts[dayPart(ask.startedAt)] ??= []);
  if (refused && !part.includes(ask.result)) part.push(ask.result);

  const { open } = stats;
  const opened = open && stats.days.find(d => d.day === open.day)?.refusals[open.index];
  if (refused && open) {
    if (opened) opened.refusedMeanwhile += 1;
    open.lastAt = Math.max(open.lastAt, ask.finishedAt);
  } else if (refused) {
    stats.open = { day: day.day, index: day.refusals.length, kind: ask.kind, since: ask.startedAt, lastAt: ask.finishedAt };
    if (day.refusals.length < MAX_REFUSALS_A_DAY) {
      day.refusals.push({
        status: ask.result, at: ask.startedAt, before, retryAfterMs: parseRetryAfter(ask.retryAfter, ask.finishedAt),
        refusedMeanwhile: 0, answeredAfterMs: null, watched: false,
      });
    } else {
      // Kept open all the same, or everything refused after it would count as one more refusal.
      stats.open.index = -1;
      day.moreRefusals += 1;
    }
  } else if (open && ask.result < 400 && ask.startedAt >= open.lastAt) {
    // TTC may refuse one question and answer another, so the same question has to be answered, unless nobody asks it any more.
    const gap = ask.finishedAt - open.lastAt;
    if (ask.kind !== open.kind && gap <= STOPPED_ASKING) return;
    if (opened) {
      opened.answeredAfterMs = ask.finishedAt - open.since;
      opened.watched = gap <= Math.max(STOPPED_ASKING, opened.answeredAfterMs / 4);
    }
    stats.open = null;
  }
}

/** Counts these requests, the app's and the follow service's together, in the order they were made. */
export function foldAsks(stats: TtcStats, asks: readonly TtcAsk[]): TtcStats {
  const next = JSON.parse(JSON.stringify(stats)) as TtcStats;
  for (const ask of [...asks].sort((a, b) => a.startedAt - b.startedAt)) count(next, ask);
  return next;
}

/** What the follow service wrote down while the app was closed: see TtcJournal.kt. */
export function readServiceAsks(json: string | null | undefined): TtcAsk[] {
  try {
    const rows: unknown = JSON.parse(json || '[]');
    if (!Array.isArray(rows)) return [];
    return rows.flatMap((row): TtcAsk[] => {
      if (!Array.isArray(row)) return [];
      const [startedAt, finishedAt, kind, result, retryAfter] = row as unknown[];
      if (!Number.isFinite(startedAt) || !Number.isFinite(finishedAt) || (kind !== 'positions' && kind !== 'arrivals')) return [];
      if (result !== 'timeout' && result !== 'offline' && !Number.isInteger(result)) return [];
      return [{ startedAt: startedAt as number, finishedAt: finishedAt as number, kind, result: result as TtcAsk['result'], retryAfter: typeof retryAfter === 'string' ? retryAfter : null }];
    });
  } catch {
    return [];
  }
}

// ── What leaves the phone ─────────────────────────────────────────────────────

/** Upper ends of the ranges; the last range is open. The server knows the same labels (src/ttc-counts.ts there). */
const RANGES = {
  /** No map, a map with one line, with two, with more. */
  minute: [0, 5, 15, 30, 60],
  tenMinutes: [0, 20, 60, 150, 300],
  hour: [0, 60, 300, 900, 1800],
  day: [0, 50, 200, 1000, 3000],
  failures: [0, 5, 20, 100],
} as const;

export function rangeOf(value: number, scale: keyof typeof RANGES): string {
  const ends = RANGES[scale];
  const index = ends.findIndex(end => value <= end);
  if (index === 0) return '0';
  const from = ends[index < 0 ? ends.length - 1 : index - 1]! + 1;
  return index < 0 ? `${from}+` : `${from}-${ends[index]}`;
}

/**
 * The app asks again after 60 s, so "up to 2 min" is the shortest that can be told, and most times are a little over a
 * whole minute. Rounded, or chance would decide on which side of an end they fall.
 */
export function spanOf(ms: number): string {
  const minutes = Math.round(ms / MINUTE);
  if (minutes <= 2) return 'up to 2 min';
  if (minutes <= 10) return '2-10 min';
  if (minutes <= 60) return '10-60 min';
  return minutes <= 360 ? '1-6 h' : 'over 6 h';
}

function reportDay(d: TtcDay) {
  return {
    day: d.day,
    requests: rangeOf(d.requests, 'day'),
    positions: rangeOf(d.kinds.positions, 'day'),
    arrivals: rangeOf(d.kinds.arrivals, 'day'),
    other: rangeOf(d.kinds.other, 'day'),
    ok: rangeOf(d.results.ok, 'day'),
    refused403: rangeOf(d.results.s403, 'failures'),
    refused429: rangeOf(d.results.s429, 'failures'),
    refused520: rangeOf(d.results.s520, 'failures'),
    other4xx: rangeOf(d.results.other4xx, 'failures'),
    other5xx: rangeOf(d.results.other5xx, 'failures'),
    timeouts: rangeOf(d.results.timeout, 'failures'),
    offline: rangeOf(d.offline, 'failures'),
    mostInMinute: rangeOf(d.most.minute, 'minute'),
    mostInTenMinutes: rangeOf(d.most.tenMinutes, 'tenMinutes'),
    mostInHour: rangeOf(d.most.hour, 'hour'),
    parts: DAY_PARTS.flatMap(part => {
      const refused = d.parts[part];
      return refused ? [{ part, refused: [...refused].sort((a, b) => a - b) }] : [];
    }),
    refusals: d.refusals.map(r => ({
      status: r.status,
      beforeMinute: rangeOf(r.before.minute, 'minute'),
      beforeTenMinutes: rangeOf(r.before.tenMinutes, 'tenMinutes'),
      beforeHour: rangeOf(r.before.hour, 'hour'),
      retryAfter: r.retryAfterMs === null ? 'none' : spanOf(r.retryAfterMs),
      answeredAfter: r.answeredAfterMs === null ? 'not yet' : spanOf(r.answeredAfterMs),
      watched: r.watched,
      refusedMeanwhile: rangeOf(r.refusedMeanwhile, 'failures'),
    })),
    moreRefusals: d.moreRefusals > 0,
  };
}

/** The finished days to send now, or none: already tried today, or yesterday's refusal may still get its answer. */
export function dueDays(stats: TtcStats, now: number): TtcDay[] {
  const today = tbilisiDay(now);
  if (stats.triedOn === today || stats.open?.day === dayBefore(today, 1)) return [];
  const oldest = dayBefore(today, MAX_DAYS_SENT);
  return stats.days.filter(d => d.day < today && d.day >= oldest);
}

export function ttcReport(days: TtcDay[], platform: 'android' | 'ios', appVersion: string) {
  return { version: 1, platform, appVersion, days: days.map(reportDay) };
}
