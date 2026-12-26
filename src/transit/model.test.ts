// @ts-expect-error Bun provides the test module at runtime.
import { describe, expect, it } from "bun:test";
import type { SchedulePeriod } from "@/services/ttc";
import {
  approachingVehicle,
  startsAtBoarding,
  departedFromStart,
  tripStartEpochMs,
  vehicleWaitingAtStart,
  boardingKey,
  departureWindow,
  nearbyFavorite,
  upstreamVehicleCount,
  mergeTransitArrivals,
  patternKey,
  readFavoritesState,
  reverseTrip,
  serviceDayBounds,
  isMinibus,
  tripRouteAccentIndex,
  activeBoardings,
  tripStopId,
  tripStops,
  twinTrip,
  scheduledDepartures,
  transitDate,
  transitTime,
  type Boarding,
} from "./model";
import { migrateLegacyFavorites } from "./legacy";
import { buildFavoritesWidget } from "./widget";
import type { Settings } from "@/hooks/use-settings";

const boarding: Boarding = {
  route: {
    id: "1:R216088",
    shortName: "101",
    longName: "Krtsanisi – Varketili",
    mode: "BUS",
  },
  pattern: { patternSuffix: "1:01", headsign: "Varketili" },
  stop: { id: "1:2949", label: "Krtsanisi Public School" },
};
const weekday: SchedulePeriod = {
  fromDay: "MONDAY",
  toDay: "FRIDAY",
  serviceDates: [],
  stops: [
    { id: "1:2949", name: "School", position: 1, arrivalTimes: "07:00,23:50" },
  ],
};
const weekend: SchedulePeriod = {
  ...weekday,
  fromDay: "SATURDAY",
  toDay: "SUNDAY",
  stops: [{ ...weekday.stops[0], arrivalTimes: "09:00,24:15" }],
};
const palette = {
  dark: {
    text: ["#AAAAAA", "#BBBBBB", "#CCCCCC", "#DDDDDD"],
    fills: ["#111111", "#222222", "#333333", "#444444"],
  },
  light: {
    text: ["#111111", "#222222", "#333333", "#444444"],
    fills: ["#111111", "#222222", "#333333", "#444444"],
  },
};

describe("arbitrary favorite routes", () => {
  it("suggests only an unambiguous nearby favorite and never guesses a destination at shared stops", () => {
    const stop = { id: "near", label: "Near", lat: 41.7, lon: 44.8 };
    const first = { id: "one", title: "", boardings: [{ ...boarding, stop }] };
    const second = {
      id: "two",
      title: "",
      boardings: [{ ...boarding, stop: { ...stop, lon: 44.8001 } }],
    };
    expect(nearbyFavorite([first], 41.7, 44.8).status).toBe("available");
    expect(nearbyFavorite([first, second], 41.7, 44.8).status).toBe(
      "ambiguous",
    );
    expect(nearbyFavorite([first], 42.7, 45.8).status).toBe("far");
  });
  it("knows a trip with the same buses from the same stops, in any order and under any name", () => {
    const other = { ...boarding, stop: { id: "1:9", label: "Other" } };
    const saved = { id: "saved", title: "Work", stopId: "1:9", boardings: [boarding, other] };
    const draft = { id: "draft", title: "", boardings: [other, boarding] };
    expect(twinTrip(draft, [saved])).toBe(saved);
    expect(twinTrip({ ...draft, boardings: [other] }, [saved])).toBeUndefined();
    expect(twinTrip(draft, [{ ...saved, boardings: [boarding] }])).toBeUndefined();
    expect(twinTrip(saved, [saved])).toBeUndefined();
  });
  for (const count of [0, 1, 2, 12])
    it(`round-trips ${count} favorites without a route-count limit`, () => {
      const favorites = Array.from({ length: count }, (_, i) => ({
        id: `favorite-${i}`,
        title: "",
        boardings: [
          {
            ...boarding,
            route: {
              ...boarding.route,
              id: `route-${i}`,
              shortName: String(100 + i),
            },
          },
        ],
      }));
      const state = {
        version: 2 as const,
        favorites,
        selectedId: favorites.at(-1)?.id ?? null,
      };
      expect(readFavoritesState(JSON.parse(JSON.stringify(state)))).toEqual(
        state,
      );
    });
  it("keeps patterns scoped to routes and validates persisted entries", () => {
    expect(patternKey(boarding)).not.toBe(
      patternKey({ ...boarding, route: { ...boarding.route, id: "another" } }),
    );
    expect(
      readFavoritesState({
        version: 1,
        favorites: [{ id: "bad", title: "", boardings: [{}] }],
        selectedId: "bad",
      })?.favorites,
    ).toEqual([]);
  });
  it("migrates saved stops of each direction into one trip with the active stop selected", () => {
    const state = migrateLegacyFavorites({
      tbilisiFavorites: ["1:2994", "1:3932"],
      kojoriFavorites: ["1:3078"],
      activeTbilisiStopId: "1:3932",
      activeKojoriStopId: "1:3078",
      widgetTbilisiStopId: "1:853",
      widgetKojoriStopId: "1:3078",
      sharedDirection: "toKojori",
    } as Settings);
    expect(state.favorites.map((f) => f.id)).toEqual([
      "legacy:toKojori",
      "legacy:toTbilisi",
    ]);
    const trip = state.favorites[0];
    expect(state.selectedId).toBe("legacy:toKojori");
    expect(tripStops(trip).map((s) => s.id)).toEqual([
      "1:3932",
      "1:2994",
      "1:853",
    ]);
    expect(activeBoardings(trip).map((b) => b.route.shortName)).toEqual([
      "380",
      "316",
    ]);
    expect(readFavoritesState(state)).toEqual(state);
  });
  it("merges version-1 per-stop favorites into trips and keeps the selected stop", () => {
    const stop = (id: string) => ({ id, label: id });
    const at = (id: string, stopId: string) => ({
      id,
      title: "",
      boardings: [
        { ...boarding, stop: stop(stopId) },
        {
          ...boarding,
          route: { ...boarding.route, id: "other" },
          stop: stop(stopId),
        },
      ],
    });
    const state = readFavoritesState({
      version: 1,
      favorites: [
        at("legacy:toKojori:a", "a"),
        at("legacy:toKojori:b", "b"),
        { ...at("named", "c"), title: "Work" },
      ],
      selectedId: "legacy:toKojori:b",
    })!;
    expect(state.version).toBe(2);
    expect(state.favorites.map((f) => f.id)).toEqual([
      "legacy:toKojori",
      "named",
    ]);
    expect(state.selectedId).toBe("legacy:toKojori");
    expect(tripStopId(state.favorites[0])).toBe("b");
    expect(tripStops(state.favorites[0]).map((s) => s.id)).toEqual([
      "a",
      "b",
    ]);
  });
  it("finds the reverse trip on the same routes", () => {
    const forward = { id: "f", title: "", boardings: [boarding] };
    const back = {
      id: "b",
      title: "",
      boardings: [
        { ...boarding, pattern: { ...boarding.pattern, patternSuffix: "x" } },
      ],
    };
    expect(reverseTrip(forward, [forward, back])?.id).toBe("b");
    expect(reverseTrip(forward, [forward])).toBeUndefined();
  });
});

describe("TTC calendars and live data", () => {
  it("does not invent service on gaps inside the supplied calendar or before its start", () => {
    const period = { ...weekday, serviceDates: ["2026-11-02", "2026-11-04"] };
    for (const date of ["2026-11-01", "2026-11-03"]) {
      const from = Date.parse(`${date}T00:00:00+04:00`);
      expect(
        scheduledDepartures(boarding, [period], from, from + 86_400_000 - 1),
      ).toEqual([]);
    }
  });
  it("preserves Kojori live-vehicle safeguards and ignores vehicles past the boarding stop", () => {
    const legacy: Boarding = {
      ...boarding,
      route: { ...boarding.route, id: "1:R97505", shortName: "380" },
      stop: { id: "1:3932", label: "Baratashvili" },
    };
    const period = {
      ...weekday,
      stops: [
        { id: "1:3932", name: "First", position: 1, arrivalTimes: "10:10" },
        { id: "1:853", name: "Next", position: 2, arrivalTimes: "10:15" },
      ],
    };
    const now = Date.parse("2026-10-29T10:00:00+04:00");
    const scheduled = scheduledDepartures(
      legacy,
      [period],
      now,
      now + 3600_000,
    );
    const arrival = {
      shortName: "380",
      patternSuffix: "1:01",
      vehicleMode: "BUS",
      realtime: true,
      realtimeArrivalMinutes: 10,
      scheduledArrivalMinutes: 10,
      color: "",
      headsign: "",
    };
    expect(
      mergeTransitArrivals(legacy, scheduled, [arrival], now, now, 0).every(
        (dep) => !dep.live,
      ),
    ).toBe(true);
    expect(
      mergeTransitArrivals(legacy, scheduled, [arrival], now, now, 1)[0].live,
    ).toBe(true);
    // TTC's timetable time is over an hour off here, so nobody can call the bus on time.
    const [noisy] = mergeTransitArrivals(legacy, [], [{ ...arrival, scheduledArrivalMinutes: 80 }], now, now, 1);
    expect(noisy).toMatchObject({ live: true, unscheduled: true });
    expect(
      mergeTransitArrivals(legacy, scheduled, [arrival], now, now, 1)[0].unscheduled,
    ).toBeUndefined();
    expect(
      upstreamVehicleCount(
        legacy,
        [period],
        [
          { vehicleId: "before", nextStopId: "1:2994" },
          { vehicleId: "before", nextStopId: "1:3932" },
          { vehicleId: "passed", nextStopId: "1:853" },
        ],
        now,
      ),
    ).toBe(1);
  });
  it("reports the closest vehicle still heading to the boarding stop", () => {
    const period: SchedulePeriod = {
      ...weekday,
      stops: ["A", "B", "C", "D", "E"].map((name, i) => ({
        id: `1:${i}`,
        name,
        position: i + 1,
        arrivalTimes: ["10:00", "10:03", "10:05", "10:09", "10:10"][i]!,
      })),
    };
    const at = (id: string) => ({ ...boarding, stop: { id, label: id } });
    const now = Date.parse("2026-10-29T09:00:00+04:00");
    const positions = [
      { vehicleId: "far", nextStopId: "1:1" },
      { vehicleId: "near", nextStopId: "1:2" },
      { vehicleId: "passed", nextStopId: "1:4" },
    ];
    expect(approachingVehicle(at("1:3"), [period], positions, now)).toEqual({
      vehicleId: "near",
      stopsAway: 1,
      nextStop: { id: "1:2", name: "C" },
      drive: { from: 4, to: 6 },
    });
    expect(
      approachingVehicle(at("1:2"), [period], positions, now)?.stopsAway,
    ).toBe(0);
    // At the first stop a terminal wait and an approach look the same.
    expect(approachingVehicle(at("1:0"), [period], positions, now)).toBeNull();
    expect(approachingVehicle(at("1:3"), [period], [], now)).toBeNull();
  });
  it("spots a bus standing at the first stop, and only there", () => {
    const period: SchedulePeriod = {
      ...weekday,
      stops: ["A", "B", "C"].map((name, i) => ({
        id: `1:${i}`,
        name,
        position: i + 1,
        arrivalTimes: "10:00",
      })),
    };
    const now = Date.parse("2026-10-29T09:00:00+04:00");
    const start = { ...boarding, stop: { id: "1:0", label: "A", lat: 41.7, lon: 44.8 } };
    const middle = { ...boarding, stop: { id: "1:1", label: "B", lat: 41.71, lon: 44.81 } };
    const atStart = { vehicleId: "bus", nextStopId: "1:1", lat: 41.7005, lon: 44.8005 };
    expect(startsAtBoarding(start, [period], now)).toBe(true);
    expect(startsAtBoarding(middle, [period], now)).toBe(false);
    expect(vehicleWaitingAtStart(start, [period], [atStart], now)).toBe("bus");
    // TTC mostly names no next stop for a bus that stands.
    expect(vehicleWaitingAtStart(start, [period], [{ ...atStart, nextStopId: null as unknown as string }], now)).toBe("bus");
    // Far from the stop, or already past the second stop, it is on its way.
    expect(vehicleWaitingAtStart(start, [period], [{ ...atStart, lat: 41.71 }], now)).toBeNull();
    expect(vehicleWaitingAtStart(start, [period], [{ ...atStart, nextStopId: "1:2" }], now)).toBeNull();
    expect(vehicleWaitingAtStart(middle, [period], [atStart], now)).toBeNull();
    // Without the stop's coordinates there is no telling.
    expect(vehicleWaitingAtStart({ ...start, stop: { id: "1:0", label: "A" } }, [period], [atStart], now)).toBeNull();
  });
  it("sees the bus of a first-stop departure leave", () => {
    // Stops 0..4, five minutes apart by the timetable.
    const period: SchedulePeriod = {
      ...weekday,
      stops: [0, 1, 2, 3, 4].map((i) => ({
        id: `1:${i}`,
        name: `S${i}`,
        position: i + 1,
        arrivalTimes: `11:${String(i * 5).padStart(2, "0")}`,
      })),
    };
    const start = { ...boarding, stop: { id: "1:0", label: "S0" } };
    const middle = { ...boarding, stop: { id: "1:2", label: "S2" } };
    const ms = (hm: string) => Date.parse(`2026-10-29T${hm}:00+04:00`);
    const slot = ms("11:35");
    // At 11:52 the 11:35 bus, on time, has driven ~17 min: past S3, heading to S4.
    const left = [{ vehicleId: "bus", nextStopId: "1:4" }];
    expect(departedFromStart(start, [period], left, slot, ms("11:52"))).toBe(true);
    // Running late, it is nearer the terminal and still counts.
    expect(departedFromStart(start, [period], [{ vehicleId: "bus", nextStopId: "1:2" }], slot, ms("11:52"))).toBe(true);
    // Too far on for this departure: that is an earlier bus.
    expect(departedFromStart(start, [period], left, slot, ms("11:40"))).toBe(false);
    // Still heading to the second stop: it may be standing at the terminal.
    expect(departedFromStart(start, [period], [{ vehicleId: "bus", nextStopId: "1:1" }], slot, ms("11:52"))).toBe(false);
    // Nothing seen, before the departure, or not at a first stop: no word.
    expect(departedFromStart(start, [period], [], slot, ms("11:52"))).toBe(false);
    expect(departedFromStart(start, [period], left, slot, ms("11:30"))).toBe(false);
    expect(departedFromStart(middle, [period], left, slot, ms("11:52"))).toBe(false);
  });
  it("finds when a departure's trip leaves the first stop", () => {
    const stops = (times: string[]) =>
      ["A", "B", "C"].map((name, i) => ({
        id: `1:${i}`,
        name,
        position: i + 1,
        arrivalTimes: times[i]!,
      }));
    const period: SchedulePeriod = {
      ...weekday,
      stops: stops(["10:00,10:30,23:50", "10:20,10:50,24:10", "10:40,11:10,24:30"]),
    };
    const at = (id: string) => ({ ...boarding, stop: { id, label: id } });
    const ms = (iso: string) => Date.parse(`${iso}+04:00`);
    expect(tripStartEpochMs(at("1:2"), [period], ms("2026-10-29T11:10:00"))).toBe(ms("2026-10-29T10:30:00"));
    expect(tripStartEpochMs(at("1:0"), [period], ms("2026-10-29T10:00:00"))).toBe(ms("2026-10-29T10:00:00"));
    // A 24:xx time runs on the service day before its calendar date.
    expect(tripStartEpochMs(at("1:1"), [period], ms("2026-10-30T00:10:00"))).toBe(ms("2026-10-29T23:50:00"));
    // Not in the timetable, or lists that do not line up: no guess.
    expect(tripStartEpochMs(at("1:2"), [period], ms("2026-10-29T11:00:00"))).toBeNull();
    const ragged = { ...period, stops: stops(["10:00", "10:20,10:50", "10:40,11:10"]) };
    expect(tripStartEpochMs(at("1:2"), [ragged], ms("2026-10-29T11:10:00"))).toBeNull();
  });
  it("uses Tbilisi service dates even if the device runs in another timezone", () => {
    expect(transitDate(Date.parse("2026-10-30T21:00:00Z"))).toBe("2026-10-31");
    expect(transitTime(Date.parse("2026-10-30T21:00:00Z"))).toBe("01:00");
  });
  it("selects Saturday service after Friday and includes previous-day 24:xx trips", () => {
    const from = Date.parse("2026-10-30T23:40:00+04:00");
    expect(
      scheduledDepartures(
        boarding,
        [weekday, weekend],
        from,
        from + 12 * 3600_000,
      ).map((d) => transitTime(d.epochMs)),
    ).toEqual(["23:50", "09:00"]);
    const monday = Date.parse("2026-11-02T00:05:00+04:00");
    expect(
      scheduledDepartures(
        boarding,
        [weekday, weekend],
        monday,
        monday + 20 * 60_000,
      ).map((d) => transitTime(d.epochMs)),
    ).toEqual(["00:15"]);
  });
  it("prefers explicit service dates and rejects invalid timetable times", () => {
    const date = Date.parse("2026-10-31T08:00:00+04:00");
    const exact = {
      ...weekday,
      serviceDates: ["2026-10-31"],
      stops: [
        { ...weekday.stops[0], arrivalTimes: "10:00,not-a-time,25:99,49:00" },
      ],
    };
    const result = scheduledDepartures(
      boarding,
      [exact, weekend],
      date,
      date + 12 * 3600_000,
    );
    expect(result.map((d) => transitTime(d.epochMs))).toEqual(["10:00"]);
    expect(result[0].confirmed).toBe(true);
  });
  it("matches live predictions only to the chosen route mode and pattern and expires stale predictions", () => {
    const now = Date.parse("2026-10-30T06:50:00+04:00");
    const schedule = scheduledDepartures(
      boarding,
      [weekday],
      now,
      now + 3600_000,
    );
    const arrival = {
      shortName: "101",
      patternSuffix: "1:01",
      vehicleMode: "BUS",
      realtime: true,
      realtimeArrivalMinutes: 12,
      scheduledArrivalMinutes: 10,
      color: "",
      headsign: "",
    };
    expect(
      mergeTransitArrivals(boarding, schedule, [arrival], now, now)[0].live,
    ).toBe(true);
    expect(
      mergeTransitArrivals(
        boarding,
        schedule,
        [{ ...arrival, vehicleMode: "SUBWAY" }],
        now,
        now,
      )[0].live,
    ).toBe(false);
    expect(
      mergeTransitArrivals(
        boarding,
        schedule,
        [{ ...arrival, patternSuffix: "0:01" }],
        now,
        now,
      )[0].live,
    ).toBe(false);
    expect(
      mergeTransitArrivals(boarding, schedule, [arrival], now + 91_000, now)[0]
        .live,
    ).toBe(false);
    const noisy = mergeTransitArrivals(
      boarding,
      [],
      [{ ...arrival, scheduledArrivalMinutes: -60 }],
      now,
      now,
    )[0];
    expect(noisy.scheduledEpochMs).toBe(noisy.epochMs);
    // Repeating the live time is not a timetable: nobody may call this bus on time.
    expect(noisy.unscheduled).toBe(true);
    expect(mergeTransitArrivals(boarding, [], [arrival], now, now)[0].unscheduled).toBeUndefined();
    const withSchedule = mergeTransitArrivals(
      boarding,
      schedule,
      [{ ...arrival, scheduledArrivalMinutes: -60 }],
      now,
      now,
    );
    expect(withSchedule).toHaveLength(1);
    expect(withSchedule[0].live).toBe(true);
    expect(withSchedule[0].scheduledEpochMs).toBe(schedule[0].scheduledEpochMs);
  });
});

it("builds arbitrary-route widgets with offline periods, stable favorite IDs, and empty-state support", () => {
  const favorite = {
    id: "favorite-101",
    title: "School",
    boardings: [boarding],
  };
  const snapshot = buildFavoritesWidget(
    [favorite],
    new Map([[patternKey(boarding), [weekday, weekend]]]),
    "ru",
    palette,
    {},
    "device",
    Date.parse("2026-10-30T06:50:00+04:00"),
  );
  expect(snapshot.schemaVersion).toBe(3);
  expect(snapshot.colors).toBe("device");
  expect(Object.values(snapshot.routeColors)).toMatchObject([
    { dark: "#AAAAAA", light: "#111111", fillDark: "#111111" },
  ]);
  expect(snapshot.favoriteOrder).toEqual(["favorite-101"]);
  expect(
    snapshot.directions["favorite-101"].periodGroups[0].periods[0].minutes,
  ).toEqual([420, 1430]);
  expect(snapshot.directions["favorite-101"].items[0].bus).toBe("101");
  expect(snapshot.iosSchedule.stops[0].favoriteId).toBe("favorite-101");
  expect(snapshot.iosSchedule.stops[0].routeNames[boardingKey(boarding)]).toBe(
    "101",
  );
  expect(
    buildFavoritesWidget([], new Map(), "en", palette).iosSchedule.stops,
  ).toEqual([]);
});

it("keeps night trips after midnight in the evening's service day", () => {
  const evening = Date.parse("2026-10-29T23:30:00+04:00");
  const night = Date.parse("2026-10-30T01:00:00+04:00");
  const morning = Date.parse("2026-10-30T06:00:00+04:00");
  expect(serviceDayBounds(night)).toEqual(serviceDayBounds(evening));
  expect(serviceDayBounds(morning).start).toBe(
    Date.parse("2026-10-30T04:00:00+04:00"),
  );
});

describe("route colours", () => {
  const route = (id: string, shortName = "301") => ({ id, shortName, longName: "", mode: "BUS" });
  const trip = (...routes: ReturnType<typeof route>[]) => ({
    id: "t",
    title: "",
    boardings: routes.map((r) => ({ ...boarding, route: r })),
  });
  const colours = (...routes: ReturnType<typeof route>[]) =>
    routes.map((r) => tripRouteAccentIndex(r, trip(...routes)));
  const [r380, r316] = [route("1:R97505", "380"), route("1:R98445", "316")];
  const blue = 2;

  it("gives each route in a trip its own accent while 380 and 316 keep theirs", () => {
    expect(colours(route("1:R1"))).toEqual([0]);
    expect(colours(r380, route("1:R1"), route("1:R2"))).toEqual([0, 1, 2]);
    expect(tripRouteAccentIndex(r316, trip(r380, route("1:R1")))).toBe(1);
    expect(colours(route("1:R1"), r380)).toEqual([1, 0]);
  });

  it("knows the minibuses by their number", () => {
    expect(["402", "499", "503", "599"].every((n) => isMinibus(route("1:R1", n)))).toBe(true);
    expect(["301", "380", "102", "4", "4001"].some((n) => isMinibus(route("1:R1", n)))).toBe(false);
    expect(isMinibus({ mode: "SUBWAY", shortName: "402" })).toBe(false);
  });

  it("paints the first minibus blue, wherever it stands in the trip", () => {
    expect(colours(route("1:R1", "402"))).toEqual([blue]);
    expect(colours(route("1:R1"), route("1:R2"), route("1:R3", "503"))).toEqual([0, 1, blue]);
    expect(tripRouteAccentIndex(route("1:R1", "402"))).toBe(blue);
  });

  it("keeps up to four routes apart, minibuses or not", () => {
    for (const numbers of [["402", "403", "404", "405"], ["301", "302", "303", "402"], ["402", "301", "503", "302"]]) {
      const routes = numbers.map((n) => route(`1:R${n}`, n));
      expect(new Set(colours(...routes)).size).toBe(4);
    }
  });
});

describe("departureWindow", () => {
  const at = (iso: string) => Date.parse(iso);
  const row = (iso: string) => ({
    key: iso,
    boarding,
    epochMs: at(iso),
    scheduledEpochMs: at(iso),
    live: false,
    confirmed: true,
  });
  const morning = [
    "2026-11-26T07:00:00+04:00",
    "2026-11-26T07:44:00+04:00",
    "2026-11-26T23:30:00+04:00",
    "2026-11-27T00:40:00+04:00",
    "2026-11-27T07:00:00+04:00",
  ].map(row);

  it("shows the next service day once tonight is over", () => {
    const { today, carryOver } = departureWindow(morning, at("2026-11-26T02:08:00+04:00"));
    expect(today).toEqual([]);
    // 00:40 still belongs to the 26th's service day; the 27th's 07:00 does not.
    expect(carryOver.map((dep) => dep.key)).toEqual(morning.slice(0, 4).map((dep) => dep.key));
  });

  it("runs a thin evening on into tomorrow", () => {
    const rows = [row("2026-11-26T22:00:00+04:00"), ...morning.slice(4)];
    const { today, carryOver } = departureWindow(rows, at("2026-11-26T21:00:00+04:00"));
    expect(today.map((dep) => dep.key)).toEqual([rows[0]!.key]);
    expect(carryOver.map((dep) => dep.key)).toEqual([rows[1]!.key]);
  });

  it("keeps a busy day to itself", () => {
    const busy = Array.from({ length: 6 }, (_, i) => row(`2026-11-26T1${i}:00:00+04:00`));
    const { today, carryOver } = departureWindow([...busy, ...morning.slice(4)], at("2026-11-26T09:00:00+04:00"));
    expect(today).toHaveLength(6);
    expect(carryOver).toEqual([]);
  });
});
