import { GZAAP_CONTRACT_VERSION, type TypicalDayType, type TypicalWireSlot } from "./gzaap-contract";
import { serviceMidnight, transitDate, type Boarding } from "./model";
import { withTimeout } from "@/services/fetch-timeout";

/**
 * Learned timetable: how far buses usually run from TTC's timetable at a stop,
 * per timetable slot and day type, learned by the Gzaap server from observed
 * passages. Absent or unready data leaves the official timetable untouched.
 */
export const typicalEnabled = process.env.EXPO_PUBLIC_GZAAP_TYPICAL === "true";
/** Debug builds only: a fixed +3 min model so the UI can be checked offline. */
const typicalDemo = typeof __DEV__ !== "undefined" && __DEV__ && process.env.EXPO_PUBLIC_GZAAP_TYPICAL_DEMO === "true";
const base = process.env.EXPO_PUBLIC_GZAAP_API_URL ?? "https://gzaap-api.whekin.dev";
const supported = new Set(["1:R97505/0:01", "1:R97505/1:01", "1:R98445/0:01", "1:R98445/1:01"]);
const DAY_TYPES: TypicalDayType[] = ["weekday", "saturday", "sunday"];
const MAX_OFFSET_MS = 90 * 60_000;
const MAX_SLOTS = 2000;

export function typicalBoardingEnabled(boarding: Boarding) {
  return (typicalEnabled || typicalDemo) && supported.has(`${boarding.route.id}/${boarding.pattern.patternSuffix}`);
}

export type TypicalSlot = Omit<TypicalWireSlot, "dayType" | "scheduled">;
/** Slots keyed by `${dayType}/${minutes after service midnight}`. */
export type TypicalModel = { modelKey: string; slots: Map<string, TypicalSlot>; validUntil: number };

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function slotMinutes(scheduled: string) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(scheduled);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours < 48 && minutes < 60 ? hours * 60 + minutes : null;
}

/** Validates a server answer; anything but a well-formed ready model is null. */
export function decodeTypical(value: unknown, boarding: Boarding, receivedAt: number): TypicalModel | null {
  if (!value || typeof value !== "object") throw new Error("Invalid typical response");
  const v = value as Record<string, unknown>;
  const b = v.boarding as Record<string, unknown> | undefined;
  if (
    v.version !== GZAAP_CONTRACT_VERSION || v.source !== "gzaap_typical" || !b ||
    b.routeId !== boarding.route.id || b.pattern !== boarding.pattern.patternSuffix || b.stopId !== boarding.stop.id ||
    !finite(v.serverTime) || !finite(v.validUntil) || v.validUntil <= v.serverTime || !Array.isArray(v.slots)
  ) throw new Error("Invalid typical response");
  if (v.state !== "ready") {
    if (v.slots.length) throw new Error("Invalid typical response state");
    return null;
  }
  if (!v.slots.length || v.slots.length > MAX_SLOTS || typeof v.modelKey !== "string") throw new Error("Invalid typical response state");
  const slots = new Map<string, TypicalSlot>();
  for (const raw of v.slots as unknown[]) {
    const s = raw as Record<string, unknown>;
    const minutes = typeof s?.scheduled === "string" ? slotMinutes(s.scheduled) : null;
    if (
      minutes == null || !DAY_TYPES.includes(s.dayType as TypicalDayType) ||
      !finite(s.offsetMs) || !finite(s.offsetFromMs) || !finite(s.offsetToMs) ||
      s.offsetFromMs > s.offsetMs || s.offsetMs > s.offsetToMs ||
      Math.abs(s.offsetFromMs) > MAX_OFFSET_MS || Math.abs(s.offsetToMs) > MAX_OFFSET_MS ||
      !finite(s.samples) || !Number.isInteger(s.samples) || s.samples < 1 ||
      !["slot", "hour", "all_days"].includes(String(s.basis))
    ) throw new Error("Invalid typical slot");
    slots.set(`${s.dayType}/${minutes}`, {
      offsetMs: s.offsetMs, offsetFromMs: s.offsetFromMs, offsetToMs: s.offsetToMs,
      samples: s.samples, basis: s.basis as TypicalSlot["basis"],
    });
  }
  // Never trust a server deadline beyond an hour of the phone's own clock.
  const lifetime = Math.min(v.validUntil - v.serverTime, 3_600_000);
  return { modelKey: v.modelKey, slots, validUntil: receivedAt + lifetime };
}

export async function fetchTypical(boarding: Boarding, signal?: AbortSignal): Promise<TypicalModel | null> {
  if (typicalDemo) return demoModel();
  if (!typicalBoardingEnabled(boarding)) return null;
  const query = `routeId=${encodeURIComponent(boarding.route.id)}&pattern=${encodeURIComponent(boarding.pattern.patternSuffix)}&stopId=${encodeURIComponent(boarding.stop.id)}`;
  const body = await withTimeout(async (timed) => {
    const response = await fetch(`${base.replace(/\/$/, "")}/v1/typical?${query}`, { signal: timed });
    if (!response.ok) throw new Error(`Gzaap typical HTTP ${response.status}`);
    return response.json();
  }, signal);
  return decodeTypical(body, boarding, Date.now());
}

function demoModel(): TypicalModel {
  const slots = new Map<string, TypicalSlot>();
  for (const dayType of DAY_TYPES)
    for (let minutes = 0; minutes < 26 * 60; minutes += 1)
      slots.set(`${dayType}/${minutes}`, { offsetMs: 180_000, offsetFromMs: 60_000, offsetToMs: 300_000, samples: 12, basis: "slot" });
  return { modelKey: "demo", slots, validUntil: Date.now() + 3_600_000 };
}

function dayType(date: string): TypicalDayType {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  return day === 6 ? "saturday" : day === 0 ? "sunday" : "weekday";
}

/**
 * The learned slot for a timetable departure. A 00:40 trip may be listed as
 * the next day's "00:40" or the previous day's "24:40", so both are tried.
 */
export function typicalSlotFor(model: TypicalModel, scheduledEpochMs: number) {
  const date = transitDate(scheduledEpochMs);
  const previous = transitDate(scheduledEpochMs - 86_400_000);
  for (const serviceDate of [date, previous]) {
    const minutes = Math.round((scheduledEpochMs - serviceMidnight(serviceDate)) / 60_000);
    const slot = model.slots.get(`${dayType(serviceDate)}/${minutes}`);
    if (slot) return slot;
  }
  return null;
}

