// @ts-expect-error Bun provides the test module at runtime.
import { afterEach, describe, expect, it } from 'bun:test';

import file from '@/assets/ttc-network.json';
import catalog from '@/assets/ttc-routes.json';

import { boardedAs, sameLines, takenAgain, wayBackOf } from './companions';
import { setDrivenAgain } from './detours';
import { readStoredFavorites, readyKojoriTrips } from './legacy';
import {
  activeBoardings, boardingKey, patternKey, readFavoritesState, reverseTrip, tripAccentIndex, tripPatterns, tripRouteAccentIndex, tripRoutes, tripStopId, tripStops,
  type Favorite, type TransitRoute,
} from './model';
import { leavesMoreThan, leavingFrom } from './near-board';
import { boardingOf, networkStopInfo, readNetwork, type NetworkFile } from './network';
import { indexNetwork, stopMatches } from './network-search';
import { boardsNear, tripTowards } from './start-hints';
import { exitsOf, exitTripWithStop, rideOf, ridesToShared, rideToShared, unknownRide, waysBetween, withExit } from './trip-exit';
import { tripFromStart, tripWithoutStop } from './trip-stops';
import { addressOf, codeIn, readTrips, writeTrips } from './trip-address';
import { buildFavoritesWidget } from './widget';

const network = readNetwork(file as unknown as NetworkFile, catalog.routes as TransitRoute[]);
const stop = (id: string) => networkStopInfo(network.stopById.get(id)!, 'en');
const numbers = (trip: Favorite) => tripRoutes(trip).map(({ shortName }) => shortName);
const between = (from: string, to: string) => waysBetween(network, from, to)!.ways.map(({ route }) => route.shortName).sort();
const [KOJORI, SHINDISI, ACROSS, FREEDOM, BRIDGE] = ['1:3078', '1:3645', '1:3084', '1:3639', '1:2994'];
/** 380 and 316 to Tbilisi, as they come with the app. */
const ready = () => readyKojoriTrips('toTbilisi', KOJORI).toTbilisi;
const going = (exitId: string, trip = ready()) => withExit(trip, stop(exitId));
const ride = (trip: Favorite, at?: string) => rideOf(network, trip, trip.exit!, 'en', at ? stop(at) : null);
/** The numbers to wait for. */
const told = (trip: Favorite, at?: string) => activeBoardings(ride(trip, at).trip).map(({ route }) => route.shortName);

afterEach(() => setDrivenAgain({}));

describe('the lines from one stop to another', () => {
  it('are all of those that go there, from Shindisi to the city', () => {
    for (const to of [FREEDOM, '1:3894', '1:851']) expect(between(SHINDISI, to)).toEqual(['316', '324', '374', '380', '382']);
  });

  it('are only those that go there, on the way to Kojori', () => {
    expect(between(ACROSS, '1:3436')).toEqual(['316', '380']);
    expect(between(ACROSS, '1:4187')).toEqual(['316']);
  });

  it('never go backwards, from across the street, or from where a line ends', () => {
    expect(between(FREEDOM, SHINDISI)).toEqual([]);
    expect(between(ACROSS, FREEDOM)).toEqual([]);
    expect(between(SHINDISI, SHINDISI)).toEqual([]);
    // Where the 380 to Tbilisi ends, only the one to Kojori begins.
    expect(waysBetween(network, BRIDGE, '1:2856')!.ways.map(({ key }) => key)).toEqual(['1:R97505/0:01']);
  });

  it('leave out a stop their buses do not come to at present, and say so', () => {
    // By its line only the 380 goes to Udzo Street, and since December it does not drive that loop.
    const now = waysBetween(network, ACROSS, '1:4580')!;
    expect([now.ways, now.leftOut.map(({ route }) => route.shortName)]).toEqual([[], ['380']]);
    setDrivenAgain({ 'kojori-loop': { at: Date.now(), past: 0 } });
    expect(between(ACROSS, '1:4580')).toEqual(['380']);
  });

  it('are found from the bridge stop also where the list begins one later', () => {
    expect(between(BRIDGE, '1:3436')).toEqual(['316', '380']);
    const without = { ...network, ways: network.ways.map(way => way.key === '1:R97505/0:01' ? { ...way, stops: way.stops.slice(1) } : way) };
    expect(waysBetween(without, BRIDGE, '1:3436')!.ways.map(({ route }) => route.shortName).sort()).toEqual(['316', '380']);
  });

  it('go by the order of the stops also where a line passes one twice', () => {
    const way = network.ways.find(({ key }) => key === '1:R97505/1:01')!;
    const [a, b, c, d] = way.stops;
    const round = { ...network, ways: [{ ...way, stops: [a!, b!, c!, b!, d!, a!] }] };
    const goes = (from: typeof a, to: typeof a) => waysBetween(round, from!.id, to!.id)!.ways.length === 1;
    expect([goes(a, d), goes(c, b), goes(b, a), goes(b, c)]).toEqual([true, true, true, true]);
    expect([goes(d, b), goes(d, c), goes(a, a)]).toEqual([false, false, false]);
  });

  it('are not made up for a stop that is not in the network', () => {
    expect(waysBetween(network, 'nowhere', FREEDOM)).toBeNull();
    expect(waysBetween(network, SHINDISI, 'nowhere')).toBeNull();
  });
});

describe('a trip with an exit', () => {
  it('is ridden on every line that goes there, from its own stop and from any other', () => {
    const trip = going(FREEDOM);
    expect(told(trip)).toEqual(['380', '316']);
    expect(told(trip, SHINDISI)).toEqual(['380', '316', '324', '374', '382']);
    expect(told(trip, ACROSS)).toEqual([]);
    expect(ride(trip, ACROSS)).toMatchObject({ trouble: 'none', leftOut: [] });
    expect(ride(trip, FREEDOM).trouble).toBe('here');
    // The bus of no other stop passes for one of this.
    expect(activeBoardings(ride(trip, SHINDISI).trip).every(({ stop: { id } }) => id === SHINDISI)).toBe(true);
  });

  it('drops the lines of its own that do not go there', () => {
    const home = (exitId: string) => going(exitId, readyKojoriTrips('toKojori', ACROSS).toKojori);
    expect(told(home('1:3436')).sort()).toEqual(['316', '380']);
    expect(told(home('1:4187'))).toEqual(['316']);
    expect(ride(home('1:4580'))).toMatchObject({ trouble: 'left-out', leftOut: [{ shortName: '380' }] });
    setDrivenAgain({ 'kojori-loop': { at: Date.now(), past: 0 } });
    expect(told(home('1:4580'))).toEqual(['380']);
  });

  it('works in the city as well', () => {
    const way = network.ways.find(({ route, stops }) => route.shortName === '326' && stops.some(({ id }) => id === '1:815'))!;
    const at = way.stops.findIndex(({ id }) => id === '1:815');
    const own: Favorite = { id: 'trip:a', title: 'Work', boardings: [boardingOf(way, way.stops[at]!, 'en')], stopId: '1:815' };
    const exit = way.stops[at + 3]!;
    const lines = told(going(exit.id, own));
    expect(lines[0]).toBe('326');
    expect(lines.length).toBeGreaterThan(1);
    expect([...lines].sort()).toEqual(between('1:815', exit.id));
    // Each of them calls there after the boarding stop; the other lines of the stop are none of the rider's business.
    const all = leavingFrom(network, '1:815')!;
    expect(all.rows.flatMap(({ ways }) => ways).length).toBeGreaterThan(lines.length);
    expect(leavesMoreThan(all, ride(going(exit.id, own)).trip)).toBe(true);
  });

  it('keeps its lines, stops, name, colours and way back', () => {
    const saved = ready();
    const back = readyKojoriTrips().toKojori;
    const trip = going(FREEDOM, saved);
    ride(trip, SHINDISI);
    expect(trip.boardings).toBe(saved.boardings);
    expect(tripStopId(trip)).toBe(tripStopId(saved));
    expect(reverseTrip(trip, [trip, back])).toBe(back);
    expect(reverseTrip(back, [trip, back])).toBe(trip);
    expect(wayBackOf(network, trip, network.stopById.get(BRIDGE)!, 'en', 'x').exit).toBeUndefined();
    expect(withExit(trip, null)).toEqual(saved);
    const { trip: ridden } = ride(trip, SHINDISI);
    expect(tripAccentIndex(ridden)).toBe(tripAccentIndex(saved));
    for (const route of tripRoutes(saved)) expect(tripRouteAccentIndex(route, ridden)).toBe(tripRouteAccentIndex(route, saved));
  });

  it('has a map also where no line goes to the exit', () => {
    const trip = going(ACROSS);
    const { drawn, trip: ridden } = ride(trip);
    expect(activeBoardings(ridden)).toEqual([]);
    expect([tripStopId(ridden), numbers(drawn)]).toEqual([KOJORI, ['380', '316']]);
    expect(ride(going(FREEDOM), SHINDISI).drawn.stopId).toBe(KOJORI);
    expect(numbers(ride(going(FREEDOM), SHINDISI).drawn)).toEqual(['380', '316', '324', '374', '382']);
  });

  it('draws only some of thirty lines and waits for all of them', () => {
    const [from, to] = ['1:4268', '1:2155'];
    const own = network.ways.find(({ stops }) => stops.findIndex(({ id }) => id === from) >= 0 && stops.findIndex(({ id }) => id === to) > stops.findIndex(({ id }) => id === from))!;
    const trip = going(to, { id: 'a', title: '', boardings: [boardingOf(own, network.stopById.get(from)!, 'en')] });
    expect(activeBoardings(ride(trip).trip).length).toBeGreaterThan(20);
    expect(tripPatterns(ride(trip).drawn).length).toBe(8);
    expect(patternKey(ride(trip).drawn.boardings[0]!)).toBe(own.key);
  });

  it('says that nobody knows for a stop TTC does not have, and before the lines are read', () => {
    expect(ride({ ...ready(), exit: { id: '1:0', label: 'Gone' } }).trouble).toBe('unknown');
    expect(told({ ...ready(), exit: { id: '1:0', label: 'Gone' } })).toEqual([]);
    const { trip, trouble } = unknownRide(going(FREEDOM), stop(SHINDISI));
    expect([trouble, activeBoardings(trip), tripStopId(trip)]).toEqual(['unknown', [], SHINDISI]);
  });
});

describe('the ready trip without an exit', () => {
  const home = (stopId: string) => readyKojoriTrips('toKojori', stopId).toKojori;
  const city = (stopId: string) => readyKojoriTrips('toTbilisi', stopId).toTbilisi;
  /** As `useStopBoard` has it: the trip as it always was where there is nothing to add. */
  const waited = (trip: Favorite, at?: string) => {
    const { trip: ridden } = rideToShared(network, trip, 'en', at ? stop(at) : null) ?? { trip };
    return activeBoardings({ ...ridden, stopId: at ?? tripStopId(trip) }).map(({ route }) => route.shortName);
  };
  const extra = (trip: Favorite, at?: string) => rideToShared(network, trip, 'en', at ? stop(at) : null);

  it('has every bus that goes as far as 380 and 316 go together', () => {
    expect(waited(city(SHINDISI))).toEqual(['380', '316', '324', '374', '382']);
    expect(waited(city(SHINDISI)).sort()).toEqual(between(SHINDISI, BRIDGE));
    expect(waited(city(FREEDOM)).sort()).toEqual(between(FREEDOM, BRIDGE));
    // The network inside the app says where that is; it is not written down anywhere else.
    expect(between(KOJORI, BRIDGE)).toEqual(['316', '380']);
    for (const from of [ACROSS, BRIDGE]) expect(between(from, '1:3643')).toEqual(['316', '380']);
  });

  it('keeps the long loop out of the one-stop ride to the bridge but on the full board', () => {
    const street = '1:851';
    const direct = ['380', '316', '324', '374', '382'];
    expect(waited(city(street))).toEqual(direct);
    expect(waited(city(KOJORI), street)).toEqual(direct);
    expect(numbers(extra(city(street))!.drawn)).not.toContain('562');
    expect(leavingFrom(network, street)!.rows.flatMap(row => row.ways.map(way => way.route.shortName))).toContain('562');
    expect(told(going(BRIDGE, city(street)))).toContain('562');
  });

  it('adds nothing where only its own lines go that far, and is then the very same trip', () => {
    for (const trip of [city(KOJORI), home(ACROSS), home(BRIDGE), home('1:3643')]) {
      expect(extra(trip)).toBeNull();
      expect(waited(trip)).toEqual(['380', '316']);
    }
    // 374 and 382 leave from across Shindisi too, and turn round long before Kojori.
    expect(leavesMoreThan(leavingFrom(network, ACROSS)!, home(ACROSS))).toBe(true);
    expect(leavesMoreThan(leavingFrom(network, SHINDISI)!, extra(city(SHINDISI))!.trip)).toBe(false);
  });

  it('is as it was past that stop, at it and on a branch', () => {
    for (const at of ['1:3643', '1:4187', '1:2475', '1:4186', '1:4580']) expect(extra(home(ACROSS), at)).toBeNull();
    for (const at of [BRIDGE, '1:2475', '1:2856', '1:4580']) expect(extra(city(KOJORI), at)).toBeNull();
  });

  it('goes by the stop that is looked at, wherever it is boarded', () => {
    const trip = city(KOJORI);
    expect(waited(trip, SHINDISI)).toEqual(['380', '316', '324', '374', '382']);
    // Of Tsavkisi only the 324 comes by.
    expect(waited(trip, '1:4564')).toEqual(['324']);
    const { trip: ridden, drawn } = extra(trip, SHINDISI)!;
    expect(tripStopId(ridden)).toBe(KOJORI);
    expect(activeBoardings(ridden)).toEqual(activeBoardings(trip));
    expect([tripStopId(drawn), numbers(drawn)]).toEqual([KOJORI, ['380', '316', '324', '374', '382']]);
    expect(ridden.boardings.filter(({ stop: { id } }) => id === SHINDISI)).toHaveLength(5);
  });

  it('never loses a line of its own, at any stop of either way', () => {
    for (const trip of [city(KOJORI), home(BRIDGE)]) {
      const lines = tripPatterns(trip).map(line => network.ways.find(({ key }) => key === patternKey(line))!);
      for (const { id } of new Set(lines.flatMap(({ stops }) => stops))) {
        const ridden = extra(trip, id)?.trip;
        if (!ridden) continue;
        const own = lines.filter(({ stops }) => stops.some(item => item.id === id)).map(({ key }) => key);
        const here = ridden.boardings.filter(({ stop: at }) => at.id === id).map(patternKey);
        expect(here.slice(0, own.length)).toEqual(own);
        expect(new Set(here).size).toBe(here.length);
        // Those with its own stops by number, see `stopAdditions`.
        expect(tripPatterns(ridden).slice(0, 2).map(patternKey)).toEqual(tripPatterns(trip).map(patternKey));
      }
    }
  });

  it('gives way to a stop somebody has chosen, and is there again without it', () => {
    const chosen = going('1:4187', home(ACROSS));
    expect(ridesToShared(chosen)).toBe(false);
    expect(extra(chosen)).toBeNull();
    expect(told(chosen)).toEqual(['316']);
    const trip = city(SHINDISI);
    expect(extra(going('1:3079', trip))).toBeNull();
    expect(waited(withExit(going(FREEDOM, trip), null))).toEqual(waited(trip));
  });

  it('chooses nothing for the rider and changes nothing that is saved', () => {
    const trip = city(SHINDISI), before = JSON.stringify(trip);
    const { trip: ridden, drawn } = extra(trip)!;
    expect([ridden.exit, drawn.exit, ridden.own]).toEqual([undefined, undefined, trip.boardings]);
    expect(JSON.stringify(trip)).toBe(before);
    expect(tripAccentIndex(ridden)).toBe(tripAccentIndex(trip));
    for (const route of tripRoutes(trip)) expect(tripRouteAccentIndex(route, ridden)).toBe(tripRouteAccentIndex(route, trip));
    expect(writeTrips([trip])).toBe('tbilisi.3645');
    expect(reverseTrip(trip, [trip, home(BRIDGE)])!.id).toBe(home(BRIDGE).id);
  });

  it('is only the ready one with its two lines, whatever it is called', () => {
    const trip = city(SHINDISI);
    expect(ridesToShared({ ...trip, title: 'Work' })).toBe(true);
    const one = trip.boardings.filter(({ route }) => route.shortName === '316');
    const way = network.ways.find(({ key }) => key.startsWith('1:R98438/') && network.stopById.get(SHINDISI)!.routeIds.includes('1:R98438') && key.endsWith('1:01'))!;
    const more = [...trip.boardings, boardingOf(way, network.stopById.get(SHINDISI)!, 'en')];
    for (const other of [{ ...trip, id: 'trip:a' }, { ...trip, boardings: one }, { ...trip, boardings: more }, { ...trip, id: home(BRIDGE).id }]) {
      expect(extra(other)).toBeNull();
    }
  });

  it('makes nothing up without the lines or the stop that they share', () => {
    const only = (keep: (key: string) => boolean) => ({ ...network, ways: network.ways.filter(({ key }) => keep(key)) });
    for (const known of [only(key => key !== '1:R97505/1:01'), only(() => false)]) expect(rideToShared(known, city(SHINDISI), 'en')).toBeNull();
    expect(extra({ ...city(SHINDISI), boardings: city(SHINDISI).boardings.map(line => ({ ...line, stop: { id: '1:0', label: 'Gone' } })), stopId: '1:0' })).toBeNull();
    // Without the bridge in the lists they share the stop before it, and one more line goes there.
    const shorter = { ...network, ways: network.ways.map(way => ({ ...way, stops: way.stops.filter(({ id }) => id !== BRIDGE) })) };
    expect(activeBoardings(rideToShared(shorter, city(FREEDOM), 'en')!.trip).map(({ route }) => route.shortName).sort())
      .toEqual(waysBetween(shorter, FREEDOM, '1:851')!.ways.map(({ route }) => route.shortName).sort());
  });
});

describe('boarding at another stop', () => {
  it('adds the lines of the trip that call there, whatever else goes to the exit', () => {
    const joined = exitTripWithStop(network, going(FREEDOM), stop(FREEDOM), stop(SHINDISI))!;
    expect(numbers(joined)).toEqual(['380', '316']);
    expect(joined.boardings.filter(({ stop: { id } }) => id === SHINDISI)).toHaveLength(2);
    expect(joined.exitFrom).toBeUndefined();
  });

  it('keeps a stop where only other lines go to the exit, without making them the trip\'s', () => {
    // 324 comes from Tsavkisi, where neither the 380 nor the 316 goes.
    const [trip, back] = [going(FREEDOM), readyKojoriTrips().toKojori];
    const joined = { ...exitTripWithStop(network, trip, trip.exit!, stop('1:4564'))!, stopId: '1:4564' };
    expect(joined.boardings).toBe(trip.boardings);
    expect(tripStopId(joined)).toBe('1:4564');
    expect(told(joined)).toEqual(['324']);
    expect(reverseTrip(joined, [joined, back])).toBe(back);
    // It survives a restart, waits while there is no exit, and is there again with one.
    const [read] = readFavoritesState(JSON.parse(JSON.stringify({ version: 2, favorites: [joined], selectedId: null })))!.favorites;
    expect(read).toEqual(joined);
    const cleared = withExit(read!, null);
    expect(tripStopId(cleared)).toBe(KOJORI);
    expect(tripStops(cleared).some(({ id }) => id === '1:4564')).toBe(false);
    expect(activeBoardings(cleared).length).toBeGreaterThan(0);
    expect(tripStopId(withExit(cleared, stop(FREEDOM)))).toBe('1:4564');
    expect(tripWithoutStop(joined, '1:4564')!.exitFrom).toBeUndefined();
    expect(tripStopId(tripWithoutStop(joined, '1:4564')!)).toBe(KOJORI);
    const near = { latitude: read!.exitFrom![0]!.lat!, longitude: read!.exitFrom![0]!.lon!, timestamp: 0, accuracy: 5 };
    expect(boardsNear(read!, near, 0)).toBe(true);
  });

  it('is not offered where nothing goes to the exit', () => {
    expect(exitTripWithStop(network, going(FREEDOM), stop(FREEDOM), stop('1:815'))).toBeNull();
  });
});

describe('the choice of an exit', () => {
  const exits = exitsOf(network, ready());
  it('has every stop one can ride to and no other', () => {
    expect(exits.length).toBeGreaterThan(20);
    for (const { stop: { id }, ways } of exits) expect(ways.map(({ route }) => route.shortName).sort()).toEqual(between(KOJORI, id));
    const ids = new Set(exits.map(({ stop: { id } }) => id));
    expect([ids.has(FREEDOM), ids.has('1:3894'), ids.has(KOJORI), ids.has(ACROSS)]).toEqual([true, true, false, false]);
    for (const { id } of network.stops) if (!ids.has(id)) expect(between(KOJORI, id)).toEqual([]);
  });

  it('begins along the trip and tells the platforms of one name apart', () => {
    expect(exits[0]!.stop.id).toBe('1:3782');
    const index = indexNetwork(network);
    const found = (typed: string) => exits.filter(({ stop: item }) => stopMatches(index, item, typed)).map(({ stop: { id } }) => id);
    for (const typed of ['Freedom', 'Свобод', 'თავისუფლ']) expect(found(typed)).toEqual([FREEDOM, '1:3894']);
    expect(found('3894')).toEqual(['1:3894']);
    expect(found('#3639')).toEqual([FREEDOM]);
    expect(found('')).toHaveLength(exits.length);
  });
});

describe('what is kept', () => {
  const stored = (favorite: unknown) => readStoredFavorites(JSON.stringify({ version: 2, favorites: [favorite], selectedId: null }), { usedBefore: true });

  it('is the exit too, and trips from before stay as they were', () => {
    const trip = going(FREEDOM);
    expect(stored(trip)).toMatchObject({ kind: 'saved', state: { favorites: [trip] }, backup: null });
    const before = stored(ready());
    expect(before).toMatchObject({ kind: 'saved', state: { favorites: [ready()] } });
    expect(JSON.stringify(before)).not.toContain('exit');
  });

  it('loses only an exit nobody can read, not the trip', () => {
    for (const exit of [null, 7, {}, { id: '' }, { id: '1:1', label: 5 }, { id: '1:1', label: '', lat: 900 }]) {
      const read = stored({ ...ready(), exit, exitFrom: [exit] });
      expect(read).toMatchObject({ kind: 'saved', backup: null, state: { favorites: [{ boardings: ready().boardings }] } });
      expect(JSON.stringify(read)).not.toContain('exit');
    }
  });

  it('is never what was made of a trip to look at', () => {
    const [read] = readFavoritesState({ version: 2, favorites: [{ ...going(FREEDOM), own: ready().boardings }], selectedId: null })!.favorites;
    expect(read).not.toHaveProperty('own');
  });

  it('tells apart trips with the same lines and other exits', () => {
    const city = { ...ready(), id: 'trip:x' };
    const [one, other] = [going(FREEDOM, city), going('1:851', { ...city, id: 'trip:y' })];
    expect(sameLines({ ...city, id: 'new' }, [one])).toBeUndefined();
    expect(sameLines({ ...other, id: 'new' }, [one, other])).toBe(other);
    expect(sameLines({ ...city, id: 'new' }, [one, city])).toBe(city);
    expect(boardedAs(one, readyKojoriTrips('toTbilisi', SHINDISI).toTbilisi).exit).toEqual(one.exit);
  });

  it('goes along to the Home Screen, in the part of the address no server sees', () => {
    const way = network.ways.find(({ route }) => route.shortName === '324')!;
    const own: Favorite = { id: 'a', title: '', boardings: [boardingOf(way, way.stops[2]!, 'en')], exit: networkStopInfo(way.stops[6]!, 'en') };
    const url = new URL(addressOf('https://gzaap.whekin.dev/app/', [going(FREEDOM), own, ready()]));
    expect([url.pathname, url.search]).toEqual(['/app/', '']);
    const [kojori, city, plain] = readTrips(codeIn(url)!, network, 'en', () => 'new');
    expect([kojori!.exit!.id, city!.exit!.id, plain!.exit]).toEqual([FREEDOM, way.stops[6]!.id, undefined]);
    expect(city!.boardings.map(boardingKey)).toEqual(own.boardings.map(boardingKey));
    expect(readTrips('tbilisi.3078.to*nowhere', network, 'en', () => 'new')[0]!.exit).toBeUndefined();
  });
});

describe('a trip with an exit that is brought to where it is already', () => {
  const read = (code: string) => readTrips(code, network, 'en', () => 'new');
  /** Named by the rider, with a stop fewer than the ready one has. */
  const mine = (): Favorite => ({ ...ready(), title: 'Work', boardings: ready().boardings.filter(({ stop: { id } }) => id !== '1:2139') });
  const FAR = '1:851';

  it('takes over the exit and the stop, and keeps the name, the lines and the stops', () => {
    const [brought] = read('tbilisi.3639.to*851');
    for (const saved of [mine(), going(FREEDOM, mine()), going(FAR, mine())]) {
      expect(sameLines(brought!, [saved])).toBe(saved);
      const taken = takenAgain(saved, brought!, true);
      expect([taken.id, taken.title, taken.exit!.id, tripStopId(taken)]).toEqual([saved.id, 'Work', FAR, FREEDOM]);
      expect(taken.boardings.slice(0, saved.boardings.length)).toEqual(saved.boardings);
      expect(taken.boardings.slice(saved.boardings.length).map(({ route, stop: { id } }) => `${route.shortName} ${id}`)).toEqual([`380 ${FREEDOM}`, `316 ${FREEDOM}`]);
      expect(taken).not.toHaveProperty('exitFrom');
      expect(told(taken).length).toBeGreaterThan(0);
      expect(readFavoritesState({ version: 2, favorites: [taken], selectedId: null })!.favorites[0]).toEqual(taken);
      // Brought once more it adds nothing.
      expect(takenAgain(taken, brought!, true)).toEqual(taken);
      expect(takenAgain(taken, brought!, true).boardings).toBe(taken.boardings);
    }
  });

  it('keeps an exit of its own when none was brought', () => {
    const saved = { ...going(FAR, mine()), stopId: '1:3782' };
    const taken = takenAgain(saved, read('tbilisi.3078')[0]!, true);
    expect(taken).toEqual({ ...saved, stopId: KOJORI });
    expect(taken.boardings).toBe(saved.boardings);
    // The same where the two have no stop in common.
    const apart = { ...saved, boardings: readyKojoriTrips('toTbilisi', SHINDISI).toTbilisi.boardings.filter(({ stop: { id } }) => id === SHINDISI) };
    expect(takenAgain(apart, read('tbilisi.3078')[0]!, true)).toMatchObject({ exit: saved.exit, stopId: KOJORI });
  });

  it('changes the way back only by an exit of its own', () => {
    const home = going('1:3436', { ...readyKojoriTrips('toKojori', ACROSS).toKojori, title: 'Home' });
    const [there, plain] = read('tbilisi.3639.to*851~kojori.2994');
    expect(there!.exit!.id).toBe(FAR);
    expect(takenAgain(home, plain!, false)).toBe(home);
    expect(takenAgain(home, read('kojori.2994.to*3436')[0]!, false)).toBe(home);
    const taken = takenAgain(home, read('kojori.2994.to*4187')[0]!, false);
    expect([taken.title, taken.exit!.id, tripStopId(taken), told(taken)]).toEqual(['Home', '1:4187', BRIDGE, ['316']]);
    expect(tripStops(taken).some(({ id }) => id === ACROSS)).toBe(true);
    const back = takenAgain(mine(), there!, true);
    expect(reverseTrip(back, [back, taken])).toBe(taken);
  });

  it('adds no line the rider does not have', () => {
    const one = { ...mine(), boardings: mine().boardings.filter(({ route }) => route.shortName === '316') };
    const taken = takenAgain(one, read('tbilisi.3639.to*851')[0]!, true);
    expect([numbers(taken), tripStopId(taken)]).toEqual([['316'], FREEDOM]);
  });

  it('is boarded where only other lines go from', () => {
    const sent = { ...exitTripWithStop(network, going(FREEDOM), stop(FREEDOM), stop('1:4564'))!, stopId: '1:4564' };
    expect(writeTrips([sent])).toBe('tbilisi.3078.to*3639.from*4564');
    const [brought] = read(writeTrips([sent]));
    expect([tripStopId(brought!), told(brought!), numbers(brought!)]).toEqual(['1:4564', ['324'], ['380', '316']]);
    expect(writeTrips([brought!])).toBe(writeTrips([sent]));
    const saved = mine();
    const taken = takenAgain(saved, brought!, true);
    expect(taken.boardings).toBe(saved.boardings);
    expect([tripStopId(taken), taken.exitFrom!.map(({ id }) => id), told(taken)]).toEqual(['1:4564', ['1:4564'], ['324']]);
    expect(takenAgain(taken, brought!, true)).toEqual(taken);
    // A stop of its own is not said twice, and one that TTC does not have, or without an exit, is left out.
    expect(writeTrips([going(FREEDOM)])).toBe('tbilisi.3078.to*3639');
    for (const code of ['tbilisi.3078.to*3639.from*nowhere', 'tbilisi.3078.from*4564', 'tbilisi.3078.to*3639.from*3078']) {
      const [trip] = read(code);
      expect([tripStopId(trip!), trip!.exitFrom]).toEqual([KOJORI, undefined]);
    }
    // The same for a trip of the rider's own.
    const way = network.ways.find(({ key }) => key === '1:R97505/1:01')!;
    const city = { id: 'a', title: '', boardings: [boardingOf(way, network.stopById.get(KOJORI)!, 'en')], exit: stop(FREEDOM), exitFrom: [stop('1:4564')], stopId: '1:4564' };
    expect(tripStopId(read(writeTrips([city]))[0]!)).toBe('1:4564');
  });
});

describe('the start of a trip with an exit', () => {
  const stopsOf = (trip: Favorite) => tripPatterns(trip).map(boarding => network.ways.find(({ key }) => key === patternKey(boarding))?.stops.map(({ id }) => stop(id)));
  const home = readyKojoriTrips().toKojori;
  /** Also saved at Freedom Square, where the ride to Tbilisi is nearly over, and boarded there. */
  const late = (exitId: string | null) => {
    const joined = exitTripWithStop(network, going('1:851'), stop('1:851'), stop(FREEDOM))!;
    return { ...withExit(joined, exitId ? stop(exitId) : null), stopId: FREEDOM };
  };
  const start = (trip: Favorite) => tripFromStart(trip, home, stopsOf);

  it('is the chosen stop also near the end, with the buses that Buses has', () => {
    const trip = late('1:851');
    expect(tripStopId(start(trip))).toBe(FREEDOM);
    expect(told(start(trip))).toEqual(told(trip));
    expect(told(trip).length).toBeGreaterThan(0);
    // Whoever is at the other end of the trip is still at its start.
    const { lat, lon } = stop(KOJORI);
    const towards = tripTowards([start(trip), tripFromStart(home, trip, stopsOf)], { latitude: lat!, longitude: lon!, timestamp: 0, accuracy: 5 }, 0);
    expect([towards!.id, tripStopId(towards!)]).toEqual([trip.id, FREEDOM]);
  });

  it('promises no bus from another stop where none goes from the chosen one', () => {
    for (const exitId of [SHINDISI, FREEDOM]) {
      const trip = start(late(exitId));
      expect([tripStopId(trip), told(trip)]).toEqual([FREEDOM, []]);
    }
  });

  it('is as it was without an exit, on either way', () => {
    expect(tripStopId(start(late(null)))).toBe(KOJORI);
    // An exit of the way back does not take the stops of this one away.
    const back = { ...home, boardings: [...home.boardings, ...readyKojoriTrips('toKojori', '1:3436').toKojori.boardings], stopId: '1:3436' };
    for (const trip of [ready(), readyKojoriTrips('toTbilisi', SHINDISI).toTbilisi, late(null)]) {
      expect(tripFromStart(trip, withExit(back, stop('1:4187')), stopsOf)).toEqual(tripFromStart(trip, back, stopsOf));
    }
  });
});

describe('the widget of a trip with an exit', () => {
  const palette = { dark: { text: ['0', '1', '2', '3'], fills: ['0', '1', '2', '3'] }, light: { text: ['0', '1', '2', '3'], fills: ['0', '1', '2', '3'] } };
  const widget = (trip: Favorite) => {
    const { trip: ridden, trouble } = ride(trip);
    return buildFavoritesWidget([{ ...ridden, boardings: activeBoardings(ridden), trouble }], new Map(), 'en', palette).directions[trip.id]!;
  };

  it('has every line that goes there under the name of the trip', () => {
    expect(widget({ ...going(FREEDOM), boardings: readyKojoriTrips('toTbilisi', SHINDISI).toTbilisi.boardings, stopId: SHINDISI })).toMatchObject({
      title: 'Tbilisi', stopId: SHINDISI, routeNumbers: '380 + 316 + 324 + 374 + 382', stopLabel: expect.stringContaining(' → '),
    });
  });

  it('of the ready trip has the lines that Buses has, and names no stop to get off at', () => {
    // The widget is at the start of the trip while Buses is at the other end, see WidgetSync.
    const stopsOf = (item: Favorite) => tripPatterns(item).map(line => network.ways.find(({ key }) => key === patternKey(line))?.stops.map(({ id }) => stop(id)));
    const lines = [SHINDISI, FREEDOM].flatMap(id => readyKojoriTrips('toTbilisi', id).toTbilisi.boardings.filter(line => line.stop.id === id));
    const saved = { ...ready(), boardings: lines, stopId: FREEDOM };
    const start = tripFromStart(saved, readyKojoriTrips().toKojori, stopsOf);
    const { trip } = rideToShared(network, { ...saved, stopId: tripStopId(start) }, 'en')!;
    const made = buildFavoritesWidget([{ ...trip, boardings: activeBoardings(trip), trouble: null }], new Map(), 'en', palette).directions[trip.id]!;
    expect(made).toMatchObject({ title: 'Tbilisi', stopId: SHINDISI, routeNumbers: '380 + 316 + 324 + 374 + 382' });
    expect(made.stopLabel).not.toContain('→');
  });

  it('says that nothing goes there, and stays at its stop', () => {
    expect(widget(going(ACROSS))).toMatchObject({ title: 'Tbilisi', stopId: KOJORI, status: 'empty', periodGroups: [], message: expect.stringContaining('No direct buses') });
    expect(widget({ ...ready(), exit: { id: '1:0', label: 'Gone' } }).message).toContain('can’t tell');
  });
});
