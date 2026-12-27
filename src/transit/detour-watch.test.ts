// @ts-expect-error Bun provides the test module at runtime.
import { afterEach, describe, expect, it } from "bun:test";

import { watchDetours } from "./detour-watch";
import { detourOf, servedInstead, setDrivenAgain, type Driven } from "./detours";

const TO_TBILISI = "1:R97505/1:01", TO_KOJORI = "1:R97505/0:01";
const PLACE = "kojori-loop";
type Look = [time: string, nextStopId: string];
const at = (day: string, time: string) => Date.parse(`${day}T${time}:00+04:00`);

/** What the watcher makes of one bus after another, each a day and TTC's answers about it. */
function watch(runs: { day: string; line: string; looks: Look[] }[], driven: Driven = {}) {
  let state = { driven, trails: {} };
  runs.forEach(({ day, line, looks }, bus) => looks.forEach(([time, nextStopId]) => {
    state = watchDetours(state.driven, state.trails, line, [{ vehicleId: `v${bus}`, nextStopId }, { vehicleId: "stands", nextStopId: null }], at(day, time));
  }));
  return state.driven;
}

// As TTC answered. Before the change, on the morning of the 18th:
const ROUND: Look[] = [["09:04", "1:3786"], ["09:06", "1:4576"], ["09:09", "1:4185"], ["09:11", "1:3680"], ["09:13", "1:4184"], ["09:15", "1:2139"]];
const ROUND_TO_KOJORI: Look[] = [["09:06", "1:4182"], ["09:08", "1:4576"], ["09:10", "1:4185"], ["09:12", "1:3679"], ["09:14", "1:3467"], ["09:16", "1:4183"], ["09:18", "1:3787"]];
// Since: the bus turns off, and TTC goes from the first stop it leaves out right to the one behind.
const PAST: Look[] = [["10:20", "1:4186"], ["10:22", "1:4576"], ["10:24", "1:2139"], ["10:27", "1:2139"], ["10:29", "1:3782"]];
// The last bus of 19 December: in as far as the second stop, and back.
const STRAY: Look[] = [["22:45", "1:4182"], ["22:47", "1:4576"], ["22:49", "1:4185"], ["22:51", "1:4552"], ["22:54", ""]];

describe("a detour that ends by itself", () => {
  afterEach(() => setDrivenAgain({}));

  it("sees a bus drive the loop again, either way", () => {
    expect(watch([{ day: "2027-01-05", line: TO_TBILISI, looks: ROUND }])).toEqual({ [PLACE]: { at: at("2027-01-05", "09:11"), past: 0 } });
    expect(watch([{ day: "2027-01-05", line: TO_KOJORI, looks: ROUND_TO_KOJORI }])[PLACE]).toBeDefined();
  });
  it("is not taken in by the bus of 19 December, by one that goes past, or by one look", () => {
    expect(watch([{ day: "2026-12-19", line: TO_KOJORI, looks: STRAY }])).toEqual({});
    // Looked at every few seconds it is no more than that, also if it had come back along the other side of the street.
    const often = ["1:4576", "1:4185", "1:4185", "1:4185", "1:4580", "1:4580", "1:4184", "1:4183", "1:4552"].map((stop, i): Look => [`22:${47 + (i >> 1)}`, stop]);
    expect(watch([{ day: "2026-12-19", line: TO_KOJORI, looks: often }])).toEqual({});
    expect(watch([{ day: "2026-12-20", line: TO_TBILISI, looks: PAST }])).toEqual({});
    expect(watch([{ day: "2026-12-20", line: TO_TBILISI, looks: [["10:22", "1:4576"], ["10:23", "1:3680"], ["10:24", "1:2139"]] }])).toEqual({});
  });
  it("stays ended for the day whatever single buses do, and for the next ones until two go past", () => {
    const ended = watch([{ day: "2027-01-05", line: TO_TBILISI, looks: ROUND }]);
    const past = (day: string, line = TO_TBILISI) => ({ day, line, looks: PAST });
    expect(watch([past("2027-01-05"), past("2027-01-05")], ended)).toEqual(ended);
    // On 7 December, in the snow, one bus went past and the next one drove the loop.
    const once = watch([past("2027-01-06")], ended);
    expect(once[PLACE]).toEqual({ at: at("2027-01-05", "09:11"), past: 1 });
    expect(watch([{ day: "2027-01-07", line: TO_TBILISI, looks: ROUND }], once)[PLACE]).toEqual({ at: at("2027-01-07", "09:11"), past: 0 });
    expect(watch([past("2027-01-07")], once)).toEqual({});
  });
  it("counts the night for the evening before it", () => {
    const late: Look[] = [["23:20", "1:4576"], ["23:22", "1:4185"], ["23:24", "1:3680"], ["23:26", "1:4184"]];
    const ended = watch([{ day: "2027-01-05", line: TO_TBILISI, looks: late }]);
    const night: Look[] = [["00:20", "1:4576"], ["00:22", "1:2139"]];
    expect(watch([{ day: "2027-01-06", line: TO_TBILISI, looks: night }, { day: "2027-01-06", line: TO_TBILISI, looks: night }], ended)).toEqual(ended);
  });
  it("ends it for both ways at once, and gives the stops their buses back", () => {
    const now = at("2027-01-05", "10:00");
    expect(servedInstead(TO_TBILISI, "1:4576", now)).toBe("1:3539");
    setDrivenAgain(watch([{ day: "2027-01-05", line: TO_TBILISI, looks: ROUND }]));
    expect([detourOf(TO_TBILISI, now), detourOf(TO_KOJORI, now), servedInstead(TO_KOJORI, "1:4576", now)]).toEqual([null, null, null]);
  });
  it("has nothing to do with other lines", () => {
    expect(watch([{ day: "2027-01-05", line: "1:R98445/0:01", looks: ROUND }])).toEqual({});
  });
});
