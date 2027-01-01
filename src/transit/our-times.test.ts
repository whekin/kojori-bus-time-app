// @ts-expect-error Bun provides the test module at runtime.
import { describe, expect, it } from "bun:test";
import type { EtaPreviewPrediction } from "./eta-preview";
import { boardingKey, type Boarding, type TransitDeparture } from "./model";
import { riderCountdown, riderPhase, withOurTimes, withRecentSlots } from "./our-times";
import { decodeTypical, typicalSlotFor, type TypicalModel } from "./typical";

const b: Boarding = {
  route: { id: "1:R97505", shortName: "380", longName: "", mode: "BUS" },
  pattern: { patternSuffix: "0:01", headsign: "Kojori" },
  stop: { id: "1:3932", label: "Baratashvili" },
};
const at = (iso: string) => Date.parse(iso);
const MIN = 60_000;

function row(iso: string, live?: string): TransitDeparture {
  const scheduled = at(iso);
  return {
    key: `${boardingKey(b)}/${scheduled}`,
    boarding: b,
    epochMs: live ? at(live) : scheduled,
    scheduledEpochMs: scheduled,
    live: Boolean(live),
    confirmed: true,
  };
}

function wire(slots: unknown[], state = "ready") {
  return {
    version: 1,
    source: "gzaap_typical",
    boarding: { routeId: b.route.id, pattern: b.pattern.patternSuffix, stopId: b.stop.id },
    state,
    reason: state === "ready" ? null : "model_unavailable",
    serverTime: 1000,
    validUntil: 1000 + 3_600_000,
    modelKey: state === "ready" ? "typical-1" : null,
    catalogKey: null,
    trainedFrom: null,
    trainedTo: null,
    slots,
  };
}

const slot = (scheduled: string, offsetMin: number, dayType = "weekday") => ({
  dayType,
  scheduled,
  offsetMs: offsetMin * MIN,
  offsetFromMs: (offsetMin - 1) * MIN,
  offsetToMs: (offsetMin + 2) * MIN,
  samples: 9,
  basis: "slot",
});

function model(slots: unknown[]): TypicalModel {
  return decodeTypical(wire(slots), b, 1000)!;
}

function prediction(id: string, fromIso: string, toIso: string): EtaPreviewPrediction {
  return {
    id,
    routeId: b.route.id,
    pattern: b.pattern.patternSuffix,
    stopId: b.stop.id,
    vehicleId: id,
    source: "gzaap_shadow",
    arrivalFrom: at(fromIso),
    arrivalTo: at(toIso),
    sourceFreshAt: at(fromIso) - 5 * MIN,
    generatedAt: at(fromIso) - 5 * MIN,
    modelKey: "m",
    catalogKey: "c",
    modelCutoff: at(fromIso) - 60 * MIN,
    sampleJourneys: 10,
    stratum: "route",
    validUntil: at(fromIso),
    boarding: b,
    fromLocal: at(fromIso),
    toLocal: at(toIso),
    receivedPositionLocal: at(fromIso) - 5 * MIN,
    hideAt: at(fromIso),
  };
}

describe("decodeTypical", () => {
  it("keys slots by day type and minutes after service midnight", () => {
    // TTC writes "7:10" as often as "07:10".
    const m = model([slot("07:00", 4), slot("7:10", 3), slot("24:40", 1, "sunday")]);
    expect(m.slots.get("weekday/420")?.offsetMs).toBe(4 * MIN);
    expect(m.slots.get("weekday/430")?.offsetMs).toBe(3 * MIN);
    expect(m.slots.get("sunday/1480")?.offsetMs).toBe(MIN);
    expect(m.validUntil).toBe(1000 + 3_600_000);
  });

  it("treats a model that is not ready as no model", () => {
    expect(decodeTypical(wire([], "unavailable"), b, 1000)).toBeNull();
  });

  it("rejects malformed answers", () => {
    const bad: unknown[] = [
      wire([]),
      wire([slot("07:00", 4)], "unavailable"),
      wire([{ ...slot("07:00", 4), offsetFromMs: 10 * MIN }]),
      wire([{ ...slot("07:00", 4), dayType: "holiday" }]),
      wire([{ ...slot("7am", 4) }]),
      wire([{ ...slot("07:00", 200) }]),
      { ...wire([slot("07:00", 4)]), boarding: { routeId: "x", pattern: "0:01", stopId: "1:3932" } },
    ];
    for (const value of bad) expect(() => decodeTypical(value, b, 1000)).toThrow();
  });
});

describe("typicalSlotFor", () => {
  it("finds a late-night trip listed as 24:xx of the previous service day", () => {
    // Monday 2026-11-23 00:40 Tbilisi belongs to Sunday's service as 24:40.
    const m = model([slot("24:40", 2, "sunday")]);
    expect(typicalSlotFor(m, at("2026-11-23T00:40:00+04:00"))?.offsetMs).toBe(2 * MIN);
  });

  it("uses the day type of the service date", () => {
    const m = model([slot("07:00", 4, "saturday")]);
    expect(typicalSlotFor(m, at("2026-11-28T07:00:00+04:00"))?.offsetMs).toBe(4 * MIN);
    expect(typicalSlotFor(m, at("2026-11-26T07:00:00+04:00"))).toBeNull();
  });
});

describe("withOurTimes", () => {
  const typical = new Map([[boardingKey(b), model([slot("07:00", 4), slot("07:44", -2)])]]);

  it("moves timetable rows to the usual time and keeps the official one", () => {
    const [first, second] = withOurTimes(
      [row("2026-11-26T07:00:00+04:00"), row("2026-11-26T07:44:00+04:00")],
      typical,
      [],
    );
    expect(first!.basis).toBe("typical");
    expect(first!.epochMs).toBe(at("2026-11-26T07:04:00+04:00"));
    expect(first!.scheduledEpochMs).toBe(at("2026-11-26T07:00:00+04:00"));
    expect(first!.typical).toEqual({
      at: at("2026-11-26T07:04:00+04:00"),
      from: at("2026-11-26T07:03:00+04:00"),
      to: at("2026-11-26T07:06:00+04:00"),
      samples: 9,
      measured: { on: "server" },
    });
    expect(second!.epochMs).toBe(at("2026-11-26T07:42:00+04:00"));
  });

  it("leaves rows without a learned slot on the timetable", () => {
    const [only] = withOurTimes([row("2026-11-26T08:21:00+04:00")], typical, []);
    expect(only!.basis).toBe("timetable");
    expect(only!.epochMs).toBe(at("2026-11-26T08:21:00+04:00"));
  });

  it("prefers TTC's sighting over the usual time", () => {
    const [only] = withOurTimes(
      [row("2026-11-26T07:00:00+04:00", "2026-11-26T07:06:00+04:00")],
      typical,
      [],
    );
    expect(only!.basis).toBe("ttc_live");
    expect(only!.epochMs).toBe(at("2026-11-26T07:06:00+04:00"));
    expect(only!.ttcLiveMs).toBe(at("2026-11-26T07:06:00+04:00"));
    expect(only!.typical?.samples).toBe(9);
  });

  it("puts our live window on the slot each bus belongs to, in order", () => {
    const rows = withOurTimes(
      [row("2026-11-26T07:00:00+04:00"), row("2026-11-26T07:44:00+04:00")],
      typical,
      [
        prediction("bus2", "2026-11-26T07:46:00+04:00", "2026-11-26T07:50:00+04:00"),
        prediction("bus1", "2026-11-26T07:05:00+04:00", "2026-11-26T07:07:00+04:00"),
      ],
    );
    expect(rows.map((r) => [r.basis, r.epochMs, r.scheduledEpochMs])).toEqual([
      ["ours_live", at("2026-11-26T07:06:00+04:00"), at("2026-11-26T07:00:00+04:00")],
      ["ours_live", at("2026-11-26T07:48:00+04:00"), at("2026-11-26T07:44:00+04:00")],
    ]);
    expect(rows[0]!.live).toBe(true);
    expect(rows[0]!.ourLive?.freshAt).toBe(at("2026-11-26T07:00:00+04:00"));
  });

  it("shows a bus that fits no slot as its own unscheduled row", () => {
    const rows = withOurTimes(
      [row("2026-11-26T07:00:00+04:00")],
      typical,
      [prediction("ghost", "2026-11-26T08:00:00+04:00", "2026-11-26T08:02:00+04:00")],
    );
    expect(rows.map((r) => [r.basis, r.unscheduled])).toEqual([
      ["typical", false],
      ["ours_live", true],
    ]);
  });
});

describe("late-running slots", () => {
  // The 2026-12-08 incident: 380 due 18:22 usually comes at 18:28; the card
  // vanished at 18:22 while the bus was still on its way.
  const late = new Map([[boardingKey(b), model([slot("18:22", 6)])]]);

  it("keeps a usual-time slot after its timetable time until the usual range ends", () => {
    const now = at("2026-12-08T18:24:00+04:00");
    const merged: TransitDeparture[] = []; // the source merge already dropped 18:22
    const rows = withOurTimes(withRecentSlots(merged, [row("2026-12-08T18:22:00+04:00")], now), late, []);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.basis).toBe("typical");
    expect(rows[0]!.window).toEqual({
      from: at("2026-12-08T18:22:00+04:00"),
      to: at("2026-12-08T18:30:00+04:00"),
    });
    expect(rows[0]!.window.to > now).toBe(true);
  });

  it("opens the window at the timetable time when the bus usually runs late", () => {
    const [first] = withOurTimes([row("2026-12-08T18:22:00+04:00")], late, []);
    expect(first!.epochMs).toBe(at("2026-12-08T18:28:00+04:00"));
    expect(first!.window.from).toBe(at("2026-12-08T18:22:00+04:00"));
  });

  it("opens the window at the usual time when the bus usually runs early", () => {
    const early = new Map([[boardingKey(b), model([slot("18:22", -5)])]]);
    const [first] = withOurTimes([row("2026-12-08T18:22:00+04:00")], early, []);
    expect(first!.window).toEqual({
      from: at("2026-12-08T18:16:00+04:00"),
      to: at("2026-12-08T18:22:00+04:00"),
    });
  });

  it("drops a restored slot with only the timetable once its time has passed", () => {
    const now = at("2026-12-08T18:24:00+04:00");
    const rows = withOurTimes(withRecentSlots([], [row("2026-12-08T18:22:00+04:00")], now), new Map(), []);
    expect(rows.filter((r) => r.window.to > now)).toHaveLength(0);
  });

  it("does not restore a slot that a live bus already stands for", () => {
    const now = at("2026-12-08T18:24:00+04:00");
    const live = { ...row("2026-12-08T18:21:00+04:00", "2026-12-08T18:27:00+04:00"), key: "live" };
    const rows = withRecentSlots([live], [row("2026-12-08T18:22:00+04:00")], now);
    expect(rows.map((r) => r.key)).toEqual(["live"]);
  });

  it("restores a late slot even when the next slot's bus is live", () => {
    // Astra's replay: at 18:23 TTC tracks the 18:29 bus; 18:22 must stay.
    const now = at("2026-12-08T18:23:00+04:00");
    const next = row("2026-12-08T18:29:00+04:00", "2026-12-08T18:31:00+04:00");
    const rows = withOurTimes(withRecentSlots([next], [row("2026-12-08T18:22:00+04:00")], now), late, []);
    expect(rows.filter((r) => r.window.to > now).map((r) => r.scheduledEpochMs)).toEqual([
      at("2026-12-08T18:22:00+04:00"),
      at("2026-12-08T18:29:00+04:00"),
    ]);
  });

  it("does not restore a slot the merge kept", () => {
    const now = at("2026-12-08T18:21:30+04:00");
    const kept = row("2026-12-08T18:22:00+04:00");
    expect(withRecentSlots([kept], [row("2026-12-08T18:22:00+04:00")], now)).toHaveLength(1);
  });

  it("lets our live window close the row instead of the usual range", () => {
    const [first] = withOurTimes(
      [row("2026-12-08T18:22:00+04:00")],
      late,
      [prediction("v1", "2026-12-08T18:31:00+04:00", "2026-12-08T18:33:00+04:00")],
    );
    expect(first!.basis).toBe("ours_live");
    expect(first!.window).toEqual({
      from: at("2026-12-08T18:31:00+04:00"),
      to: at("2026-12-08T18:33:00+04:00"),
    });
  });
});

describe("rider window", () => {
  const late = new Map([[boardingKey(b), model([slot("18:22", 6)])]]);

  it("counts down to the window start and to its end, never further than the rider has", () => {
    const [first] = withOurTimes([row("2026-12-08T18:22:00+04:00")], late, []);
    // Window 18:22-18:30 seen at 18:19:30.
    expect(riderCountdown(first!, at("2026-12-08T18:19:30+04:00"))).toEqual({ from: 2, to: 11 });
    expect(riderPhase(first!, at("2026-12-08T18:19:30+04:00"))).toBe("upcoming");
    expect(riderPhase(first!, at("2026-12-08T18:24:00+04:00"))).toBe("due");
    expect(riderPhase(first!, at("2026-12-08T18:30:00+04:00"))).toBe("overdue");
  });

  it("orders buses by when the rider must be ready", () => {
    const other: Boarding = { ...b, route: { ...b.route, id: "1:R98445", shortName: "316" } };
    const timetable = { ...row("2026-12-08T18:25:00+04:00"), boarding: other, key: "316/1825" };
    const rows = withOurTimes([timetable, row("2026-12-08T18:22:00+04:00")], late, []);
    // 380 usually comes 18:28 but may come from 18:22, so it goes first.
    expect(rows.map((r) => r.boarding.route.shortName)).toEqual(["380", "316"]);
  });

  it("says a sighting could be either bus when the next slot fits it better", () => {
    const [first, second] = withOurTimes(
      [row("2026-12-08T18:22:00+04:00"), row("2026-12-08T18:29:00+04:00")],
      new Map(),
      [prediction("v1", "2026-12-08T18:28:00+04:00", "2026-12-08T18:30:00+04:00")],
    );
    expect(first!.basis).toBe("ours_live");
    expect(first!.ourLive?.vehicleId).toBe("v1");
    expect(first!.altScheduledEpochMs).toBe(at("2026-12-08T18:29:00+04:00"));
    expect(second!.basis).toBe("timetable");
  });

  it("is sure of the match when the sighting fits the bound slot best", () => {
    const [first] = withOurTimes(
      [row("2026-12-08T18:22:00+04:00"), row("2026-12-08T18:40:00+04:00")],
      new Map(),
      [prediction("v1", "2026-12-08T18:23:00+04:00", "2026-12-08T18:25:00+04:00")],
    );
    expect(first!.altScheduledEpochMs).toBeNull();
  });
});

describe("sighting alternatives", () => {
  it("does not offer a following slot that another sighting took", () => {
    const [first, second] = withOurTimes(
      [row("2026-12-08T18:22:00+04:00"), row("2026-12-08T18:29:00+04:00")],
      new Map(),
      [
        prediction("v1", "2026-12-08T18:27:00+04:00", "2026-12-08T18:29:00+04:00"),
        prediction("v2", "2026-12-08T18:35:00+04:00", "2026-12-08T18:37:00+04:00"),
      ],
    );
    expect(first!.ourLive?.vehicleId).toBe("v1");
    expect(second!.ourLive?.vehicleId).toBe("v2");
    expect(first!.altScheduledEpochMs).toBeNull();
  });
});

describe("sightings and TTC", () => {
  it("binds a sighting to the bus TTC already tracks instead of an earlier slot", () => {
    // The late 18:22 bus is tracked by TTC on the 18:40 slot, due 18:37.
    const tracked = row("2026-12-08T18:40:00+04:00", "2026-12-08T18:37:00+04:00");
    const rows = withOurTimes(
      [row("2026-12-08T18:22:00+04:00"), tracked],
      new Map(),
      [prediction("v1", "2026-12-08T18:36:00+04:00", "2026-12-08T18:38:00+04:00")],
    );
    expect(rows.filter((r) => r.live)).toHaveLength(1);
    expect(rows.find((r) => r.ourLive)?.scheduledEpochMs).toBe(at("2026-12-08T18:40:00+04:00"));
  });
});

describe("joined sources", () => {
  it("keeps TTC's earlier estimate inside the window when our model sees the same bus", () => {
    const tracked = row("2026-12-08T18:22:00+04:00", "2026-12-08T18:25:00+04:00");
    const [first] = withOurTimes(
      [tracked],
      new Map(),
      [prediction("v1", "2026-12-08T18:28:00+04:00", "2026-12-08T18:32:00+04:00")],
    );
    expect(first!.window).toEqual({
      from: at("2026-12-08T18:25:00+04:00"),
      to: at("2026-12-08T18:32:00+04:00"),
    });
  });
});
