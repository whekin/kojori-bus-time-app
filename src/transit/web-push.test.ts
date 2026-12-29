// @ts-expect-error Bun provides the test module at runtime.
import { expect, test } from 'bun:test';
import type { FollowPlan } from './follow';
import type { EstimatedDeparture } from './our-times';
import { eligible, hasTime, LEADS, reminderFor } from './web-push';

test('a reminder contains only the public selection and nearest sixteen slots, including the chosen bus', () => {
  const plan = {
    route: { shortName: '380', id: '1:R97505', pattern: '1:01', mode: 'BUS' },
    stop: { id: '1:2994', label: 'private', lat: 41, lon: 44 }, lookupStopId: '1:3932',
    scheduledAt: 21, from: 20, to: 22, basis: 'typical', liveAt: null,
    ttc: { base: 'private', key: 'private' }, tripId: 'private', stopName: 'private',
    slots: Array.from({ length: 35 }, (_, i) => ({ at: i, expected: i, earliest: i - 1, extra: 'private' })),
    skips: { minutes: 8, past: 9, ahead: 11, driven: [{ id: 'private', minutes: 4 }] },
  } as unknown as FollowPlan;
  const reminder = reminderFor(plan, 'ka', 45);
  expect(reminder.bus.stop.id).toBe('1:2994');
  expect(reminder.plan).toEqual({
    route: '380', routeId: '1:R97505', pattern: '1:01', stopId: '1:3932', lang: 'ka', leadMinutes: 45,
    scheduledAt: 21, from: 20, to: 22, basis: 'typical', liveAt: null, skips: { minutes: 8, past: 9, ahead: 11 },
    slots: Array.from({ length: 16 }, (_, i) => ({ at: i + 13, expected: i + 13, earliest: i + 12 })),
  });
  expect(plan.slots[0].at).toBe(0);
});

test('the web bell excludes expired and far future trips and unsuitable route names', () => {
  const now = Date.now();
  const can = (ms: number, route = '316', ttcLiveMs: number | null = null) =>
    eligible({ boarding: { route: { shortName: route } }, scheduledEpochMs: now + ms, ttcLiveMs } as EstimatedDeparture, now);
  expect(can(5 * 60_000)).toBe(true);
  expect(can(5 * 60_000 - 1)).toBe(false);
  expect(can(0)).toBe(false);
  expect(can(-1)).toBe(false);
  expect(can(5 * 60_000, '316', now - 1)).toBe(false);
  expect(can(26 * 3_600_000 + 1)).toBe(false);
  expect(can(5 * 60_000, 'Invalid route')).toBe(false);
  const soon = { boarding: { route: { shortName: '380' } }, scheduledEpochMs: now + 5 * 60_000,
    typical: { from: now - 2 * 60_000, to: now + 8 * 60_000 }, ttcLiveMs: null };
  expect(eligible(soon as EstimatedDeparture, now)).toBe(false);
});

test('every lead requires enough time even if live data disappears or a bus arrives early', () => {
  const now = Date.now();
  for (const lead of LEADS) {
    const from = now + lead * 60_000;
    const plan = { from, to: from + 60_000, liveAt: null };
    expect(hasTime(plan, lead, now)).toBe(true);
    expect(hasTime(plan, lead, now + 1)).toBe(false);
    expect(hasTime({ ...plan, liveAt: from - 1 }, lead, now)).toBe(false);
    expect(hasTime({ ...plan, liveAt: from + 1 }, lead, now + 1)).toBe(false);
    expect(hasTime({ ...plan, liveAt: now + 27 * 3_600_000 }, lead, now)).toBe(false);
  }
});
