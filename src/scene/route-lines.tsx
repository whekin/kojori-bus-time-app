import React from 'react';
import { StyleSheet, View } from 'react-native';

import type { LineDrawing } from '../../modules/scene-lines';
import { LineDrawingView } from './line-drawing';
import { around, CASING, dotInTile, lineInTile, linkInTile, tileBox } from './line-shapes';
import { SCENE_INK, lineColor } from './scene-look';
import type { SceneRoute } from './scene-trip';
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
  // The trip's first route is drawn last and stays on top where several share a street.
  const drawn = [...routes].sort((a, b) => b.accent - a.accent).flatMap(({ accent, road, link }) => {
    const shapes = road ? lineInTile(road, level, box) : [];
    const dots = linkInTile(link, level, box);
    return shapes.length || dots ? [{ color: lineColor(look, accent, routes.length === 1), shapes, dots }] : [];
  });
  if (!drawn.length) return null;
  const inside = ({ x, y }: { x: number; y: number }) => x > box.left && x < box.right && y > box.top && y < box.bottom;
  // Once each, however many routes stop there.
  const stops = [...new Map(level < TOP_LEVEL - 1 ? [] : routes.flatMap(route => route.stops).filter(inside).map(stop => [stop.id, stop])).values()]
    .map(stop => dotInTile(stop, level, box));
  // Android keeps a drawing in memory at its full size, so it is no bigger than what is on it.
  const { left, top, right, bottom } = around([...drawn.flatMap(({ shapes, dots }) => [...shapes, ...(dots ? [dots] : [])]), ...stops].map(({ reach }) => reach));
  if (right <= left || bottom <= top) return null;
  const drawing: LineDrawing = {
    left, top, width: right - left, height: bottom - top,
    lines: drawn.flatMap(({ color, shapes, dots }) => [
      ...(dots ? [
        { points: dots.flat, color: casing, width: dots.width * CASING * 0.9, dash: null },
        { points: dots.flat, color, width: dots.width * 0.9, dash: [0.1, dots.width * 1.9] as [number, number] },
      ] : []),
      ...shapes.map(({ flat, width }) => ({ points: flat, color: casing, width: width * CASING, dash: null })),
      ...shapes.map(({ flat, width }) => ({ points: flat, color, width, dash: null })),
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

const styles = StyleSheet.create({
  layer: { position: 'absolute', left: 0, top: 0, width: 0, height: 0, transformOrigin: 'top left' },
});
