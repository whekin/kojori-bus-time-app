import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = '@ttc_query_log_v1';
const MAX_LOG_ENTRIES = 240;
/**
 * The full log is ~60 KB of JSON, so it is not rewritten per request: it lives
 * in memory and is saved at most this often, and when the app leaves the
 * foreground (flushTtcQueryLog).
 */
const PERSIST_DELAY_MS = 45_000;

export type TtcQueryKind =
  | 'catalog'
  | 'arrivals'
  | 'vehicle-positions'
  | 'schedule'
  | 'route-stops'
  | 'route-polylines'
  | 'stop-details';

export interface TtcQueryLogEntry {
  id: string;
  kind: TtcQueryKind;
  endpoint: string;
  startedAt: number;
  finishedAt: number;
  durationMs: number;
  ok: boolean;
  statusCode: number | null;
  errorCode: string | null;
}

export interface TtcQueryLogMetrics {
  queriesLastMinute: number;
  queriesLastTenMinutes: number;
  totalQueries: number;
  totalErrors: number;
}

export interface TtcQueryLogSnapshot {
  entries: TtcQueryLogEntry[];
  metrics: TtcQueryLogMetrics;
  hydrated: boolean;
}

const listeners = new Set<() => void>();
let persistChain = Promise.resolve();
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let dirty = false;

let snapshot: TtcQueryLogSnapshot = {
  entries: [],
  metrics: {
    queriesLastMinute: 0,
    queriesLastTenMinutes: 0,
    totalQueries: 0,
    totalErrors: 0,
  },
  hydrated: false,
};

function emit() {
  listeners.forEach(listener => listener());
}

export function calculateTtcQueryMetrics(entries: TtcQueryLogEntry[], now = Date.now()): TtcQueryLogMetrics {
  const oneMinuteAgo = now - 60_000;
  const tenMinutesAgo = now - 10 * 60_000;

  return {
    queriesLastMinute: entries.filter(entry => entry.startedAt >= oneMinuteAgo).length,
    queriesLastTenMinutes: entries.filter(entry => entry.startedAt >= tenMinutesAgo).length,
    totalQueries: entries.length,
    totalErrors: entries.filter(entry => !entry.ok).length,
  };
}

function setSnapshot(entries: TtcQueryLogEntry[], hydrated = snapshot.hydrated) {
  snapshot = {
    entries,
    metrics: calculateTtcQueryMetrics(entries),
    hydrated,
  };
  emit();
}

function schedulePersist() {
  dirty = true;
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    void flushTtcQueryLog();
  }, PERSIST_DELAY_MS);
}

/** Saves pending log entries now (app going to the background). */
export function flushTtcQueryLog() {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  if (dirty) {
    dirty = false;
    const entries = snapshot.entries;
    persistChain = persistChain
      .catch(() => {})
      .then(() => AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(entries)))
      .catch(() => {});
  }
  return persistChain;
}

export async function hydrateTtcQueryLog() {
  let stored: TtcQueryLogEntry[] = [];
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) stored = parsed as TtcQueryLogEntry[];
  } catch {
    /* Start a fresh log. */
  }
  // Requests made while the log was loading stay in front of the stored ones.
  const ids = new Set(snapshot.entries.map(entry => entry.id));
  const merged = [...snapshot.entries, ...stored.filter(entry => !ids.has(entry.id))];
  setSnapshot(merged.slice(0, MAX_LOG_ENTRIES), true);
}

export function subscribeTtcQueryLog(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getTtcQueryLogSnapshot() {
  return snapshot;
}

export async function clearTtcQueryLog() {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = null;
  dirty = false;
  setSnapshot([], true);
  await persistChain;
  await AsyncStorage.removeItem(STORAGE_KEY).catch(() => {});
}

export function recordTtcQuery(entry: Omit<TtcQueryLogEntry, 'id'>) {
  const nextEntry: TtcQueryLogEntry = {
    ...entry,
    id: `${entry.startedAt}-${entry.kind}-${Math.random().toString(36).slice(2, 8)}`,
  };

  const nextEntries = [nextEntry, ...snapshot.entries].slice(0, MAX_LOG_ENTRIES);
  setSnapshot(nextEntries, snapshot.hydrated);
  schedulePersist();
}

export function getTtcErrorCode(error: unknown, statusCode?: number | null) {
  if (typeof statusCode === 'number') {
    return `HTTP_${statusCode}`;
  }

  if (error instanceof Error) {
    if (error.message.startsWith('HTTP ')) {
      return error.message.replace('HTTP ', 'HTTP_');
    }

    if (error.name) {
      return error.name.toUpperCase();
    }
  }

  return 'UNKNOWN_ERROR';
}
