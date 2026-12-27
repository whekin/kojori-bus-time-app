import React from 'react';
import { StyleSheet, View } from 'react-native';

import type { LineDrawing } from '../../modules/scene-lines';
import { LineDrawingView } from './line-drawing';
import { around, CASING, dotInTile, lineInTile, lineWidth, linkInTile, tileBox } from './line-shapes';
import type { Road } from './road';
import { SCENE_INK, lineColor } from './scene-look';
import type { SceneRoute } from './scene-trip';
import { sharedStretches, stripedRoad, type RoadLine, type Stretch } from './shared-stretch';
import { DP_PER_PIXEL, LEVELS, TILE_BLEED, TILE_DP, tilesFor, TOP_LEVEL, type SceneLook, type SceneRect, type TileRef } from './tiles';

/**
 * The lines of a trip, drawn over the picture along the real streets. They are cut into the
 * same tiles as the picture: one drawing as big as the city would not fit into memory.
 */
export function RouteLines({ look, routes, level, rect }: {
  look: SceneLook;
  routes: SceneRoute[];
  level: number;
  rect: SceneRect;
}) {
  return (
    <View style={[styles.layer, { transform: [{ scale: LEVELS[TOP_LEVEL]! / LEVELS[level]! }] }]}>
      {tilesFor(rect, level, () => true).map(tile => (
        <LineTile key={tile.key} look={look} routes={routes} tile={tile} />
      ))}
    </View>
  );
}

const LineTile = React.memo(function LineTile({ look, routes, tile }: { look: SceneLook; routes: SceneRoute[]; tile: TileRef }) {
  const { level } = tile;
  const box = tileBox(tile);
  const { casing } = SCENE_INK[look];
  // The trip's first route is drawn last. Where several share a street it goes over the others
  // in stripes, so that each colour shows and a bus is seen to be on a line of its own.
  const order = [...routes].sort((a, b) => b.accent - a.accent);
  const drawn = order.flatMap(({ accent, road, link }, i) => {
    const below = order.slice(0, i).flatMap(route => (route.road ? [route.road] : []));
    const { apart, stripes: shared } = road ? piecesOf(road, below, level) : NO_PIECES;
    const shapes = apart.flatMap(line => lineInTile(line, level, box));
    const stripes = shared.flatMap(line => lineInTile(line, level, box));
    const dots = linkInTile(link, level, box);
    return shapes.length || stripes.length || dots ? [{ color: lineColor(look, accent, routes.length === 1), shapes, stripes, dots }] : [];
  });
  if (!drawn.length) return null;
  const inside = ({ x, y }: { x: number; y: number }) => x > box.left && x < box.right && y > box.top && y < box.bottom;
  // Once each, however many routes stop there.
  const stops = [...new Map(level < TOP_LEVEL - 1 ? [] : routes.flatMap(route => route.stops).filter(inside).map(stop => [stop.id, stop])).values()]
    .map(stop => dotInTile(stop, level, box));
  // Android keeps a drawing in memory at its full size, so it is no bigger than what is on it.
  const { left, top, right, bottom } = around([...drawn.flatMap(({ shapes, stripes, dots }) => [...shapes, ...stripes, ...(dots ? [dots] : [])]), ...stops].map(({ reach }) => reach));
  if (right <= left || bottom <= top) return null;
  const drawing: LineDrawing = {
    left, top, width: right - left, height: bottom - top,
    lines: drawn.flatMap(({ color, shapes, stripes, dots }) => [
      ...(dots ? [
        { points: dots.flat, color: casing, width: dots.width * CASING * 0.9, dash: null },
        { points: dots.flat, color, width: dots.width * 0.9, dash: [0.1, dots.width * 1.9] as [number, number] },
      ] : []),
      ...shapes.map(({ flat, width }) => ({ points: flat, color: casing, width: width * CASING, dash: null })),
      ...shapes.map(({ flat, width }) => ({ points: flat, color, width, dash: null })),
      // No edge of their own: the line below lies there with its edge.
      ...stripes.map(({ flat, width }) => ({ points: flat, color, width, dash: null })),
    ]),
    dots: stops.flatMap(({ x, y, r }) => [x, y, r]),
    dotColor: casing,
  };
  return (
    <LineDrawingView
      drawing={drawing}
      style={{
        position: 'absolute',
        left: tile.column * TILE_DP - TILE_BLEED * DP_PER_PIXEL + left,
        top: tile.row * TILE_DP - TILE_BLEED * DP_PER_PIXEL + top,
        width: drawing.width,
        height: drawing.height,
      }}
    />
  );
});

type Pieces = { apart: RoadLine[]; stripes: RoadLine[] };
const NO_PIECES: Pieces = { apart: [], stripes: [] };

// Finding the shared stretches walks a whole line; a road lives as long as TTC's answer it was laid from.
const sharedWith = new WeakMap<Road, WeakMap<Road, Stretch[]>>();
const pieces = new WeakMap<Road, Map<string, Pieces>>();
const ids = new WeakMap<Road, number>();
let lastId = 0;
const idOf = (road: Road) => ids.get(road) ?? (ids.set(road, ++lastId), lastId);

/** Where a road runs along any of the roads drawn below it, each stretch once. */
function stretchesOf(road: Road, below: Road[]): Stretch[] {
  let known = sharedWith.get(road);
  if (!known) sharedWith.set(road, known = new WeakMap());
  const all = below.flatMap(other => {
    let found = known.get(other);
    if (!found) known.set(other, found = sharedStretches(road, [other]));
    return found;
  }).sort(([a], [b]) => a - b);
  const merged: Stretch[] = [];
  for (const [from, to] of all) {
    const last = merged.at(-1);
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else merged.push([from, to]);
  }
  return merged;
}

function piecesOf(road: Road, below: Road[], level: number): Pieces {
  let byLevel = pieces.get(road);
  if (!byLevel) pieces.set(road, byLevel = new Map());
  const key = [level, ...below.map(idOf)].join();
  let found = byLevel.get(key);
  if (!found) {
    const pixels = LEVELS[level]! * DP_PER_PIXEL;
    found = stripedRoad(road, stretchesOf(road, below), place => lineWidth(level, place) / pixels);
    byLevel.set(key, found);
  }
  return found;
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', left: 0, top: 0, width: 0, height: 0, transformOrigin: 'top left' },
});
