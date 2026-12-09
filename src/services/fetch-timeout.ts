/**
 * React Native's fetch (OkHttp on Android) never gives up on a stalled
 * connection, so every network call goes through a deadline.
 */
export const DEFAULT_FETCH_TIMEOUT_MS = 20_000;

export class FetchTimeoutError extends Error {
  constructor(ms: number) {
    super(`Request timed out after ${ms} ms`);
    this.name = 'TimeoutError';
  }
}

/**
 * Runs `task` with a signal that aborts when `signal` aborts or after `ms`.
 * The deadline also covers reading the body inside `task`, and the result
 * settles on time even if the transport ignores the abort.
 * (AbortSignal.any is not available in Hermes.)
 */
export function withTimeout<T>(
  task: (signal: AbortSignal) => Promise<T>,
  signal?: AbortSignal | null,
  ms = DEFAULT_FETCH_TIMEOUT_MS,
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const forward = () => controller.abort();
  // A caller abort reaches the task through the signal (fetch rejects on it).
  if (signal?.aborted) controller.abort();
  else signal?.addEventListener('abort', forward);

  // The deadline settles the result even if the transport ignores the abort.
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new FetchTimeoutError(ms));
      controller.abort();
    }, ms);
  });

  let run: Promise<T>;
  try {
    run = task(controller.signal);
  } catch (error) {
    run = Promise.reject(error);
  }
  return Promise.race([run, deadline]).finally(() => {
    clearTimeout(timer);
    signal?.removeEventListener('abort', forward);
  });
}

/** `fetch` with the default deadline, combined with any caller signal. */
export function fetchWithTimeout(
  input: string,
  init: RequestInit = {},
  ms = DEFAULT_FETCH_TIMEOUT_MS,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  return withTimeout(signal => fetcher(input, { ...init, signal }), init.signal, ms);
}
