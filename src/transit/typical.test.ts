// @ts-expect-error Bun provides the test module at runtime.
import { describe, expect, it } from "bun:test";
import { TYPICAL_BAKED } from "@/assets/typical-baked";

import { withOurTimes } from "./our-times";
import { boardingKey, type Boarding, type TransitDeparture } from "./model";
import { bakedTypical, typicalSlotFor } from "./typical";

const boarding = (routeId: string, patternSuffix: string, id: string) => ({
  route: { id: routeId, shortName: "316", color: "000000", mode: "BUS", longName: "" },
  pattern: { patternSuffix, headsign: "" },
  stop: { id, label: id },
} as unknown as Boarding);
const kojoriCenter = boarding("1:R98445", "0:01", "1:3078");
const at = (time: string) => Date.parse(`2026-12-23T${time}:00+04:00`);

describe("bakedTypical", () => {
  it("knows that the 316 leaves Kojori Center before its time", () => {
    const slot = typicalSlotFor(bakedTypical(kojoriCenter)!, at("16:48"))!;
    // It was seen there at 16:41 on 23 December.
    expect(at("16:48") + slot.offsetFromMs).toBeLessThanOrEqual(at("16:41"));
    expect(slot.offsetToMs).toBeLessThan(0);
  });
  it("opens the rider's window at the usual time and keeps the timetable's until it has passed", () => {
    const row = {
      key: `${boardingKey(kojoriCenter)}/${at("16:48")}`, boarding: kojoriCenter,
      epochMs: at("16:48"), scheduledEpochMs: at("16:48"), live: false,
    } as TransitDeparture;
    const [usual] = withOurTimes([row], new Map([[boardingKey(kojoriCenter), bakedTypical(kojoriCenter)]]), []);
    expect(usual!.basis).toBe("typical");
    expect(usual!.window.from).toBeLessThanOrEqual(at("16:41"));
    expect(usual!.window.to).toBe(at("16:48"));
    const live = withOurTimes([{ ...row, live: true, epochMs: at("16:50") }], new Map([[boardingKey(kojoriCenter), bakedTypical(kojoriCenter)]]), []);
    expect(live[0]!.basis).toBe("ttc_live");
    expect(live[0]!.epochMs).toBe(at("16:50"));
  });
  it("says nothing of other routes, first stops and departures that moved", () => {
    expect(bakedTypical(boarding("1:R1", "0:01", "1:3078"))).toBeNull();
    expect(bakedTypical(boarding("1:R97505", "0:01", "1:3932"))).toBeNull();
    // The bridge stop TTC does not list stands in for that first stop.
    expect(bakedTypical(boarding("1:R97505", "0:01", "1:2994"))).toBeNull();
    expect(typicalSlotFor(bakedTypical(kojoriCenter)!, at("16:50"))).toBeNull();
  });
  it("keeps every window in order and within reason", () => {
    for (const days of Object.values(TYPICAL_BAKED)) for (const day of days) for (const row of day ? day.split(";") : []) {
      const [minutes, from, middle, to, samples] = row.split(",").map(Number);
      expect(minutes! >= 0 && minutes! < 48 * 60 && from! <= middle! && middle! <= to! && samples! >= 5 && Math.abs(from!) <= 90 && Math.abs(to!) <= 90).toBe(true);
    }
  });
});
