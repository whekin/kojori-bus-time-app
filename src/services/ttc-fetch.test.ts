// @ts-expect-error Bun provides the test module at runtime.
import { afterEach, expect, it, jest } from "bun:test";

import { getTtcHealthSnapshot } from "@/hooks/use-ttc-health";
import { FetchTimeoutError } from "@/services/fetch-timeout";
import { fetchTtcJson } from "@/services/ttc";
import { getTtcQueryLogSnapshot } from "@/services/ttc-query-log";

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

it("does not count a request the app cancelled as a TTC failure", async () => {
  const controller = new AbortController();
  globalThis.fetch = ((_: unknown, init?: RequestInit) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () =>
        reject(Object.assign(new Error("Aborted"), { name: "AbortError" })),
      );
    })) as typeof fetch;
  const before = getTtcHealthSnapshot().lastFailureAt;
  const request = fetchTtcJson("https://example.test/x", "catalog", controller.signal);
  controller.abort();
  await expect(request).rejects.toThrow("Aborted");
  expect(getTtcHealthSnapshot().lastFailureAt).toBe(before);
});

it("still counts a network error as a TTC failure", async () => {
  globalThis.fetch = (() => Promise.reject(new TypeError("Network request failed"))) as typeof fetch;
  await expect(fetchTtcJson("https://example.test/x", "catalog")).rejects.toThrow();
  expect(getTtcHealthSnapshot().lastFailureAt).not.toBeNull();
});

it("gives up on a stalled TTC request after the default deadline and counts it as a failure", async () => {
  jest.useFakeTimers();
  try {
    let signal: AbortSignal | undefined;
    globalThis.fetch = ((_: unknown, init?: RequestInit) => {
      signal = init?.signal ?? undefined;
      return new Promise(() => {});
    }) as typeof fetch;
    const request = fetchTtcJson("https://example.test/stalled", "catalog");
    jest.advanceTimersByTime(20_001);
    await expect(request).rejects.toBeInstanceOf(FetchTimeoutError);
    expect(signal?.aborted).toBe(true);
    expect(getTtcQueryLogSnapshot().entries[0]?.errorCode).toBe("TIMEOUTERROR");
  } finally {
    jest.useRealTimers();
  }
});
