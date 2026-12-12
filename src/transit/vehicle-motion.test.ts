// @ts-nocheck
import { describe, expect, it } from 'bun:test';

import { buildVehicleFix, buildVehicleTrack, driveOn, estimateVehicleEtaMinutes } from './vehicle-motion';

// A straight road north, about 111 m between points, 5.5 km long.
const points = Array.from({ length: 51 }, (_, i) => ({ latitude: 41.6 + i * 0.001, longitude: 44.7 }));
const track = buildVehicleTrack(points, null);
const at = (index, offLon = 0) => buildVehicleFix({ vehicleId: 'a', lat: 41.6 + index * 0.001, lon: 44.7 + offLon, heading: 10 }, track);
const CITY = 25 / 3.6;

describe('a bus between two fixes', () => {
  it('lands on its route, or stays off it when it is far away', () => {
    expect(at(20).onRoute).toBe(true);
    expect(at(20).routeMeters).toBeCloseTo(2224, -1);
    expect(at(20, 0.01)).toMatchObject({ onRoute: false, routeMeters: 0 });
    expect(at(20, 0.01).rawCoordinate.longitude).toBeCloseTo(44.71);
    expect(buildVehicleFix({ vehicleId: 'a', lat: 41.6, lon: 44.7, heading: NaN }, undefined)).toMatchObject({ onRoute: false, heading: null });
  });

  it('starts at the fix and drives on at road speed', () => {
    const fix = at(20);
    expect(driveOn(fix, track, null, 1)).toBe(fix.routeMeters);
    expect(driveOn(fix, track, fix.routeMeters, 1)).toBeCloseTo(fix.routeMeters + CITY, 3);
    // The step follows the time that passed, however often it is asked.
    expect(driveOn(fix, track, fix.routeMeters, 0.25)).toBeCloseTo(fix.routeMeters + CITY / 4, 3);
  });

  it('hurries when it is behind, waits when it is ahead and never turns back', () => {
    const fix = at(20);
    expect(driveOn(fix, track, fix.routeMeters - 100, 1)).toBeGreaterThan(fix.routeMeters - 100 + CITY * 1.5);
    expect(driveOn(fix, track, fix.routeMeters + 60, 1)).toBeLessThan(fix.routeMeters + 60 + CITY);
    expect(driveOn(fix, track, fix.routeMeters + 200, 1)).toBe(fix.routeMeters + 200);
  });

  it('jumps only when the fix is really elsewhere', () => {
    const fix = at(20);
    expect(driveOn(fix, track, fix.routeMeters - 900, 1)).toBe(fix.routeMeters);
  });

  it('waits at the first stop and stops at the last', () => {
    expect(driveOn(at(1), track, at(1).routeMeters, 5)).toBe(at(1).routeMeters);
    expect(driveOn(at(50), track, at(50).routeMeters, 60)).toBe(track.metrics.totalMeters);
  });

  it('estimates minutes only to stops ahead', () => {
    const stop = { id: 's', label: 'S', lat: 41.64, lon: 44.7 };
    expect(estimateVehicleEtaMinutes(at(10), track, stop)).toBe(Math.round((30 * 111.2) / CITY / 60));
    expect(estimateVehicleEtaMinutes(at(45), track, stop)).toBeNull();
    expect(estimateVehicleEtaMinutes(at(10, 0.01), track, stop)).toBeNull();
  });
});
