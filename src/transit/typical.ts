import { GZAAP_CONTRACT_VERSION, type TypicalDayType, type TypicalWireSlot } from "./gzaap-contract";
import { usualSince } from "./detours";
import { lookupStopId, patternKey, serviceMidnight, transitDate, type Boarding } from "./model";
import { withTimeout } from "@/services/fetch-timeout";
import { TYPICAL_BAKED } from "@/assets/typical-baked";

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
/** No bus usually runs further off the timetable than this. */
export const MAX_OFFSET_MS = 90 * 60_000;
const MAX_SLOTS = 2000;

export function typicalBoardingEnabled(boarding: Boarding) {
  return (typicalEnabled || typicalDemo) && supported.has(`${boarding.route.id}/${boarding.pattern.patternSuffix}`);
}

/** What a usual time was measured on, as that decides what may be said of it. */
export type Measured =
  /** This departure over a month: eight buses in ten came inside the window. */
  | { on: "month" }
  /** By the server, whose window holds fewer of them and may lean on the departures around. */
  | { on: "server" }
  /** All departures of a line that has changed, since then: they share one window. See usualSince. */
  | { on: "line"; since: number }
  /** This departure before its line has changed, moved by how much sooner or later buses come since then. */
  | { on: "moved"; since: number };
export type TypicalSlot = Omit<TypicalWireSlot, "dayType" | "scheduled"> & { measured: Measured };
/** Slots keyed by `${dayType}/${minutes after service midnight}`. */
export type TypicalModel = {
  modelKey: string;
  slots: Map<string, TypicalSlot>;
  validUntil: number;
  /** Where it was learned, for a line that has changed since; see detours.ts. */
  place?: { line: string; stopId: string };
};

const placeOf = (boarding: Boarding) => ({ line: patternKey(boarding), stopId: lookupStopId(boarding) });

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
      samples: s.samples, basis: s.basis as TypicalSlot["basis"], measured: { on: "server" },
    });
  }
  // Never trust a server deadline beyond an hour of the phone's own clock.
  const lifetime = Math.min(v.validUntil - v.serverTime, 3_600_000);
  return { modelKey: v.modelKey, slots, validUntil: receivedAt + lifetime, place: placeOf(boarding) };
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
      slots.set(`${dayType}/${minutes}`, { offsetMs: 180_000, offsetFromMs: 60_000, offsetToMs: 300_000, samples: 12, basis: "slot", measured: { on: "server" } });
  return { modelKey: "demo", slots, validUntil: Date.now() + 3_600_000 };
}

/** How much sooner than the timetable to be at the stop: the usual window's start, never later than the timetable. */
export function usualLead(slot: TypicalSlot | null | undefined) {
  return slot ? Math.min(0, slot.offsetFromMs) : 0;
}

/** When the bus of a departure usually comes and how much sooner than the timetable to be there, both from the timetable. */
export type UsualAt = (scheduledEpochMs: number) => { offsetMs: number; leadMs: number } | null;

export function usualAt(model: TypicalModel | null | undefined): UsualAt {
  return (scheduledEpochMs) => {
    const slot = model && typicalSlotFor(model, scheduledEpochMs);
    return slot ? { offsetMs: slot.offsetMs, leadMs: usualLead(slot) } : null;
  };
}

/** How long after the timetable the bus is still worth waiting for: the usual window's end, never before the timetable. */
export function usualEnd(slot: TypicalSlot | null | undefined) {
  return slot ? Math.max(0, slot.offsetToMs) : 0;
}

export function dayType(date: string): TypicalDayType {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  return day === 6 ? "saturday" : day === 0 ? "sunday" : "weekday";
}

const HALF_MINUTE_MS = 30_000;
const baked = new Map<string, TypicalModel | null>();

/**
 * The usual times the app carries with it, learned once from a month of
 * passages (assets/typical-baked.ts). They need no network and do not expire:
 * a departure TTC moves no longer finds its slot and keeps the official time.
 * Where a line starts buses leave by the timetable, so nothing is kept there.
 */
export function bakedTypical(boarding: Boarding): TypicalModel | null {
  const key = `${boarding.route.id}/${boarding.pattern.patternSuffix}/${lookupStopId(boarding)}`;
  const known = baked.get(key);
  if (known !== undefined) return known;
  const days = TYPICAL_BAKED[key];
  const slots = new Map<string, TypicalSlot>();
  days?.forEach((day, i) => {
    for (const row of day ? day.split(";") : []) {
      const [minutes, from, middle, to, samples] = row.split(",").map(Number) as [number, number, number, number, number];
      slots.set(`${DAY_TYPES[i]}/${minutes}`, {
        offsetFromMs: from * HALF_MINUTE_MS, offsetMs: middle * HALF_MINUTE_MS, offsetToMs: to * HALF_MINUTE_MS,
        samples, basis: "slot", measured: { on: "month" },
      });
    }
  });
  const model = slots.size ? { modelKey: "baked", slots, validUntil: Infinity, place: placeOf(boarding) } : null;
  baked.set(key, model);
  return model;
}

/** What was learned for a minute of the timetable, and since then where the line has changed. */
export function typicalSlotAt(model: TypicalModel, day: TypicalDayType, minutes: number, at: number) {
  const slot = model.slots.get(`${day}/${minutes}`);
  if (!slot) return null;
  return (model.place && usualSince(slot, model.place.line, model.place.stopId, at)) ?? slot;
}

/**
 * The learned slot for a timetable departure. A 00:40 trip may be listed as
 * the next day's "00:40" or the previous day's "24:40", so both are tried.
 */
export function typicalSlotFor(model: TypicalModel, scheduledEpochMs: number) {
  return slotFor(scheduledEpochMs, (day, minutes) => typicalSlotAt(model, day, minutes, scheduledEpochMs));
}

/**
 * The same as it was learned, though the line has changed since: how long buses
 * take from stop to stop is known better from a month than from a few days.
 */
export function learnedSlotFor(model: TypicalModel, scheduledEpochMs: number) {
  return slotFor(scheduledEpochMs, (day, minutes) => model.slots.get(`${day}/${minutes}`) ?? null);
}

function slotFor(scheduledEpochMs: number, slotAt: (day: TypicalDayType, minutes: number) => TypicalSlot | null) {
  const date = transitDate(scheduledEpochMs);
  const previous = transitDate(scheduledEpochMs - 86_400_000);
  for (const serviceDate of [date, previous]) {
    const minutes = Math.round((scheduledEpochMs - serviceMidnight(serviceDate)) / 60_000);
    const slot = slotAt(dayType(serviceDate), minutes);
    if (slot) return slot;
  }
  return null;
}

