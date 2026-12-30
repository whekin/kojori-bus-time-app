// @ts-expect-error Bun provides the test module at runtime.
import { describe, expect, it } from "bun:test";
import { dayPlans, timetableRows } from "@/components/timetable-rows";
import type { SchedulePeriod } from "@/services/ttc";
import { NEW_YEAR_316, newYear316 } from "./fixtures/new-year-316";
import { patternKey, periodForDate, scheduledDepartures, serviceMidnight, shiftTransitDate, transitDate, transitTime, tripStartEpochMs, type Boarding } from "./model";
import { buildFavoritesWidget } from "./widget";

const line = (patternSuffix: string, id: string): Boarding => ({
  route: { id: "1:R98445", shortName: "316", longName: "", mode: "BUS" },
  pattern: { patternSuffix, headsign: "" }, stop: { id, label: id },
});
const SIDES = [
  { direction: "toKojori", boarding: line("1:01", "1:3932"), night: NEW_YEAR_316.nightAtBaratashvili, evening: NEW_YEAR_316.eveningAtBaratashvili, usual: 20 },
  { direction: "toTbilisi", boarding: line("0:01", "1:3078"), night: NEW_YEAR_316.nightAtKojoriCenter, evening: [], usual: 22 },
] as const;
const at = (date: string, time: string) => Date.parse(`${date}T${time}:00+04:00`);
const times = (boarding: Boarding, periods: SchedulePeriod[], from: number, to: number) =>
  scheduledDepartures(boarding, periods, from, to).map(({ epochMs }) => transitTime(epochMs));
const nightOf = (boarding: Boarding, periods: SchedulePeriod[], date: string) => times(boarding, periods, at(date, "00:00"), at(date, "05:00"));
const dayOf = (boarding: Boarding, periods: SchedulePeriod[], date: string) => times(boarding, periods, at(date, "05:00"), at(date, "23:59"));

describe("316 on New Year's Eve", () => {
  for (const { direction, boarding, night, evening, usual } of SIDES) {
    const periods = newYear316(direction);

    it(`${direction}: has every bus of 31 December and of the night after it`, () => {
      const day = dayOf(boarding, periods, "2026-12-31");
      expect(day).toHaveLength(usual + evening.length);
      expect(day.slice(usual)).toEqual([...evening]);
      expect(nightOf(boarding, periods, "2027-01-01")).toEqual([...night]);
      expect(periodForDate(periods, "2026-12-31").confirmed).toBe(true);
    });

    it(`${direction}: runs as usual on every other day, also after the calendar`, () => {
      const plain = dayOf(boarding, periods, "2027-01-01");
      expect(plain).toHaveLength(usual);
      for (let date = "2027-01-02"; date <= "2027-02-05"; date = shiftTransitDate(date, 1)) {
        expect([date, dayOf(boarding, periods, date)]).toEqual([date, plain]);
        expect([date, nightOf(boarding, periods, date)]).toEqual([date, []]);
      }
      expect(periodForDate(periods, "2027-01-07").confirmed).toBe(false);
    });

    it(`${direction}: the Timetable shows the same`, () => {
      const rows = (date: string) => timetableRows([boarding], { [patternKey(boarding)]: periods }, date).map(({ epochMs }) => transitTime(epochMs));
      expect(rows("2026-12-31")).toHaveLength(usual + evening.length);
      expect(rows("2027-01-01").slice(0, night.length)).toEqual([...night]);
      for (const date of ["2027-01-07", "2027-01-08", "2027-01-14", "2027-01-15"]) expect(rows(date)).toHaveLength(usual);
      expect(dayPlans([boarding], { [patternKey(boarding)]: periods }, "2027-01-01")).toHaveLength(1);
    });
  }

  it("knows when a bus of the night sets off", () => {
    const { boarding } = SIDES[1];
    expect(transitTime(tripStartEpochMs(boarding, newYear316("toTbilisi"), at("2027-01-01", "03:28"))!)).toBe("03:00");
  });

  it("goes by the dates TTC gives for the Thursdays after it, also for one with buses at night", () => {
    const [regular, eve, weekend] = newYear316("toTbilisi");
    const { boarding, night, usual } = SIDES[1];
    const listed = [regular!, { ...eve!, serviceDates: ["2027-01-07"] }, weekend!];
    expect(nightOf(boarding, listed, "2027-01-08")).toEqual([...night]);
    // Any other Thursday with a timetable of its own is repeated as ever.
    expect(nightOf(boarding, listed, "2027-01-15")).toEqual([...night]);
    // So is a whole week of which only 31 December is still listed.
    const week = [{ ...regular!, toDay: "SUNDAY", serviceDates: ["2026-12-31"] }];
    expect(dayOf(boarding, week, "2027-01-07")).toHaveLength(usual);
  });

  it("leaves gaps in the calendar and days without service empty", () => {
    const [regular, eve, weekend] = newYear316("toTbilisi");
    const { boarding } = SIDES[1];
    const gap = [{ ...regular!, serviceDates: ["2027-01-04", "2027-01-06"] }, eve!, weekend!];
    expect(dayOf(boarding, gap, "2027-01-05")).toEqual([]);
    expect(dayOf(boarding, gap, "2026-12-30")).toEqual([]);
    // Nothing runs at weekends, and nothing tells of a Thursday by itself.
    expect(dayOf(boarding, [regular!, eve!], "2027-01-09")).toEqual([]);
    expect(dayOf(boarding, [regular!], "2027-01-07")).toEqual([]);
    expect(dayOf(boarding, [eve!], "2027-01-07")).toEqual([]);
  });
});

describe("the widget over New Year", () => {
  const palette = { text: ["#000000"], fills: ["#000000"] };
  const DAYS = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];
  type Period = { fromDay: string; toDay: string; serviceDates: string[]; minutes: number[] };
  /** The day's minutes as WidgetSchedules.kt and WidgetSchedule.swift find them: by date, else the first period of the weekday. */
  function native(periods: Period[], date: string) {
    const exact = periods.find(({ serviceDates }) => serviceDates.includes(date));
    const listed = periods.flatMap(({ serviceDates }) => serviceDates).sort();
    if (!exact && periods.every(({ serviceDates }) => serviceDates.length) && listed.length && date <= listed.at(-1)!) return [];
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
    return (exact ?? periods.find(({ fromDay, toDay }) => {
      const [from, to] = [DAYS.indexOf(fromDay), DAYS.indexOf(toDay)];
      return from >= 0 && to >= 0 && (from <= to ? weekday >= from && weekday <= to : weekday >= from || weekday <= to);
    }))?.minutes ?? [];
  }

  for (const { direction, boarding, night, evening, usual } of SIDES) {
    const build = (periods: SchedulePeriod[], now: number) => buildFavoritesWidget(
      [{ id: "t", title: "", boardings: [boarding], stopId: boarding.stop.id }], new Map([[patternKey(boarding), periods]]),
      "en", { dark: palette, light: palette }, {}, "device", now,
    ).directions.t!;

    it(`${direction}: has the night once and the usual Thursday from then on`, () => {
      const periods = build(newYear316(direction), at("2026-12-31", "12:00")).periodGroups[0]!.periods;
      expect(native(periods, "2026-12-31")).toHaveLength(usual + evening.length + night.length);
      const wednesday = native(periods, "2027-01-06");
      expect(wednesday).toHaveLength(usual);
      // With the times buses usually come at, as on the other days, where they are known.
      for (const date of ["2027-01-07", "2027-01-13", "2027-01-14", "2027-01-21"]) expect([date, native(periods, date)]).toEqual([date, wednesday]);
      for (let day = 1; day < 30; day += 1) expect(native(periods, shiftTransitDate("2026-12-31", day))).toHaveLength(usual);
      expect(periods.every(({ serviceDates }) => serviceDates.length)).toBe(true);
    });

    it(`${direction}: lists the buses of the night themselves, too`, () => {
      const items = build(newYear316(direction), at("2027-01-01", "00:00")).items.filter(({ departureEpochMs }) => departureEpochMs < at("2027-01-01", "05:00"));
      expect(items).toHaveLength(night.length);
      const after = build(newYear316(direction), at("2027-01-07", "12:00")).items;
      expect(after.some(({ departureEpochMs }) => transitDate(departureEpochMs) === "2027-01-08" && departureEpochMs < serviceMidnight("2027-01-08") + 5 * 3_600_000)).toBe(false);
    });
  }
});
