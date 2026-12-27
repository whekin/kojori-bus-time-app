import { DETOURS, type Detour, type Driven } from "./detours";
import { serviceDayBounds } from "./model";

const MINUTE_MS = 60_000;
/** Looks at one bus farther apart than this say nothing together. */
const ONE_DRIVE_MS = 15 * MINUTE_MS;
/** Two looks this far apart are two reports of TTC and not one told twice. */
const TWO_LOOKS_MS = 15_000;
/** So many buses have to go past before it is left out again: in snow one did, and the next one drove it. */
const ENOUGH_PAST = 2;
/** From TTC's first left-out stop to one behind the place in less than this, and never seen inside: it went past. */
const WENT_PAST_MS = 4 * MINUTE_MS;

/** What has been seen of one bus: when it was last held at the first left-out stop, when it was seen inside, and when at the far end. */
type Trail = { turn: number; inside: number[]; farAt: number };
export type Trails = Record<string, Trail>;

/**
 * Whether a bus drives the part again that its line left out.
 *
 * The stops by the place where buses turn off tell nothing: TTC goes on naming
 * the first one for a bus that has long gone past, the last ones lie across the
 * street from it, and now and then a bus goes in as far as the second to let
 * somebody off and comes back, as on 19 December 2026 at 22:49. A bus on its
 * way to the far end, the middle third of the stops, has no other business
 * there. It has to be seen inside twice, so one stray report ends nothing.
 */
function inside(detour: Detour, stopId: string) {
  const left = Object.keys(detour.leavesOut);
  const nth = left.indexOf(stopId);
  if (nth < 0) return null;
  const edge = Math.floor(left.length / 3);
  return nth === 0 ? "turn" : nth >= edge && nth < left.length - edge ? "far" : "near";
}

/**
 * Takes in where TTC says the buses of a line are driving, and tells which
 * left-out places are driven again. Seen driven, a place counts as such at
 * least until the service day is over, whatever single buses do. After that it
 * still does, until two buses are seen going past it: nobody has to see it anew
 * every morning, and it ends just as well when the detour comes back.
 */
export function watchDetours(
  driven: Driven, trails: Trails, line: string,
  positions: readonly { vehicleId: string; nextStopId: string | null }[],
  at: number,
  detours: readonly Detour[] = DETOURS,
): { driven: Driven; trails: Trails } {
  const detour = detours.find((candidate) => candidate.line === line && at >= candidate.since);
  if (!detour) return { driven, trails };
  const next: Trails = Object.fromEntries(Object.entries(trails).filter(([, trail]) =>
    at - Math.max(trail.turn, trail.farAt, ...trail.inside) < ONE_DRIVE_MS));
  let drives = false, past = 0;
  for (const { vehicleId, nextStopId } of positions) {
    if (!vehicleId || !nextStopId) continue;
    const key = `${line}/${vehicleId}`;
    const trail = next[key] ?? { turn: 0, inside: [], farAt: 0 };
    const where = inside(detour, nextStopId);
    if (where === "turn") next[key] = { ...trail, turn: at };
    else if (where) {
      const looks = trail.inside.filter((look) => at - look < ONE_DRIVE_MS);
      const farAt = where === "far" ? at : trail.farAt;
      next[key] = { ...trail, farAt, inside: at - (looks.at(-1) ?? 0) >= TWO_LOOKS_MS ? [...looks, at] : looks };
      if (farAt && at - farAt < ONE_DRIVE_MS && next[key].inside.length > 1) drives = true;
    } else if (trail.turn) {
      if (!trail.inside.length && at - trail.turn < WENT_PAST_MS) past += 1;
      delete next[key];
    }
  }
  const { place } = detour;
  const known = driven[place];
  const today = known != null && known.at >= serviceDayBounds(at).start;
  // Told once a day is enough: whoever listens has to draw everything anew.
  if (drives) return { driven: today ? driven : { ...driven, [place]: { at, past: 0 } }, trails: next };
  if (!past || !known || today) return { driven, trails: next };
  if (known.past + past < ENOUGH_PAST) return { driven: { ...driven, [place]: { ...known, past: known.past + past } }, trails: next };
  const { [place]: _, ...others } = driven;
  return { driven: others, trails: next };
}
