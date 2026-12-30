import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as Linking from 'expo-linking';
import React, { useEffect, useEffectEvent, useMemo, useState } from 'react';
import { BackHandler, Keyboard, Platform, StyleSheet, Text, View } from 'react-native';

import type { AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useConnection } from '@/hooks/use-connection';
import { useHistoryStep } from '@/hooks/use-history-step';
import { useI18n } from '@/hooks/use-i18n';
import { useLayoutClass, useScreenSize } from '@/hooks/use-layout';
import { useNearBuses } from '@/hooks/use-near-buses';
import { useNearTimes } from '@/hooks/use-near-times';
import { useOnboardingText } from '@/hooks/use-onboarding-text';
import { useWayLine } from '@/hooks/use-way-line';
import { capitalize } from '@/i18n/capitalize';
import { CENTER, everyStop, type CitySign, type CityView } from '@/scene/city-scene';
import { askForPlace, betterPlace, requestNearby, whereAmI, type FoundPlace, type NearbyRequest } from '@/services/ask-place';
import { placeForHint } from '@/services/rider-place';
import { otherWay } from '@/transit/companions';
import { useTransitCopy } from '@/transit/copy';
import { useTransitNow } from '@/transit/hooks';
import { readyKojoriTrips } from '@/transit/legacy';
import { kojoriPatternDirection, type KojoriDirection } from '@/transit/kojori';
import { distanceMeters, type Favorite, type TransitRoute } from '@/transit/model';
import { AROUND_STOP_M, boardNearest, directTo, isLeftOut, leavingAround, leftOutAt, linesTo, type BoardRow } from '@/transit/near-board';
import { rideAt, type NearbyRide } from '@/transit/nearby-ride';
import { boardingOf, type Network, type NetworkStop, type Way } from '@/transit/network';
import type { Destination } from '@/transit/network-search';
import { useNetwork } from '@/transit/use-network';
import { createThemedStyles } from '@/utils/themed-styles';

import { DirectHead, DirectList, FindingList, LinesList, NearHead, NearList, StopsHead, StopsList, useStopLabel } from './lists';
import { MapStage, type Scene } from './map-stage';
import { RideBoard, RideHead, useRideScene } from './ride';
import { FarPage, FirstPage, SearchPage, WayPage } from './pages';

/** What the rider is asked, one thing at a time. */
type Step =
  | { name: 'first' }
  /** What leaves around the rider; without a place the phone is still looking. */
  | { name: 'near' }
  /** What leaves from a stop they pointed at. */
  | { name: 'board'; stop: NetworkStop }
  | { name: 'search'; query: string; refused?: boolean; message?: string }
  | { name: 'way'; route: TransitRoute }
  | { name: 'stop'; way: Way }
  | { name: 'there'; destination: Destination }
  | { name: 'map' }
  /** The phone is looking where the rider is, for what leaves near them. */
  | { name: 'locating'; request: NearbyRequest }
  /** One line at one stop, looked at without a trip. `filter` is what they had typed in the list before it. */
  | { name: 'ride'; ride: NearbyRide; filter: string };
/** Where the rider is among the questions, and where in the city: enough to come back to it. */
export type FinderPlace = { steps: Step[]; found: FoundPlace | null };
/**
 * What the screen shows. The place may put something else in the way of what leaves around it: the map, when the phone
 * knows only the part of town, or a word that this is not Tbilisi.
 */
type Shown = Step | { name: 'rough'; place: FoundPlace['place'] } | { name: 'far' };

/** The trips an answer makes, the one to open first. The ready Kojori trip brings its way back along. */
export type Found = Favorite[];

type Props = {
  /** Where to begin: the first launch, a search for one more trip, the way back of a trip, or a look at what leaves nearby or at one line, which save nothing unasked. */
  start: 'first' | 'search' | { back: Favorite } | { nearby: NearbyRequest } | { ride: NearbyRide };
  /** Takes up where the rider was before they took a trip and thought better of it. */
  resume?: FinderPlace;
  isActive: boolean;
  onFound: (found: Found, at: FinderPlace) => void;
  /** Where the trip is boarded on its way back. */
  onWayBack?: (network: Network, stop: NetworkStop) => void;
  /** Back from the first step. On the first launch there is nothing behind it. */
  onClose?: () => void;
};

export function newTripId() {
  return `trip:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 8)}`;
}

/** Somewhere in the middle of the city, where a line is easiest to recognise. */
const inTheMiddle = ({ lat, lon }: NetworkStop) => lat > 41.68 && lat < 41.722 && lon > 44.762 && lon < 44.828;
const latLon = ({ lat, lon }: NetworkStop) => ({ latitude: lat, longitude: lon });

/**
 * How a trip is found: by what leaves near the rider, by a number, a stop, a place or the map. A row of a departure
 * board holds line, way and stop at once, so one tap on it is a trip. No step says that all is done: Buses does.
 */
export function Finder(props: Props) {
  const network = useNetwork();
  // The only step that cannot begin without the network inside the app.
  const { start } = props;
  const back = useMemo(() => {
    if (typeof start === 'string' || !('back' in start) || !network) return null;
    return otherWay(network.network, start.back);
  }, [network, start]);
  if (typeof start !== 'string' && 'back' in start && !back) return <View style={styles.fill} />;
  const first: Step = typeof start === 'object' && 'nearby' in start ? { name: 'locating', request: start.nearby }
    : typeof start === 'object' && 'ride' in start ? { name: 'ride', ride: start.ride, filter: '' }
    : back ? { name: 'stop', way: back } : start === 'first' ? { name: 'first' } : { name: 'search', query: '' };
  return <Steps {...props} network={network} from={props.resume ?? { steps: [first], found: null }} />;
}

function Steps({ start, from, network, isActive, onFound, onWayBack, onClose }: Props & { from: FinderPlace; network: ReturnType<typeof useNetwork> }) {
  const colors = useAppColors();
  const copy = useTransitCopy();
  const say = useOnboardingText();
  const { t, ttcLocale, resolvedLanguage } = useI18n();
  const stopLabel = useStopLabel();
  const { width } = useScreenSize();
  const wide = useLayoutClass() === 'expanded';
  const now = useTransitNow(isActive);
  const connection = useConnection();

  const [steps, setSteps] = useState(from.steps);
  const [found, setFound] = useState(from.found);
  const [locating, setLocating] = useState(false);
  const [filter, setFilter] = useState('');
  const [raise, setRaise] = useState(0);
  /** Counts the times the map was asked to go to the rider again. */
  const [centered, setCentered] = useState(0);
  /** Asked for from a list that stays there meanwhile. */
  const [lookup, setLookup] = useState<NearbyRequest | null>(null);
  const wayBack = typeof start === 'object' && 'back' in start;
  const browsing = typeof start === 'object' && ('nearby' in start || 'ride' in start);
  const place = found && !found.rough ? found.place : null;
  const step = useMemo((): Shown => {
    const last = steps.at(-1)!;
    if (last.name !== 'near' || !found || !network) return last;
    if (!leavingAround(network.network, found.place).length) return { name: 'far' };
    return found.rough ? { name: 'rough', place: found.place } : last;
  }, [found, network, steps]);

  function turn() {
    // The rider has turned to something else, and an answer about the place is not wanted any more.
    setLookup(null);
    setRaise(0);
  }
  function go(next: Step, { instead = false } = {}) {
    setFilter('');
    turn();
    // A manual choice replaces a pending lookup. Back can never return to an abandoned spinner.
    setSteps(all => [...(instead || all.at(-1)?.name === 'locating' ? all.slice(0, -1) : all), next]);
  }
  function goBack() {
    turn();
    setFilter(step.name === 'ride' ? step.filter : '');
    if (steps.length > 1) setSteps(steps.slice(0, -1));
    else onClose?.();
  }
  const handleBack = useEffectEvent(goBack);
  const leaves = steps.length > 1 || onClose != null;
  useEffect(() => {
    if (!isActive || !leaves) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      handleBack();
      return true;
    });
    return () => subscription.remove();
  }, [isActive, leaves]);
  useHistoryStep(isActive && steps.length > 1, goBack);

  const pending = step.name === 'locating' ? step.request : null;
  const noPlace = `${t('locationUnavailable')}. ${say('typeIt')}`;
  useEffect(() => {
    if (!pending) return;
    let left = false;
    void pending.then(answer => {
      if (left) return;
      setFound(known => betterPlace(known, answer));
      setCentered(count => count + 1);
      setSteps(all => {
        const last = all.at(-1);
        if (last?.name !== 'locating' || last.request !== pending) return all;
        return [...all.slice(0, -1), answer ? { name: 'near' } : { name: 'search', query: '', refused: true, message: noPlace }];
      });
    });
    return () => { left = true; };
  }, [noPlace, pending]);

  const lookedUp = useEffectEvent((answer: FoundPlace | null) => {
    setLookup(null);
    if (answer) {
      setFound(betterPlace(found, answer));
      setCentered(count => count + 1);
    } else if (!found) go({ name: 'search', query: '', refused: true, message: noPlace });
  });
  useEffect(() => {
    if (!lookup) return;
    let left = false;
    void lookup.then(answer => {
      if (!left) lookedUp(answer);
    });
    return () => { left = true; };
  }, [lookup]);

  // Whoever has given their place before is not asked, only served: numbers near them, their nearest stop.
  useEffect(() => {
    let left = false;
    if (browsing) return;
    void placeForHint(4_000, place => {
      if (!left) setFound(known => known ?? (place.accuracy <= 600 ? { place, rough: false } : null));
    });
    return () => { left = true; };
  }, [browsing]);

  const around = useMemo(() => {
    if (!network) return null;
    if (step.name === 'board') return leavingAround(network.network, latLon(step.stop), AROUND_STOP_M);
    return place ? leavingAround(network.network, place) : [];
  }, [network, place, step]);
  const direct = useMemo(() => {
    if (step.name !== 'there' || !network) return null;
    const { destination } = step;
    return place ? { ...directTo(network.network, place, destination, destination.reach), lines: null }
      : { near: true, rows: [], lines: linesTo(network.network, destination, destination.reach) };
  }, [network, place, step]);
  const wayRows = useMemo(() => step.name === 'way' && network && place
    ? network.network.waysOf(step.route.id).flatMap(way => boardNearest(network.network, way, place) ?? []) : [], [network, place, step]);

  const board = step.name === 'near' || step.name === 'board' ? around ?? NO_ROWS : direct?.rows ?? wayRows;
  const times = useNearTimes(board, now, { active: isActive && board.length > 0, onFoot: step.name !== 'board', typed: filter.trim(), browsing });
  const nearBoard = step.name === 'near' || step.name === 'board';
  const near = useNearBuses(nearBoard ? board : NO_ROWS, times.timeOf, times.toldAt, isActive && nearBoard, browsing);
  const preview = useRideScene(step.name === 'ride' ? step.ride : null, isActive, now);
  const ride = direct?.rows[0] ?? null;
  const drawn = step.name === 'stop' ? step.way : ride?.ways[0] ?? direct?.lines?.[0]?.way ?? null;
  const line = useWayLine(drawn, ride && { from: ride.stop, to: ride.off }, isActive);

  function take(ways: Way[], stop: NetworkStop) {
    if (wayBack) {
      onWayBack?.(network!.network, stop);
      return;
    }
    if (browsing) {
      // The list stays under the ride, and so would the keyboard of its field.
      Keyboard.dismiss();
      go({ name: 'ride', ride: rideAt(network!.network, ways[0]!, stop, ttcLocale), filter });
      return;
    }
    save(ways, stop);
  }

  function save(ways: Way[], stop: NetworkStop) {
    const kojori = kojoriPatternDirection({ route: ways[0]!.route, pattern: { patternSuffix: ways[0]!.patternSuffix, headsign: '' } });
    if (kojori) {
      takeKojori(kojori, stop.id);
      return;
    }
    onFound([{ id: newTripId(), title: '', boardings: ways.map(way => boardingOf(way, stop, ttcLocale)), stopId: stop.id }], { steps, found });
  }
  function takeKojori(direction: KojoriDirection, stopId?: string) {
    const trips = readyKojoriTrips(direction, stopId);
    onFound([trips[direction], trips[direction === 'toKojori' ? 'toTbilisi' : 'toKojori']], { steps, found });
  }

  async function showNear() {
    if (locating || lookup || pending) return;
    // A line or a place that has been picked stays; the place only brings its stops nearer.
    const begins = step.name !== 'stop' && step.name !== 'there' && step.name !== 'near';
    if (browsing) {
      // What is there already stays until there is something better.
      if (begins && steps.at(-1)!.name !== 'near') {
        go({ name: 'locating', request: requestNearby() });
        return;
      }
      setLookup(requestNearby());
      return;
    }
    setLocating(true);
    const permission = await askForPlace();
    if (!permission.granted) {
      setLocating(false);
      go({ name: 'search', query: '', refused: true });
      return;
    }
    if (begins) {
      setFound(null);
      if (steps.at(-1)!.name !== 'near') go({ name: 'near' });
    }
    const answer = await whereAmI(permission.rough);
    setLocating(false);
    if (answer) {
      setFound(answer);
      setCentered(count => count + 1);
    } else if (begins) {
      // What the rider has turned to meanwhile stands.
      setSteps(all => all.at(-1)!.name === 'near' ? [...all.slice(0, -1), { name: 'search', query: '', refused: true, message: t('locationUnavailable') }] : all);
    }
  }

  function pickLine(route: TransitRoute) {
    const ways = network?.network.waysOf(route.id) ?? [];
    if (ways.length === 1) go({ name: 'stop', way: ways[0]! });
    else if (ways.length) go({ name: 'way', route });
  }

  const every = useMemo(() => network ? everyStop(network.network) : NO_SIGNS, [network]);
  const metersTo = (stop: NetworkStop) => place ? distanceMeters(place.latitude, place.longitude, stop.lat, stop.lon) : Infinity;
  // TTC may take twenty seconds to say nothing at all. The rows are there before that, and so should the reason be.
  const [slow, setSlow] = useState(false);
  // Under a ride the list asks nothing. Without an answer its note stays, or the list would move on the way back.
  if (slow && !times.waiting && isActive && step.name !== 'ride') setSlow(false);
  useEffect(() => {
    if (!times.waiting) return;
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, [times.waiting]);
  // 380 and 316 have their times inside the app.
  const missing = board.every(({ kojori }) => kojori) ? 'ok' : connection === 'ok' && slow ? 'silent' : connection;

  const riderAt = place ? ([place.longitude, place.latitude] as [number, number]) : null;
  const scene = sceneOf();
  function sceneOf(): Scene {
    const base = { rider: riderAt, signs: NO_SIGNS };
    const me = place && { latitude: place.latitude, longitude: place.longitude };
    switch (step.name) {
      case 'ride':
        return { ...base, ...preview!, signs: [{ stop: step.ride.stop, kind: 'here', rank: 0 }] };
      case 'near':
        return {
          ...base, signs: signsOf(board), line: near.line, drawn: false, vehicles: near.buses, onTapStop: stop => go({ name: 'board', stop }),
          view: { key: `near/${centered}/${me ? 'here' : 'looking'}`, at: me ?? CENTER, zoom: !me ? 0.46 : board.length < FEW_ROWS ? 0.87 : 1.04 },
        };
      case 'board':
        return {
          ...base, signs: signsOf(board, step.stop), line: near.line, drawn: false, vehicles: near.buses,
          onTapStop: stop => { if (stop.id !== step.stop.id) go({ name: 'board', stop }, { instead: true }); },
          view: { key: `board/${step.stop.id}`, at: latLon(step.stop), zoom: 1.04 },
        };
      case 'stop': {
        const middle = step.way.stops.filter(inTheMiddle);
        const view: CityView = me && step.way.stops.some(stop => metersTo(stop) < 2_500)
          ? { key: `stop/${step.way.key}/${centered}`, at: me, zoom: 0.75 }
          : { key: `stop/${step.way.key}`, all: (middle.length > 2 ? middle : step.way.stops).map(latLon) };
        const stops = new Set(step.way.stops.slice(0, -1).filter(stop => !isLeftOut(step.way, stop)));
        return {
          ...base, line, view, onTapStop: stop => take([step.way], stop),
          signs: [...stops].map((stop, index) => ({ stop, kind: 'saved', rank: 1 + (index % 4) })),
        };
      }
      case 'there': {
        const { destination } = step;
        const off = ride?.off ?? direct?.lines?.[0]?.off;
        const goal = off ? latLon(off) : destination;
        const from = ride?.stop ?? null;
        return {
          ...base, line, goal: { ...goal, name: destination.names[resolvedLanguage] },
          signs: from ? [{ stop: from, kind: 'here', rank: 0 }] : NO_SIGNS,
          view: { key: `there/${destination.id}/${from?.id}`, all: [goal, ...(from ? [latLon(from)] : [])] },
        };
      }
      case 'rough': {
        const rough = step.place;
        return {
          ...base, signs: every, area: { latitude: rough.latitude, longitude: rough.longitude, meters: Math.min(Math.max(rough.accuracy, 620), 2_500) },
          view: { key: `rough/${centered}`, at: rough, zoom: 0.58 }, onTapStop: stop => go({ name: 'board', stop }),
        };
      }
      case 'map':
        return { ...base, signs: every, view: { key: `map/${centered}`, at: me ?? CENTER, zoom: 0.58 }, onTapStop: stop => go({ name: 'board', stop }) };
      default:
        return { ...base, view: { key: 'city', at: { latitude: 41.7005, longitude: 44.7885 }, zoom: width > 1_300 ? 0.4 : 0.34 } };
    }
  }

  const search = () => go({ name: 'search', query: '' });
  const header = (title: string, more: { over?: string; search?: boolean } = {}) => ({
    title, over: more.over, onBack: goBack, onSearch: more.search ? search : undefined, onLocate: () => void showNear(), locating: locating || !!lookup || !!pending,
  });
  const maps = ({ latitude, longitude }: Destination) =>
    void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${latitude},${longitude}`)}&travelmode=transit`);

  const stage = ((): Pick<React.ComponentProps<typeof MapStage>, 'header' | 'sheet' | 'tall' | 'page'> => {
    switch (step.name) {
      case 'first':
        return {
          header: null, sheet: null,
          page: <FirstPage connection={connection} busy={locating} now={now} isActive={isActive} onNear={() => void showNear()} onSearch={search} onMap={() => go({ name: 'map' })} onKojori={direction => takeKojori(direction)} />,
        };
      case 'ride': {
        const { ride: selected } = step;
        return {
          header: { title: stopLabel(selected.stop), onBack: goBack },
          tall: 'ride',
          sheet: {
            head: <RideHead ride={selected} meters={place && metersTo(selected.stop)} />,
            body: <RideBoard trip={selected.trip} now={now} active={isActive} connection={connection} onSave={() => save(selected.ways, selected.stop)} />,
          },
        };
      }
      case 'locating':
      case 'near':
      case 'board': {
        const here = step.name === 'board' ? stopLabel(step.stop) : undefined;
        const nearby = browsing ? say('nearbyBuses') : t('startNearYou');
        if (pending || !network || (step.name === 'near' && !place)) {
          return { header: header(nearby, { search: browsing }), sheet: { head: <Line text={say('finding')} strong />, body: <FindingList onType={search} /> } };
        }
        return {
          header: header(here ?? nearby, { search: true }),
          tall: board.length < FEW_ROWS ? 'short' : 'list',
          sheet: {
            head: <NearHead title={say(browsing ? 'nextRides' : 'tapYours')} connection={missing} count={board.length} query={filter} onQuery={setFilter} onFocus={() => setRaise(count => count + 1)} />,
            body: <NearList key={here ?? 'me'} without={step.name === 'board' ? leftOutAt(network.network, step.stop).map(way => boardingOf(way, step.stop, ttcLocale)) : []} rows={board} times={times} here={here} query={filter} onTake={(row: BoardRow) => take(row.ways, row.stop)} onSearch={query => go({ name: 'search', query })} />,
          },
        };
      }
      case 'stop':
        return {
          header: header(wayBack ? say('whereBack') : copy('tripWhereBoard')),
          tall: 'list',
          sheet: {
            head: <StopsHead way={step.way} />,
            body: <StopsList way={step.way} color={colors.route380} metersOf={place && !wayBack ? metersTo : null} onPick={stop => take([step.way], stop)} />,
          },
        };
      case 'there': {
        const { destination } = step;
        return {
          header: header(destination.names[resolvedLanguage], { over: capitalize(t('directionTo')) }),
          tall: 'short',
          sheet: !direct ? { head: null } : {
            head: <DirectHead direct={direct.lines ? direct.lines.length > 0 : direct.near} connection={missing} />,
            body: direct.lines
              ? <LinesList rows={direct.lines} onPick={way => go({ name: 'stop', way })} onMaps={() => maps(destination)} />
              : <DirectList rows={direct.rows} near={direct.near} times={times} onTake={row => take(row.ways, row.stop)} onMaps={() => maps(destination)} />,
          },
        };
      }
      case 'map':
        return { header: header(say('tapYourStop'), { search: true }), tall: 'line', sheet: { head: <Line icon="gesture-tap" text={say('whatLeaves')} /> } };
      case 'rough':
        return { header: header(say('whichStop'), { search: true }), tall: 'line', sheet: { head: <Line icon="map-marker-radius" text={say('onlyArea')} /> } };
      case 'search':
        return {
          header: null, sheet: null,
          page: (
            <SearchPage
              index={network} query={step.query} refused={step.refused ?? false} message={step.message} near={place ? around ?? NO_ROWS : NO_ROWS} showMap={browsing} onBack={goBack}
              onQuery={query => setSteps([...steps.slice(0, -1), { ...step, query }])}
              onLine={pickLine} onStop={stop => go({ name: 'board', stop })} onDestination={destination => go({ name: 'there', destination })} onMap={() => go({ name: 'map' })}
            />
          ),
        };
      case 'way': {
        const ways = network?.network.waysOf(step.route.id) ?? [];
        return {
          header: null, sheet: null,
          page: (
            <WayPage
              route={step.route} ways={ways} connection={connection} times={times} onBack={goBack} rowOf={way => wayRows.find(({ key }) => key === way.key) ?? null}
              onPick={(way, row) => row ? take([way], row.stop) : go({ name: 'stop', way })}
            />
          ),
        };
      }
      case 'far':
        return { header: null, sheet: null, page: <FarPage onBack={goBack} onSearch={search} onMap={() => go({ name: 'map' })} /> };
    }
  })();

  // The first screen is light: the map comes with the first step that needs it, and stays.
  const [mapWanted, setMapWanted] = useState(wide || stage.header != null);
  if (!mapWanted && (wide || stage.header)) setMapWanted(true);
  return (
    <View testID={step.name === 'ride' ? 'nearby-ride' : undefined} style={[styles.fill, { backgroundColor: colors.bg }]}>
      {/* When the button that was pressed is gone, Android's keyboard goes to the first stop of the screen. This one does
          nothing, or a second Enter would open the map's credit in a browser. */}
      {browsing && Platform.OS === 'android' ? <View accessible importantForAccessibility="no" style={styles.landing} /> : null}
      {mapWanted ? <MapStage scene={scene} raise={raise} isActive={isActive && (wide || stage.page == null)} {...stage} /> : stage.page}
    </View>
  );
}

/** One sentence in place of a list. */
function Line({ icon, text, strong = false }: { icon?: 'gesture-tap' | 'map-marker-radius'; text: string; strong?: boolean }) {
  const colors = useAppColors();
  const themed = getStyles(colors);
  return (
    <View accessible accessibilityLiveRegion="polite" style={themed.line}>
      {icon ? <View style={themed.lineIcon}><MaterialCommunityIcons name={icon} size={22} color={colors.text} /></View> : null}
      <Text style={[themed.lineText, strong && themed.lineStrong]}>{text}</Text>
    </View>
  );
}

const SLOW_MS = 7_000;
const FEW_ROWS = 4;
const NO_ROWS: BoardRow[] = [];
const NO_SIGNS: CitySign[] = [];

/** The stops of a board, the one it is about in front. */
function signsOf(rows: BoardRow[], here?: NetworkStop): CitySign[] {
  const stops = [...new Set(rows.map(({ stop }) => stop))].filter(stop => stop !== here);
  return [
    ...(here ? [{ stop: here, kind: 'look', rank: 0 } as const] : []),
    ...stops.map((stop, index): CitySign => ({ stop, kind: 'saved', rank: 1 + Math.min(index, 3) })),
  ];
}

const styles = StyleSheet.create({ fill: { flex: 1 }, landing: { position: 'absolute', left: 0, right: 0, top: 0, height: 1 } });
const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingBottom: 9 },
  lineIcon: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: C.surfaceHigh },
  lineText: { flex: 1, color: C.text, fontSize: 15, lineHeight: 21, fontWeight: '600' },
  lineStrong: { fontSize: 19, lineHeight: 26, fontWeight: '800' },
}));
