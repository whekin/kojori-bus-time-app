/**
 * Buses that leave out a part of their line which TTC still plans and times.
 * The next detour is an entry here, the end of one is taking its entry out.
 * How the numbers were found: docs/detours.md.
 */
export type Detour = {
  /** `route/pattern`, as patternKey gives it. */
  line: string;
  /** What is left out, by a name of its own: one bus that drives it again ends the detour for every line that has it. */
  place: string;
  /**
   * The stops buses do not come to, in the order of the line, each with the
   * nearest one they do come to. TTC goes on naming the first of them as the
   * next stop of a bus that has long turned off.
   */
  leavesOut: Readonly<Record<string, string>>;
  /** Departures from this moment on. */
  since: number;
  /** How many minutes too many TTC's live time has for as long as the bus is not past the place. */
  ttcAdds: number;
  /** How many minutes sooner buses really are at the other end of it than when they drove it. */
  saves: number;
  /**
   * When buses come to the stops after it, seen since then: minutes from the
   * timetable (window start, middle, window end) and in how many trips. `any` is
   * the same for every departure, `moved` is added to what was learned before.
   */
  usual: Readonly<Record<string, { any: Offsets; trips: number } | { moved: Offsets; trips: number }>>;
};
type Offsets = readonly [from: number, middle: number, to: number];

const any = (trips: number, stops: Record<string, Offsets>) =>
  Object.fromEntries(Object.entries(stops).map(([stop, offsets]) => [stop, { any: offsets, trips }]));

export const DETOURS: readonly Detour[] = [
  {
    // 380 to Tbilisi stays out of the loop through Baratashvili and Mazniashvili streets in Kojori:
    // it turns off by 1:3539, where the loop comes back to the road.
    line: "1:R97505/1:01",
    place: "kojori-loop",
    leavesOut: {
      "1:4576": "1:3539", "1:4185": "1:3539", "1:4580": "1:3078", "1:3679": "1:3782", "1:3680": "1:3782",
      "1:3467": "1:3782", "1:4579": "1:3078", "1:4184": "1:3539", "1:4183": "1:3539",
    },
    since: Date.parse("2026-12-18T11:30:00+04:00"),
    ttcAdds: 8,
    saves: 6,
    // 18 to 23 December 2026. Nineteen buses in twenty came inside the window, on a day it had not seen 85 in a hundred.
    usual: {
      ...any(85, {
        "1:3539": [-6.5, -3, 3], "1:2139": [-7, -3.5, 2.5], "1:3783": [-7.5, -3.5, 2.5], "1:3078": [-7, -3.5, 4],
        "1:3782": [-8, -4, 5.5], "1:4181": [-7, -4, 4.5], "1:3537": [-7, -4, 4.5], "1:3778": [-9.5, -6, 2.5],
        "1:4554": [-9, -5.5, 2.5],
      }),
      ...any(84, {
        "1:4197": [-10, -6.5, 0.5], "1:3780": [-11, -7, -0.5], "1:3550": [-11, -7.5, -0.5], "1:4578": [-12, -8, -0.5],
        "1:3548": [-13, -8.5, 0], "1:4196": [-12.5, -8.5, -1], "1:3079": [-13, -9, -1.5], "1:3545": [-13, -8.5, -2.5],
        "1:3543": [-14, -9.5, -1], "1:3540": [-13.5, -9, -1.5], "1:4194": [-13.5, -10, -2], "1:3082": [-14.5, -10.5, -3],
        "1:4175": [-14.5, -10.5, -3.5], "1:3645": [-14.5, -10.5, -3.5], "1:4173": [-15.5, -10.5, -3.5],
        "1:4636": [-15.5, -11.5, -4.5], "1:4568": [-16.5, -12, -5], "1:3450": [-16.5, -12.5, -6],
        "1:4566": [-17.5, -13, -5.5], "1:4170": [-18.5, -14.5, -7.5], "1:3647": [-18.5, -14, -7.5],
        "1:3648": [-18.5, -15, -8], "1:4168": [-20.5, -16.5, -9], "1:4670": [-21, -16.5, -9], "1:861": [-22.5, -17.5, -10],
        "1:3238": [-22.5, -18, -11], "1:1217": [-24, -18.5, -11], "1:844": [-23, -18, -10.5], "1:845": [-23, -18, -10],
        "1:846": [-23, -17, -8], "1:847": [-22.5, -16.5, -8.5], "1:848": [-22.5, -16.5, -7],
      }),
      ...any(80, { "1:3639": [-22, -14.5, -6], "1:3894": [-21.5, -14, -6] }),
      ...any(44, { "1:851": [-20.5, -14.5, -8] }),
    },
  },
  {
    // The same loop on the way to Kojori, three stops before the end of the line. How far buses run
    // from the timetable there depends on the hour, so what was learned before is moved.
    line: "1:R97505/0:01",
    place: "kojori-loop",
    leavesOut: {
      "1:4576": "1:4552", "1:4185": "1:3784", "1:4580": "1:3436", "1:3679": "1:3781", "1:3680": "1:3781",
      "1:3467": "1:3781", "1:4579": "1:3436", "1:4184": "1:3784", "1:4183": "1:4552",
    },
    since: Date.parse("2026-12-18T11:30:00+04:00"),
    ttcAdds: 8,
    saves: 6,
    usual: {
      "1:4552": { moved: [-5, -4, -3], trips: 81 },
      "1:3787": { moved: [-4.5, -3.5, -2.5], trips: 71 },
      // Seen 12 times only: as at the stop before.
      "1:4186": { moved: [-4.5, -3.5, -2.5], trips: 12 },
    },
  },
];

/** The left-out places that buses were seen to drive again: when, and how many went past since that day; see detour-watch.ts. */
export type Driven = Readonly<Record<string, { at: number; past: number }>>;
let driven: Driven = {};
const listeners = new Set<() => void>();

export const drivenAgain = () => driven;

export function setDrivenAgain(next: Driven) {
  if (next === driven) return;
  driven = next;
  listeners.forEach((listener) => listener());
}

export function onDrivenAgain(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The detour buses of a line drive at a time, or null while they drive the whole of it. */
export function detourOf(line: string, at: number): Detour | null {
  const detour = DETOURS.find((candidate) => candidate.line === line && at >= candidate.since);
  return detour && driven[detour.place] == null ? detour : null;
}

/** The left-out part of a line in its list of stops. Null once TTC's own timetable leaves it out too. */
function gapIn(line: string, stops: readonly { id: string }[], at: number) {
  const detour = detourOf(line, at);
  if (!detour) return null;
  const left = Object.keys(detour.leavesOut);
  const first = stops.findIndex(({ id }) => id === left[0]);
  return first > 0 && left.every((id, nth) => stops[first + nth]?.id === id) ? { detour, first, last: first + left.length - 1 } : null;
}

/** For a stop buses of the line do not come to at present, the nearest one they do. Null everywhere else. */
export function servedInstead(line: string, stopId: string, at: number): string | null {
  return detourOf(line, at)?.leavesOut[stopId] ?? null;
}

/**
 * How much is left out between two stops of a line, given by their numbers: the
 * minutes TTC counts too many, those buses really save, and the stops.
 */
export function skippedBetween(line: string, stops: readonly { id: string }[], from: number, to: number, at: number) {
  const gap = gapIn(line, stops, at);
  return gap && from <= gap.first && to > gap.last
    ? { minutes: gap.detour.ttcAdds, saved: gap.detour.saves, stops: gap.last - gap.first + 1 }
    : { minutes: 0, saved: 0, stops: 0 };
}

/** The stop a bus has behind it that drives to stop `next`: one before the place, once it has left that out. */
export function stopBehind(line: string, stops: readonly { id: string }[], next: number, at: number) {
  const gap = gapIn(line, stops, at);
  return Math.max(0, gap && next === gap.last + 1 ? gap.first - 1 : next - 1);
}

/** Where a bus really drives to when TTC names a stop: it goes on naming the first one left out long after the bus has turned off. */
export function reallyNext(line: string, stops: readonly { id: string }[], next: number, at: number) {
  const gap = gapIn(line, stops, at);
  return gap && next === gap.first ? gap.last + 1 : next;
}

/** TTC's live minutes follow its timetable from where the bus is, give or take this much. */
const TTC_SLACK_MIN = 2;

/** What there is to take out of TTC's live times at a stop after the left-out part. */
export type Skipped = {
  /** How many minutes. */
  minutes: number;
  /** Only a bus past the place has a live time up to this long, */
  past: number;
  /** and only one that is not has one from this on: TTC plans the left-out part itself in between. */
  ahead: number;
  /** The least that TTC's live time can be for a bus with the place still ahead of it, by the stop it drives to. */
  before: Readonly<Record<string, number>>;
  /** From and to how long it is for a bus that TTC sends to the inner stops: that one does drive there. */
  inside: Readonly<Record<string, readonly [least: number, most: number]>>;
};

export function skippedIn(
  line: string, stops: readonly { id: string }[], selected: number,
  /** Planned minutes between two stops, see plannedDrive. */
  drive: (from: number, to: number) => number | null,
  at: number,
): Skipped | null {
  const gap = gapIn(line, stops, at);
  if (!gap || selected <= gap.last) return null;
  const left = stops.slice(0, selected + 1).map((_, index) => drive(index, selected));
  const [after, ahead] = [left[gap.last], left[gap.first]];
  if (after == null || ahead == null) return null;
  const known = <T>(from: number, to: number, value: (minutes: number, index: number) => T) =>
    Object.fromEntries(stops.slice(from, to + 1).flatMap(({ id }, nth) => {
      const minutes = left[from + nth];
      return minutes == null ? [] : [[id, value(minutes, from + nth)]];
    }));
  return {
    minutes: gap.detour.ttcAdds,
    past: after + TTC_SLACK_MIN,
    ahead: ahead - TTC_SLACK_MIN,
    before: known(0, gap.first, (minutes) => minutes - TTC_SLACK_MIN),
    inside: known(gap.first + 1, gap.last, (minutes, index) => [minutes - 1, (left[index - 1] ?? minutes) + 1]),
  };
}

/**
 * A live time of TTC with the left-out part taken out of it. It does not say
 * whose it is, but its length and where the buses are tell whether that bus is
 * past the place. In doubt the earlier time is right: to wait three minutes is
 * better than to miss the bus.
 */
export function withoutSkipped(
  minutes: number,
  { minutes: skipped, past, ahead, before, inside }: Skipped,
  /** The stops buses drive to, up to the rider's; empty for one that stands at its first stop. */
  heading: readonly string[],
  /** Minutes since TTC gave the time. */
  elapsed: number,
) {
  // The bus is still to come: never less than a minute, or the row would go.
  const shorter = Math.max(minutes - skipped, elapsed + 1);
  if (minutes <= past) return minutes;
  const start = Math.max(...Object.values(before));
  if (heading.some((next) => minutes >= (next ? before[next] ?? Infinity : start))) return shorter;
  if (heading.some((next) => inside[next] && minutes >= inside[next][0] && minutes <= inside[next][1])) return minutes;
  if (minutes >= ahead) return shorter;
  return heading.length && heading.every((next) => next && before[next] == null) ? minutes : shorter;
}

/** Where a departure's bus usually comes since the detour, from what was learned before it. */
export function usualSince<T extends { offsetFromMs: number; offsetMs: number; offsetToMs: number }>(
  slot: T, line: string, stopId: string, at: number,
): (T & { samples: number; measured: { on: "line" | "moved"; since: number } }) | null {
  const detour = detourOf(line, at);
  const seen = detour?.usual[stopId];
  if (!seen) return null;
  const known = "any" in seen ? [0, 0, 0] : [slot.offsetFromMs, slot.offsetMs, slot.offsetToMs];
  const [from, middle, to] = ("any" in seen ? seen.any : seen.moved).map((minutes, i) => known[i]! + minutes * 60_000);
  return {
    ...slot, offsetFromMs: from!, offsetMs: middle!, offsetToMs: to!, samples: seen.trips,
    measured: { on: "any" in seen ? "line" : "moved", since: detour!.since },
  };
}
