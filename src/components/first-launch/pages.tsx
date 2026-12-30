import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useDeferredValue, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BrandMark } from '@/components/brand-mark';
import { Heading } from '@/components/heading';
import { StartLandscape } from '@/components/start-landscape';
import { alpha, TripFonts, type AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import type { Connection } from '@/hooks/use-connection';
import { useI18n } from '@/hooks/use-i18n';
import { useNotServed } from '@/hooks/use-not-served';
import { PANEL_WIDTH, useLayoutClass } from '@/hooks/use-layout';
import type { useNearTimes } from '@/hooks/use-near-times';
import { useOnboardingText } from '@/hooks/use-onboarding-text';
import { capitalize } from '@/i18n/capitalize';
import type { ResolvedLanguage } from '@/i18n/languages';
import { placeName } from '@/i18n/stop-names';
import { DESTINATIONS } from '@/scene/destinations';
import { TripPostcard } from '@/scene/trip-postcard';
import { useTransitCopy } from '@/transit/copy';
import { INITIAL_ROUTES } from '@/transit/data';
import { useFavoriteDepartures } from '@/transit/hooks';
import { KOJORI_TRIP_IDS, readyKojoriTrips } from '@/transit/legacy';
import { isPlainBus, transitDate, transitTime, type Favorite, type TransitRoute } from '@/transit/model';
import { compareRoutes, type BoardRow } from '@/transit/near-board';
import { networkStopInfo, type NetworkStop, type Way } from '@/transit/network';
import { searchNetwork, type Destination, type NetworkIndex } from '@/transit/network-search';
import { riderCountdown, riderPhase } from '@/transit/our-times';
import { RouteTag, transitModeIcon } from '@/transit/ui';
import { createThemedStyles } from '@/utils/themed-styles';

import { useStopLabel, useWayLabel } from './lists';
import { Chip, FieldButton, LineTag, LinkButton, MissingNote, Row, RowMinutes, Rows, SearchInput, SectionTitle, Tappable, useMinutes, useRowSource, useScrolls, useWalk, type IconName } from './pieces';

/** As wide as a phone, also on a tablet. */
const COLUMN = 560;

/** A word that would break in the middle on a narrow phone, in Georgian above all. */
const LONG_WORD = /\S{12}/;

/** On a wide screen the pages stand in a panel beside the map, and so do their hills. */
function Landscape() {
  return <StartLandscape within={useLayoutClass() === 'expanded' ? PANEL_WIDTH : undefined} />;
}

/** A page over the map: an arrow back and what follows. */
function Page({ onBack, title, note, land = false, children }: {
  onBack: () => void;
  title?: string;
  note?: string;
  land?: boolean;
  children: React.ReactNode;
}) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const insets = useSafeAreaInsets();
  const copy = useTransitCopy();
  const scrolls = useScrolls();
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.page}>
      {land ? <Landscape /> : null}
      <ScrollView
        scrollEnabled={scrolls}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.column, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 32 }]}>
        <Tappable accessibilityRole="button" accessibilityLabel={copy('back')} onPress={onBack} hitSlop={8} testID="finder-back" style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
          <MaterialCommunityIcons name="arrow-left" size={23} color={colors.text} />
        </Tappable>
        {title ? <Heading accessibilityRole="header" style={[styles.title, LONG_WORD.test(title) && styles.longTitle]} maxFontSizeMultiplier={1.25}>{title}</Heading> : null}
        {note ? <Text style={styles.note}>{note}</Text> : null}
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const LANGUAGES: { id: ResolvedLanguage; short: string }[] = [{ id: 'en', short: 'EN' }, { id: 'ru', short: 'RU' }, { id: 'ka', short: 'ქარ' }];

/** One question, and the ready trip for those the app was made for. Light and still: no map, nothing to wait for. */
export function FirstPage({ connection, busy, now, isActive, onNear, onSearch, onMap, onKojori }: {
  connection: Connection;
  /** The phone is asking about the place. */
  busy: boolean;
  now: number;
  isActive: boolean;
  onNear: () => void;
  onSearch: () => void;
  onMap: () => void;
  onKojori: (direction: keyof typeof KOJORI_TRIP_IDS) => void;
}) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const insets = useSafeAreaInsets();
  const copy = useTransitCopy();
  const say = useOnboardingText();
  const { resolvedLanguage, setLanguage } = useI18n();
  const language = LANGUAGES.findIndex(({ id }) => id === resolvedLanguage);
  return (
    <View style={styles.page}>
      <Landscape />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.column, { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 24 }]}>
        <View style={styles.top}>
          <BrandMark size={36} />
          <Text style={styles.brand} numberOfLines={1} maxFontSizeMultiplier={1.3}>Gzaap</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${copy('language')}: ${LANGUAGES[language]!.short}`}
            onPress={() => setLanguage(LANGUAGES[(language + 1) % LANGUAGES.length]!.id)}
            testID="first-language"
            style={({ pressed }) => [styles.language, pressed && styles.pressed]}>
            <MaterialCommunityIcons name="web" size={18} color={colors.textDim} />
            <Text style={styles.languageText} maxFontSizeMultiplier={1.3}>{LANGUAGES[language]!.short}</Text>
          </Pressable>
        </View>
        <Heading accessibilityRole="header" style={styles.title} maxFontSizeMultiplier={1.25}>{say('firstTitle')}</Heading>
        <Text style={styles.note}>{say('firstNote')}</Text>
        <MissingNote connection={connection} style={styles.missing} />
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ busy }}
          disabled={busy}
          onPress={onNear}
          testID="show-near"
          style={({ pressed }) => [styles.primary, (pressed || busy) && styles.pressedMain]}>
          <MaterialCommunityIcons name="crosshairs-gps" size={22} color={colors.bg} />
          <Text style={styles.primaryText}>{say('showNear')}</Text>
        </Pressable>
        <Text style={styles.why}>{say(Platform.OS === 'web' ? 'whyBrowser' : 'whyPhone')}</Text>
        <FieldButton onPress={onSearch} />
        <KojoriCard now={now} isActive={isActive} onPick={onKojori} />
        <LinkButton dark icon="map-outline" label={say('justMap')} onPress={onMap} testID="just-map" />
      </ScrollView>
    </View>
  );
}

const PICTURE = 104;
const OVERLAP = 16;

function KojoriCard({ now, isActive, onPick }: { now: number; isActive: boolean; onPick: (direction: keyof typeof KOJORI_TRIP_IDS) => void }) {
  const styles = getStyles(useAppColors());
  const { t } = useI18n();
  const [trips] = useState(readyKojoriTrips);
  const towards = (direction: keyof typeof KOJORI_TRIP_IDS) => (
    <KojoriWay trip={trips[direction]} direction={direction} now={now} isActive={isActive} onPress={() => onPick(direction)} />
  );
  const routes = trips.toKojori.boardings.map(({ route }) => route).filter((route, index, all) => all.findIndex(({ id }) => id === route.id) === index);
  return (
    <View style={styles.kojori}>
      <View accessible={false} importantForAccessibility="no-hide-descendants">
        <TripPostcard trip={trips.toKojori} height={PICTURE} covered={OVERLAP} />
      </View>
      <View style={styles.kojoriSheet}>
        <View style={styles.kojoriTop}>
          <Heading style={styles.kojoriName} maxFontSizeMultiplier={1.2}>{`${t('cityKojori')} ⇄ ${t('cityTbilisi')}`}</Heading>
          <View style={styles.kojoriTags}>{routes.map(route => <RouteTag key={route.id} route={route} trip={trips.toKojori} />)}</View>
        </View>
        <View style={styles.kojoriWays}>{towards('toTbilisi')}{towards('toKojori')}</View>
      </View>
    </View>
  );
}

/** One way of the ready trip, with its next bus on it. */
function KojoriWay({ trip, direction, now, isActive, onPress }: {
  trip: Favorite; direction: keyof typeof KOJORI_TRIP_IDS; now: number; isActive: boolean; onPress: () => void;
}) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const say = useOnboardingText();
  const { t } = useI18n();
  const [next] = useFavoriteDepartures(trip, isActive, now, { places: false }).rows;
  const name = say(direction);
  const clock = next && transitTime(next.notLeft?.here ? next.notLeft.leavesAt : next.window.from);
  const minutes = next ? riderCountdown(next, now).from : 0;
  const left = !next ? null
    : transitDate(next.window.from) !== transitDate(now) ? t('widgetTomorrow')
    : next.notLeft ? t('homeNotLeft')
    : riderPhase(next, now) !== 'upcoming' || minutes < 1 ? t('homeDueNow')
    : minutes < 60 ? t('widgetCountdownCompactMinutes', { minutes }) : null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[name, clock, left].filter(Boolean).join(', ')}
      onPress={onPress}
      testID={`ready-${direction}`}
      style={({ pressed }) => [styles.way, pressed && { backgroundColor: colors.surfaceRaised }]}>
      <View style={styles.wayTop}>
        <Text style={styles.wayName}>{name}</Text>
        <MaterialCommunityIcons name="arrow-right" size={17} color={colors.text} />
      </View>
      {clock ? (
        <Text style={styles.wayTime}>
          <Text style={styles.wayClock}>{clock}</Text>
          {left ? `  ${left}` : ''}
        </Text>
      ) : null}
    </Pressable>
  );
}

/** Not in Tbilisi: whoever plans ahead gets the field and the map, not an empty list. */
export function FarPage({ onBack, onSearch, onMap }: { onBack: () => void; onSearch: () => void; onMap: () => void }) {
  const say = useOnboardingText();
  return (
    <Page land onBack={onBack} title={say('nothingNear')} note={say('outside')}>
      <FieldButton onPress={onSearch} />
      <LinkButton dark icon="map-outline" label={say('justMap')} onPress={onMap} />
    </Page>
  );
}

/** Where somebody without a number can start: places everybody knows. */
const HUBS = ['1:815', '1:metro_1_11', '1:metro_1_8', '1:2994', '1:metro_1_12', '1:metro_1_5'];
const STOP_ICON: Record<string, IconName> = { SUBWAY: 'train', GONDOLA: 'gondola' };

/** One field for a number, a stop or a place. */
export function SearchPage({ index, query, onQuery, refused, message, near, showMap, onBack, onLine, onStop, onDestination, onMap }: {
  index: NetworkIndex | null;
  query: string;
  onQuery: (text: string) => void;
  /** The place was asked for and not given: a word on how it goes on without it. */
  refused: boolean;
  message?: string;
  /** Lines around the rider, when the place is known. */
  near: BoardRow[];
  /** The map also beside the lines around the rider, for whom the list of them was not enough. */
  showMap?: boolean;
  onBack: () => void;
  onLine: (route: TransitRoute) => void;
  onStop: (stop: NetworkStop) => void;
  onDestination: (destination: Destination) => void;
  onMap: () => void;
}) {
  const styles = getStyles(useAppColors());
  const say = useOnboardingText();
  const { t } = useI18n();
  const stopLabel = useStopLabel();
  const typed = useDeferredValue(query);
  const asks = refused && !query;
  const lines = [...new Map(near.flatMap(({ ways }) => ways).map(way => [way.route.id, way])).values()].sort(compareRoutes);
  const map = <Chip icon="map-outline" label={say('findOnMap')} onPress={onMap} testID="find-on-map" />;
  return (
    <Page onBack={onBack} title={asks ? say('whichYours') : undefined} note={asks ? message ?? say('typeIt') : undefined}>
      <SearchInput autoFocus value={query} onChange={onQuery} hint={say('field')} testID="find-input" />
      {!index ? null : typed.trim() ? (
        <Results index={index} typed={typed} onLine={onLine} onStop={onStop} onDestination={onDestination} map={map} />
      ) : lines.length ? (
        <>
          <SectionTitle>{t('startNearYou')}</SectionTitle>
          <View style={styles.chips}>
            {showMap ? map : null}
            {lines.map(({ route }) => (
              <Chip key={route.id} icon={isPlainBus(route) ? undefined : transitModeIcon(route)} label={route.shortName} onPress={() => onLine(route)} testID={`near-line-${route.shortName}`} />
            ))}
          </View>
        </>
      ) : (
        <>
          <SectionTitle>{say('knownPlaces')}</SectionTitle>
          <View style={styles.chips}>
            {HUBS.flatMap(id => index.network.stopById.get(id) ?? []).map(stop => (
              <Chip key={stop.id} icon={STOP_ICON[stop.mode] ?? 'bus-stop'} label={stopLabel(stop)} onPress={() => onStop(stop)} testID={`hub-${stop.id}`} />
            ))}
            {map}
          </View>
        </>
      )}
    </Page>
  );
}

function Results({ index, typed, onLine, onStop, onDestination, map }: Pick<React.ComponentProps<typeof SearchPage>, 'onLine' | 'onStop' | 'onDestination'> & {
  index: NetworkIndex; typed: string; map: React.ReactNode;
}) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const say = useOnboardingText();
  const copy = useTransitCopy();
  const { resolvedLanguage } = useI18n();
  const { notServed } = useNotServed();
  const found = searchNetwork(index, INITIAL_ROUTES, DESTINATIONS, typed, resolvedLanguage);
  const picture = (name: IconName) => <View style={styles.picture}><MaterialCommunityIcons name={name} size={22} color={colors.primary} /></View>;

  const lines = found.lines.length ? (
    <React.Fragment key="lines">
      <SectionTitle>{say('lines')}</SectionTitle>
      <Rows>
        {found.lines.map(({ route, ends }, row) => {
          const [from, ...to] = ends.map(end => placeName(end, resolvedLanguage));
          return (
            <Row
              key={route.id}
              first={!row}
              left={(
                <View style={styles.number}>
                  {isPlainBus(route) ? null : <MaterialCommunityIcons name={transitModeIcon(route)} size={16} color={colors.textDim} />}
                  <Text style={styles.numberText} maxFontSizeMultiplier={1.3}>{route.shortName}</Text>
                </View>
              )}
              title={from!}
              note={to.length ? `↔ ${to.join(' – ')}` : undefined}
              label={`${route.shortName}. ${[from, ...to].join(' – ')}`}
              onPress={() => onLine(route)}
              testID={`line-${route.shortName}`}
            />
          );
        })}
      </Rows>
    </React.Fragment>
  ) : null;
  const stops = found.stops.length ? (
    <React.Fragment key="stops">
      <SectionTitle>{say('getOnHere')}</SectionTitle>
      <Rows>
        {found.stops.map(({ stop, name, lines: count, notServed: without }, row) => {
          const note = without ? notServed({ route: without }) : say('lineCount', { n: count });
          return <Row key={stop.id} first={!row} left={picture(STOP_ICON[stop.mode] ?? 'bus-stop')} title={name} note={note} label={`${name}. ${note}`} onPress={() => onStop(stop)} testID={`stop-${stop.id}`} />;
        })}
      </Rows>
    </React.Fragment>
  ) : null;
  const places = found.places.length ? (
    <React.Fragment key="places">
      <SectionTitle>{say('goingThere')}</SectionTitle>
      <Rows>
        {found.places.map((place, row) => (
          <Row key={place.id} first={!row} left={picture('flag-checkered')} title={place.names[resolvedLanguage]} label={place.names[resolvedLanguage]} onPress={() => onDestination(place)} testID={`place-${place.id}`} />
        ))}
      </Rows>
    </React.Fragment>
  ) : null;
  if (!lines && !stops && !places) {
    return (
      <>
        <Text style={styles.nothing}>{copy('noMatches')}</Text>
        <View style={styles.chips}>{map}</View>
      </>
    );
  }
  return found.placesFirst ? [places, stops, lines] : [lines, stops, places];
}

/** Which of its two ways a line is taken. With the place known each way carries its nearest stop, and this tap is the last one. */
export function WayPage({ route, ways, rowOf, times, connection, onBack, onPick }: {
  route: TransitRoute;
  ways: Way[];
  rowOf: (way: Way) => BoardRow | null;
  times: Pick<ReturnType<typeof useNearTimes>, 'timeOf' | 'unknown' | 'browsing' | 'now'>;
  connection: Connection;
  onBack: () => void;
  onPick: (way: Way, near: BoardRow | null) => void;
}) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const say = useOnboardingText();
  const copy = useTransitCopy();
  const { t, ttcLocale, resolvedLanguage, localizedStopName } = useI18n();
  const wayLabel = useWayLabel();
  const stopLabel = useStopLabel();
  const walkOf = useWalk();
  const minutes = useMinutes();
  const sourceOf = useRowSource(times);
  return (
    <Page onBack={onBack} title={copy('tripWhichWay')}>
      <View style={styles.line}>
        <LineTag route={route} />
        <Text style={[styles.note, styles.fill]}>{(ways.length > 1 ? [...ways].reverse().map(wayLabel) : route.longName.split(/\s+-\s+/).map(end => placeName(end, resolvedLanguage))).join(' – ')}</Text>
      </View>
      <MissingNote connection={connection} />
      {ways.map(way => {
        const near = rowOf(way);
        const time = near ? times.timeOf(near) : null;
        const source = near && sourceOf(near);
        const walk = near && walkOf(near.meters);
        const name = wayLabel(way);
        const from = localizedStopName(networkStopInfo(way.stops[0]!, ttcLocale));
        return (
          <Tappable
            key={way.key}
            accessibilityRole="button"
            accessibilityLabel={[`${capitalize(t('directionTo'))} ${name}`, near ? `${stopLabel(near.stop)}, ${say('nearest')}, ${walk!.spoken}` : t('directionFrom', { origin: from }), time ? minutes(time) : null, source].filter(Boolean).join('. ')}
            onPress={() => onPick(way, near)}
            testID={`way-${way.key}`}
            style={({ pressed }) => [styles.card, pressed && { backgroundColor: colors.surfaceHigh }]}>
            <Text style={styles.to}>{capitalize(t('directionTo'))}</Text>
            <View style={styles.cardTop}>
              <Heading style={[styles.cardName, LONG_WORD.test(name) && styles.longName]} maxFontSizeMultiplier={LONG_WORD.test(name) ? 1.1 : 1.25}>{name}</Heading>
              <View style={styles.arrow}><MaterialCommunityIcons name="arrow-right" size={22} color={colors.route380} /></View>
            </View>
            <View style={styles.cardFoot}>
              {near ? (
                <View style={styles.fill}>
                  <Text style={styles.cardStop}>{stopLabel(near.stop)}</Text>
                  <Text style={styles.cardNote}>
                    {`${say('nearest')} · `}<MaterialCommunityIcons name="walk" size={14} color={colors.textDim} />{`\u200A${walk!.text}`}
                  </Text>
                  {source ? <Text style={styles.cardNote}>{source}</Text> : null}
                </View>
              ) : <Text style={[styles.cardNote, styles.fill]}>{t('directionFrom', { origin: from })}</Text>}
              {time ? <RowMinutes time={time} /> : null}
            </View>
          </Tappable>
        );
      })}
    </Page>
  );
}

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  page: { flex: 1, backgroundColor: C.bg },
  column: { width: '100%', maxWidth: COLUMN, alignSelf: 'center', paddingHorizontal: 20, gap: 12 },
  pressed: { opacity: 0.6 },
  pressedMain: { opacity: 0.8 },
  back: { width: 44, height: 44, marginLeft: -11, alignItems: 'center', justifyContent: 'center' },
  title: { color: C.text, fontSize: 29, lineHeight: 38, fontWeight: '800', letterSpacing: -0.6 },
  longTitle: { fontSize: 24, lineHeight: 32 },
  note: { color: C.textDim, fontSize: 15, lineHeight: 21, fontWeight: '600', marginTop: -6 },
  missing: { marginHorizontal: -6 },
  top: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 11 },
  brand: { flex: 1, minWidth: 0, color: C.text, fontSize: 20, lineHeight: 26, fontFamily: TripFonts.heading },
  language: { minHeight: 44, paddingHorizontal: 12, borderRadius: 22, flexDirection: 'row', alignItems: 'center', gap: 5 },
  languageText: { color: C.textDim, fontSize: 14, lineHeight: 20, fontWeight: '700' },
  primary: {
    minHeight: 54, borderRadius: 27, paddingHorizontal: 20, paddingVertical: 8, marginTop: 2, backgroundColor: C.primary,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
  },
  primaryText: { flexShrink: 1, color: C.bg, fontSize: 17, lineHeight: 23, fontWeight: '800', textAlign: 'center' },
  why: { color: C.textDim, fontSize: 13, lineHeight: 18, fontWeight: '600', textAlign: 'center', paddingHorizontal: 6, marginTop: -4 },
  kojori: {
    marginTop: 4, borderRadius: 24, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface, overflow: 'hidden',
    boxShadow: C.mode === 'dark' ? undefined : `0px 8px 18px ${alpha(C.borderStrong, '3D')}`,
  },
  kojoriSheet: {
    marginTop: -OVERLAP, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 12, gap: 8,
    borderTopLeftRadius: 18, borderTopRightRadius: 18, backgroundColor: C.surface,
  },
  kojoriTop: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 6, rowGap: 4 },
  kojoriName: { flexGrow: 1, color: C.text, fontSize: 18, lineHeight: 25, fontWeight: '800', letterSpacing: -0.3 },
  kojoriTags: { flexDirection: 'row', gap: 5 },
  kojoriWays: { flexDirection: 'row', gap: 8 },
  way: { flex: 1, minWidth: 0, minHeight: 54, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: C.surfaceHigh },
  wayTop: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  wayName: { flex: 1, minWidth: 0, color: C.text, fontSize: 14, lineHeight: 19, fontWeight: '700' },
  wayTime: { color: C.textDim, fontSize: 13, lineHeight: 23, fontWeight: '600' },
  wayClock: { color: C.text, fontFamily: TripFonts.clock, fontSize: 17, fontVariant: ['tabular-nums'] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  picture: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: C.surfaceHigh },
  number: {
    minWidth: 62, minHeight: 40, borderRadius: 14, paddingHorizontal: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4,
    backgroundColor: C.surfaceHigh,
  },
  numberText: { color: C.text, fontSize: 18, lineHeight: 24, fontWeight: '800', fontVariant: ['tabular-nums'] },
  nothing: { color: C.textDim, fontSize: 15, lineHeight: 21, fontWeight: '600', paddingVertical: 6 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 2 },
  card: { borderRadius: 24, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface, paddingHorizontal: 18, paddingVertical: 15 },
  to: { color: C.route380, fontSize: 14, lineHeight: 19, fontWeight: '700' },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardName: { flex: 1, minWidth: 0, color: C.text, fontSize: 24, lineHeight: 32, fontWeight: '800', letterSpacing: -0.5 },
  longName: { fontSize: 19, lineHeight: 26, letterSpacing: 0 },
  arrow: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: alpha(C.route380, '24') },
  cardFoot: { flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: C.border, marginTop: 10, paddingTop: 10 },
  cardStop: { color: C.text, fontSize: 14, lineHeight: 19, fontWeight: '700' },
  cardNote: { color: C.textDim, fontSize: 14, lineHeight: 19, fontWeight: '600' },
}));
