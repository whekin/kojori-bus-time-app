import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';

import { around, CASING, dotInTile, lineInTile, linkInTile, tileBox } from './line-shapes';
import { SCENE_INK } from './scene-look';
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
  const { casing, lines, onlyLine } = SCENE_INK[look];
  // The trip's first route is drawn last and stays on top where several share a street.
  const drawn = [...routes].sort((a, b) => b.accent - a.accent).flatMap(({ key, accent, road, link }) => {
    const shapes = road ? lineInTile(road, level, box) : [];
    const dots = linkInTile(link, level, box);
    return shapes.length || dots ? [{ key, color: routes.length > 1 || accent ? lines[accent]! : onlyLine, shapes, dots }] : [];
  });
  if (!drawn.length) return null;
  const inside = ({ x, y }: { x: number; y: number }) => x > box.left && x < box.right && y > box.top && y < box.bottom;
  // Once each, however many routes stop there.
  const stops = [...new Map(level < TOP_LEVEL - 1 ? [] : routes.flatMap(route => route.stops).filter(inside).map(stop => [stop.id, stop])).values()]
    .map(stop => ({ id: stop.id, ...dotInTile(stop, level, box) }));
  // Android keeps a drawing in memory at its full size, so it is no bigger than what is on it.
  const { left, top, right, bottom } = around([...drawn.flatMap(({ shapes, dots }) => [...shapes, ...(dots ? [dots] : [])]), ...stops].map(({ reach }) => reach));
  if (right <= left || bottom <= top) return null;
  return (
    <Svg
      width={right - left}
      height={bottom - top}
      viewBox={`${left} ${top} ${right - left} ${bottom - top}`}
      style={[styles.tile, {
        left: tile.column * TILE_DP - TILE_BLEED * DP_PER_PIXEL + left,
        top: tile.row * TILE_DP - TILE_BLEED * DP_PER_PIXEL + top,
      }]}>
      {drawn.map(({ key, color, shapes, dots }) => (
        <G key={key} fill="none" strokeLinecap="round" strokeLinejoin="round">
          {dots ? <Path d={dots.d} stroke={casing} strokeWidth={dots.width * CASING * 0.9} /> : null}
          {dots ? <Path d={dots.d} stroke={color} strokeWidth={dots.width * 0.9} strokeDasharray={[0.1, dots.width * 1.9]} /> : null}
          {shapes.map(({ d, width }) => <Path key={`${d}edge`} d={d} stroke={casing} strokeWidth={width * CASING} />)}
          {shapes.map(({ d, width }) => <Path key={d} d={d} stroke={color} strokeWidth={width} />)}
        </G>
      ))}
      {stops.map(({ id, x, y, r }) => <Circle key={id} cx={x} cy={y} r={r} fill={casing} />)}
    </Svg>
  );
});

const styles = StyleSheet.create({
  layer: { position: 'absolute', left: 0, top: 0, width: 0, height: 0, transformOrigin: 'top left' },
  tile: { position: 'absolute' },
});
