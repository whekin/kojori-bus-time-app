// @ts-expect-error Bun provides the test module at runtime.
import { expect, it } from 'bun:test';

import { dayPart, dueDays, emptyStats, foldAsks, parseRetryAfter, rangeOf, readServiceAsks, spanOf, tbilisiDay, ttcReport, type TtcAsk } from './ttc-stats';
import example from './ttc-report-example.json';

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const at = (time: string, day = '2026-12-28') => Date.parse(`${day}T${time}+04:00`);
const ask = (startedAt: number, result: TtcAsk['result'] = 200, kind: TtcAsk['kind'] = 'positions', retryAfter: string | null = null): TtcAsk =>
  ({ startedAt, finishedAt: startedAt + 100, kind, result, retryAfter });
/** One request every `every` ms, `count` times. */
const run = (from: number, every: number, count: number, result: TtcAsk['result'] = 200, kind: TtcAsk['kind'] = 'positions') =>
  Array.from({ length: count }, (_, i) => ask(from + i * every, result, kind));
const today = (asks: TtcAsk[]) => foldAsks(emptyStats(), asks).days.at(-1)!;

it('keeps days and parts of the day as they are in Tbilisi', () => {
  expect(tbilisiDay(Date.parse('2026-12-28T20:30:00Z'))).toBe('2026-12-29');
  expect(['00:00', '05:59', '06:00', '08:59', '12:00', '20:59', '21:00', '23:59'].map(time => dayPart(at(`${time}:00`))))
    .toEqual(['00-06', '00-06', '06-09', '06-09', '12-15', '18-21', '21-24', '21-24']);
});

it('counts by kind and by result, and a phone without a connection apart', () => {
  const day = today([
    ask(at('10:00:00')), ask(at('10:00:05'), 200, 'arrivals'), ask(at('10:00:10'), 403, 'other'), ask(at('10:00:15'), 429),
    ask(at('10:00:20'), 520), ask(at('10:00:25'), 503), ask(at('10:00:30'), 404), ask(at('10:00:35'), 'timeout'), ask(at('10:00:40'), 'offline'),
  ]);
  expect(day.requests).toBe(8);
  expect(day.kinds).toEqual({ positions: 6, arrivals: 1, other: 1 });
  expect(day.results).toEqual({ ok: 2, s403: 1, s429: 1, s520: 1, other4xx: 1, other5xx: 1, timeout: 1 });
  expect(day.offline).toBe(1);
  expect(day.most.minute).toBe(8);
  // Without a connection TTC is not even asked, so it says nothing about any part of the day.
  expect(today([ask(at('10:00:00'), 'offline'), ask(at('10:00:00'), 'timeout')]).parts).toEqual({});
});

it('finds the busiest minute, ten minutes and hour, also across saves and midnight', () => {
  // An open map with two lines: 24 positions and 2 arrivals a minute.
  const map = (from: number, minutes: number) => [...run(from, 2_500, minutes * 24), ...run(from, 30_000, minutes * 2, 200, 'arrivals')];
  expect(today(map(at('10:00:00'), 30)).most).toEqual({ minute: 26, tenMinutes: 260, hour: 780 });

  const inOne = foldAsks(emptyStats(), map(at('10:00:00'), 20));
  const inTwo = foldAsks(foldAsks(emptyStats(), map(at('10:00:00'), 10)), map(at('10:10:00'), 10));
  expect(inTwo).toEqual(inOne);

  const [before, after] = foldAsks(emptyStats(), run(at('23:59:30'), 5_000, 12)).days;
  expect([before!.day, before!.requests, after!.day, after!.requests, after!.most.minute]).toEqual(['2026-12-28', 6, '2026-12-29', 6, 12]);

  // Two hours apart, or a clock that was put back: nothing is left of the last hour.
  expect(today([ask(at('10:00:00')), ask(at('12:00:00'))]).most.hour).toBe(1);
  expect(foldAsks(foldAsks(emptyStats(), run(at('12:00:00'), 5_000, 9)), [ask(at('09:00:00'))]).recent.counts).toEqual([1]);
});

it('remembers what came before a refusal, how long it lasted and how many more were refused', () => {
  const day = today([
    ...run(at('08:50:00'), 60_000, 10), ...run(at('09:59:00'), 5_000, 12),
    ask(at('10:00:00'), 429, 'positions', '180'),
    ask(at('10:01:00'), 429), ask(at('10:01:30'), 429, 'arrivals'), ask(at('10:02:00'), 403), ask(at('10:03:05')), ask(at('10:03:10')),
  ]);
  expect(day.refusals).toEqual([{
    status: 429, at: at('10:00:00'), before: { minute: 11, tenMinutes: 12, hour: 12 }, retryAfterMs: 180_000,
    refusedMeanwhile: 3, answeredAfterMs: 185_100, watched: true,
  }]);
  expect(day.parts).toEqual({ '06-09': [], '09-12': [429, 403] });
});

it('takes only an answer to the same question for the end of a refusal, while that one is still asked', () => {
  const refused = [ask(at('10:00:00'), 403), ask(at('10:01:00'), 403)];
  const others = [ask(at('10:00:30'), 200, 'arrivals'), ask(at('10:01:30'), 200, 'arrivals')];
  const open = foldAsks(emptyStats(), [...refused, ...others]);
  expect(open.days[0]!.refusals[0]).toMatchObject({ refusedMeanwhile: 1, answeredAfterMs: null });
  // The map was left. The next answer to anything shows that TTC is back, but not since when.
  expect(foldAsks(open, [ask(at('10:20:00'), 200, 'arrivals')]).days[0]!.refusals[0]).toMatchObject({ answeredAfterMs: 1_200_100, watched: false });
  // A request that was on its way when the refusal came proves nothing.
  const both = [{ ...ask(at('10:00:00'), 403), finishedAt: at('10:00:02') }, ask(at('10:00:01'))];
  expect(today(both).refusals[0]!.answeredAfterMs).toBeNull();
});

it('writes down five refusals a day and counts the rest as one more each', () => {
  const day = today(Array.from({ length: 8 }, (_, i) => [ask(at('10:00:00') + i * 5 * MINUTE, 520), ask(at('10:01:00') + i * 5 * MINUTE, 520), ask(at('10:02:00') + i * 5 * MINUTE)]).flat());
  expect(day.refusals).toHaveLength(5);
  expect(day.moreRefusals).toBe(3);
  expect(day.results.s520).toBe(16);
});

it('puts the requests of the follow service into the same order', () => {
  const start = at('10:00:00');
  const service = readServiceAsks(JSON.stringify([
    [start + MINUTE, start + MINUTE + 90, 'positions', 403, null], [start + 6 * MINUTE, start + 6 * MINUTE + 90, 'positions', 200, null],
    [start + 7 * MINUTE, start + 7 * MINUTE + 90, 'arrivals', 'offline', null],
  ]));
  const day = foldAsks(emptyStats(), [ask(start, 403), ask(at('10:30:00')), ...service]).days[0]!;
  expect(day.requests).toBe(4);
  expect(day.offline).toBe(1);
  // Not the half an hour until the app was opened again.
  expect(day.refusals).toMatchObject([{ refusedMeanwhile: 1, answeredAfterMs: 6 * MINUTE + 90 }]);
});

it('ignores anything odd from the native part', () => {
  for (const odd of [null, undefined, '', 'x', '{}', '[1,null,["a"]]', '[[1,2,"trips",200,null]]', '[[1,2,"arrivals","lost",null]]']) expect(readServiceAsks(odd)).toEqual([]);
});

it('stays small', () => {
  let stats = emptyStats();
  for (let day = 1; day <= 20; day += 1) {
    const from = at('00:00:00', `2026-12-${String(day).padStart(2, '0')}`);
    stats = foldAsks(stats, Array.from({ length: 2_000 }, (_, i) => ask(from + i * 40 * SECOND, i % 3 ? 200 : 403)));
  }
  expect(stats.days).toHaveLength(8);
  expect(JSON.stringify(stats).length).toBeLessThan(20_000);
  // The server takes no more than this.
  const body = ttcReport(dueDays({ ...stats, open: null }, at('09:00:00', '2026-12-21')), 'android', '2026.12.27-and-some-more-letters');
  expect(body.days).toHaveLength(7);
  expect(JSON.stringify(body).length).toBeLessThan(16_384);
});

it('a clock that ran ahead does not push the real days out', () => {
  const ahead = foldAsks(emptyStats(), Array.from({ length: 8 }, (_, i) => ask(at('10:00:00', `2027-03-0${i + 1}`))));
  expect(foldAsks(ahead, [ask(at('10:00:00'))]).days.map(d => d.day)).toEqual(['2026-12-28']);
});

it('reads Retry-After as seconds or as a date', () => {
  const now = Date.parse('2026-12-28T06:00:00Z');
  expect(['120', ' 5 ', 'Mon, 28 Dec 2026 06:10:00 GMT', 'Mon, 28 Dec 2026 05:00:00 GMT', 'soon', '', null].map(value => parseRetryAfter(value, now)))
    .toEqual([120_000, 5_000, 600_000, 0, null, null, null]);
});

it('gives ranges and never a number', () => {
  expect([0, 1, 5, 6, 30, 31, 60, 61, 400].map(n => rangeOf(n, 'minute'))).toEqual(['0', '1-5', '1-5', '6-15', '16-30', '31-60', '31-60', '61+', '61+']);
  expect([1_560, 1_801].map(n => rangeOf(n, 'hour'))).toEqual(['901-1800', '1801+']);
  // The second time the app asks again is a little more than two minutes later.
  expect([60.1, 120.1, 180.1, 600.1, 3_600.1, 3_700, 30_000].map(s => spanOf(s * SECOND))).toEqual(['up to 2 min', 'up to 2 min', '2-10 min', '2-10 min', '10-60 min', '1-6 h', 'over 6 h']);
});

it('sends finished days once a day, and waits a day for the end of a refusal', () => {
  const stats = foldAsks(emptyStats(), [ask(at('10:00:00', '2026-12-27')), ask(at('10:00:00'))]);
  expect(dueDays(stats, at('23:00:00'))).toMatchObject([{ day: '2026-12-27' }]);
  expect(dueDays({ ...stats, triedOn: '2026-12-28' }, at('23:00:00'))).toEqual([]);
  expect(dueDays(stats, at('00:10:00', '2026-12-29')).map(d => d.day)).toEqual(['2026-12-27', '2026-12-28']);
  expect(dueDays(stats, at('10:00:00', '2027-01-04')).map(d => d.day)).toEqual(['2026-12-28']);
  const refused = foldAsks(stats, [ask(at('23:50:00'), 403)]);
  expect(dueDays(refused, at('08:00:00', '2026-12-29'))).toEqual([]);
  expect(dueDays(refused, at('08:00:00', '2026-12-30')).map(d => d.day)).toEqual(['2026-12-27', '2026-12-28']);
});

/** The same file is in the backend's tests: what one sends the other has to take. */
it('sends what the server expects', () => {
  const day = today([
    // Half an hour of an open map with two lines, refused in the middle.
    ...run(at('09:40:00'), 2_500, 480), ...run(at('09:40:00'), 30_000, 40, 200, 'arrivals'), ask(at('09:40:01'), 200, 'other'),
    ask(at('10:00:01'), 429, 'positions', '180'), ...run(at('10:01:01'), 60_000, 3, 429), ask(at('10:04:01')), ask(at('19:00:00'), 'offline'),
    ask(at('19:10:00')),
  ]);
  expect(ttcReport([day], 'android', '2026.12.27')).toEqual(example as never);
});
