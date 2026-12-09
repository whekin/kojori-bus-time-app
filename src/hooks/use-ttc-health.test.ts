// @ts-expect-error Bun provides the test module at runtime.
import { afterEach, describe, expect, it, setSystemTime } from 'bun:test';

import {
  deriveTtcHealthStatus,
  getTtcHealthSnapshot,
  nextTtcHealthTransitionAt,
  reportTtcFailure,
  reportTtcSuccess,
} from './use-ttc-health';

const MIN = 60_000;
const t0 = Date.parse('2026-12-09T08:00:00Z');

afterEach(() => {
  setSystemTime();
});

describe('deriveTtcHealthStatus', () => {
  const at = (lastSuccessAt: number | null, lastFailureAt: number | null) => ({
    lastSuccessAt,
    lastFailureAt,
    isRateLimited: false,
  });

  it('is healthy without failures', () => {
    expect(deriveTtcHealthStatus(at(t0, null), t0 + 10 * MIN)).toBe('healthy');
  });

  it('is degraded right after a failure that followed a success', () => {
    expect(deriveTtcHealthStatus(at(t0, t0 + 1000), t0 + 2000)).toBe('degraded');
  });

  it('goes offline once the last success is old and the failure is latest', () => {
    expect(deriveTtcHealthStatus(at(t0, t0 + 1000), t0 + 3 * MIN)).toBe('offline');
    expect(deriveTtcHealthStatus(at(null, t0), t0 + 1000)).toBe('offline');
  });

  it('recovers to healthy once a success follows and the failure ages out', () => {
    const times = at(t0 + 30_000, t0);
    expect(deriveTtcHealthStatus(times, t0 + 31_000)).toBe('degraded');
    expect(deriveTtcHealthStatus(times, t0 + 10 * MIN)).toBe('healthy');
  });

  it('reports rate limiting first', () => {
    expect(deriveTtcHealthStatus({ ...at(t0, t0), isRateLimited: true }, t0)).toBe('rate-limited');
  });
});

describe('nextTtcHealthTransitionAt', () => {
  it('schedules the end of the failure window after a recovery', () => {
    const times = { lastSuccessAt: t0 + 1000, lastFailureAt: t0, isRateLimited: false };
    const at = nextTtcHealthTransitionAt(times, t0 + 2000);
    expect(at).not.toBeNull();
    expect(deriveTtcHealthStatus(times, at!)).toBe('healthy');
    expect(deriveTtcHealthStatus(times, at! - 1)).toBe('degraded');
  });

  it('schedules the offline flip while the failure is latest', () => {
    const times = { lastSuccessAt: t0, lastFailureAt: t0 + 1000, isRateLimited: false };
    const at = nextTtcHealthTransitionAt(times, t0 + 2000);
    expect(deriveTtcHealthStatus(times, at!)).toBe('offline');
  });

  it('has nothing to schedule once settled', () => {
    expect(
      nextTtcHealthTransitionAt({ lastSuccessAt: t0 + 1000, lastFailureAt: t0, isRateLimited: false }, t0 + 10 * MIN),
    ).toBeNull();
  });
});

it('one old failure does not pin the session at degraded', () => {
  setSystemTime(new Date(t0));
  reportTtcSuccess();
  reportTtcFailure();
  expect(getTtcHealthSnapshot().status).toBe('degraded');
  for (let i = 1; i <= 20; i++) {
    setSystemTime(new Date(t0 + i * 30_000));
    reportTtcSuccess();
  }
  expect(getTtcHealthSnapshot().status).toBe('healthy');
});
