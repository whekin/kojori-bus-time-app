import { useSyncExternalStore } from 'react';

export type TtcHealthStatus =
  | 'healthy'
  | 'degraded'
  | 'offline'
  | 'rate-limited'
  | 'device-offline'
  /** Preview-only status for testing the unconfirmed timetable UI. */
  | 'schedule-stale';

interface TtcHealthState {
  lastSuccessAt: number | null;
  lastFailureAt: number | null;
  consecutiveFailures: number;
  isRateLimited: boolean;
}

export interface TtcHealthSnapshot extends TtcHealthState {
  status: TtcHealthStatus;
}

const listeners = new Set<() => void>();

const state: TtcHealthState = {
  lastSuccessAt: null,
  lastFailureAt: null,
  consecutiveFailures: 0,
  isRateLimited: false,
};

const OFFLINE_THRESHOLD_MS = 2 * 60 * 1000;
/** A failure followed by successes reads as "uneven" only this long. */
const FAILURE_WINDOW_MS = 3 * 60 * 1000;
let statusTimer: ReturnType<typeof setTimeout> | null = null;
let currentSnapshot: TtcHealthSnapshot = {
  status: 'healthy',
  lastSuccessAt: null,
  lastFailureAt: null,
  consecutiveFailures: 0,
  isRateLimited: false,
};

function emit() {
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

type HealthTimes = Pick<TtcHealthState, 'lastSuccessAt' | 'lastFailureAt' | 'isRateLimited'>;

/**
 * Latest result a failure → offline (or degraded while a success is still
 * recent). Latest result a success → degraded only while the failure is recent,
 * so one dropped request does not mark the whole session uneven.
 */
export function deriveTtcHealthStatus(times: HealthTimes, now: number): TtcHealthStatus {
  if (times.isRateLimited) return 'rate-limited';
  const { lastFailureAt, lastSuccessAt } = times;
  if (lastFailureAt === null) return 'healthy';

  const hasRecentSuccess = lastSuccessAt !== null && now - lastSuccessAt < OFFLINE_THRESHOLD_MS;
  const failureIsLatest = lastSuccessAt === null || lastFailureAt > lastSuccessAt;
  if (failureIsLatest) return hasRecentSuccess ? 'degraded' : 'offline';
  return now - lastFailureAt < FAILURE_WINDOW_MS ? 'degraded' : 'healthy';
}

/** When the derived status will next change on its own, if ever. */
export function nextTtcHealthTransitionAt(times: HealthTimes, now: number): number | null {
  if (times.isRateLimited) return null;
  const { lastFailureAt, lastSuccessAt } = times;
  if (lastFailureAt === null || lastSuccessAt === null) return null;
  const at =
    lastFailureAt > lastSuccessAt
      ? lastSuccessAt + OFFLINE_THRESHOLD_MS
      : lastFailureAt + FAILURE_WINDOW_MS;
  return at > now ? at : null;
}

function updateSnapshot(now = Date.now()) {
  const nextSnapshot: TtcHealthSnapshot = {
    status: deriveTtcHealthStatus(state, now),
    lastSuccessAt: state.lastSuccessAt,
    lastFailureAt: state.lastFailureAt,
    consecutiveFailures: state.consecutiveFailures,
    isRateLimited: state.isRateLimited,
  };

  const changed =
    nextSnapshot.status !== currentSnapshot.status ||
    nextSnapshot.lastSuccessAt !== currentSnapshot.lastSuccessAt ||
    nextSnapshot.lastFailureAt !== currentSnapshot.lastFailureAt ||
    nextSnapshot.consecutiveFailures !== currentSnapshot.consecutiveFailures;

  if (changed) {
    currentSnapshot = nextSnapshot;
    emit();
  }
}

function scheduleStatusTransition() {
  if (statusTimer) {
    clearTimeout(statusTimer);
    statusTimer = null;
  }

  const now = Date.now();
  const at = nextTtcHealthTransitionAt(state, now);
  if (at === null) return;

  statusTimer = setTimeout(() => {
    statusTimer = null;
    updateSnapshot();
    scheduleStatusTransition();
  }, at - now + 50);
}

function getSnapshot() {
  return currentSnapshot;
}

function getServerSnapshot() {
  return currentSnapshot;
}

export function reportTtcSuccess() {
  state.lastSuccessAt = Date.now();
  state.consecutiveFailures = 0;
  state.isRateLimited = false;
  updateSnapshot(state.lastSuccessAt);
  scheduleStatusTransition();
}

export function reportTtcFailure(isRateLimited = false) {
  state.lastFailureAt = Date.now();
  state.consecutiveFailures += 1;
  state.isRateLimited = isRateLimited;
  updateSnapshot(state.lastFailureAt);
  scheduleStatusTransition();
}

export function getTtcHealthSnapshot() {
  return currentSnapshot;
}

export function useTtcHealth() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
