import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { Heading } from '@/components/heading';
import { NotServedNotice } from '@/components/not-served-notice';
import type { AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import type { Connection } from '@/hooks/use-connection';
import { useI18n } from '@/hooks/use-i18n';
import { useNotServed } from '@/hooks/use-not-served';
import type { useNearTimes } from '@/hooks/use-near-times';
import { useOnboardingText } from '@/hooks/use-onboarding-text';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { patternLabel } from '@/transit/kojori';
import type { Boarding } from '@/transit/model';
import { boardOrder, isLeftOut, type BoardRow, type DirectRow, type linesTo } from '@/transit/near-board';
import { networkStopInfo, type NetworkStop, type Way } from '@/transit/network';
import { createThemedStyles } from '@/utils/themed-styles';

import { LinkButton, MissingNote, Row, RowMinutes, Rows, SearchInput, SectionTitle, useMinutes, useRowSource, useWalk, WayTags } from './pieces';

type Times = Pick<ReturnType<typeof useNearTimes>, 'timeOf' | 'toldAt' | 'unknown' | 'browsing' | 'now'>;

/** Where a way goes, as the app calls it everywhere. */
export function useWayLabel() {
  const { t, ttcLocale, resolvedLanguage } = useI18n();
  return ({ route, patternSuffix, headsign }: Way) =>
    patternLabel({ route, pattern: { patternSuffix, headsign: headsign[ttcLocale] } }, t, resolvedLanguage);
}

export function useStopLabel() {
  const { ttcLocale, localizedStopName } = useI18n();
  return (stop: NetworkStop) => localizedStopName(networkStopInfo(stop, ttcLocale));
}

/** The order of the rows changes only when TTC has told something new: a row must not move away from under a finger with every tick. */
function useKeptOrder<T extends BoardRow>(rows: T[], { timeOf, toldAt }: Times) {
  const [kept, setKept] = useState({ rows, toldAt, order: boardOrder(rows, timeOf).map(({ key }) => key) });
  if (kept.rows !== rows || kept.toldAt !== toldAt) setKept({ rows, toldAt, order: boardOrder(rows, timeOf).map(({ key }) => key) });
  return [...rows].sort((a, b) => kept.order.indexOf(a.key) - kept.order.indexOf(b.key));
}

/** One line in one direction as a row: tapped, it is the trip. */
function LeavingRow({ row, times, first, here, off, onPress }: {
  row: BoardRow;
  times: Times;
  first: boolean;
  /** The name of the stop whose board this is, if it is one's: it need not be said again. */
  here?: string;
  off?: NetworkStop;
  onPress: () => void;
}) {
  const say = useOnboardingText();
  const label = useWayLabel()(row.ways[0]!);
  const stopLabel = useStopLabel();
  const stop = stopLabel(row.stop);
  const walk = useWalk()(row.meters);
  const minutes = useMinutes();
  const time = times.timeOf(row);
  const source = useRowSource(times)(row);
  const away = !here || row.meters > 5;
  const notes = [away ? walk.text : null, stop === here ? null : stop].filter(Boolean).join(' · ');
  const getOff = off ? say('getOff', { s: stopLabel(off) }) : null;
  return (
    <Row
      first={first}
      left={<WayTags ways={row.ways} />}
      // An ordinary space: a long Georgian word goes below the arrow instead of breaking in the middle.
      title={`→ ${label}`}
      note={[notes, getOff, source].filter(Boolean).join('\n') || undefined}
      noteIcon={away && walk.onFoot ? 'walk' : undefined}
      right={time ? <RowMinutes time={time} /> : undefined}
      label={[
        row.ways.map(({ route }) => route.shortName).join(', '), `→ ${label}`, time ? minutes(time) : null, source,
        away ? walk.spoken : null, stop, getOff,
      ].filter(Boolean).join('. ')}
      onPress={onPress}
      testID={`leaves-${row.key}`}
    />
  );
}

/** More rows than this are easier to find by number. */
const MANY_ROWS = 6;

export function NearHead({ title, connection, count, query, onQuery, onFocus }: {
  title: string;
  connection: Connection;
  count: number;
  query: string;
  onQuery: (text: string) => void;
  onFocus: () => void;
}) {
  const styles = getStyles(useAppColors());
  const say = useOnboardingText();
  return (
    <View style={styles.head}>
      {/* A stop that all its lines leave out has nothing to tap. */}
      {count ? <Heading accessibilityRole="header" style={styles.headTitle}>{title}</Heading> : null}
      <MissingNote connection={connection} />
      {count > MANY_ROWS ? <SearchInput quiet digits value={query} onChange={onQuery} hint={say('findNumber')} onFocus={onFocus} testID="near-filter" /> : null}
    </View>
  );
}

/** What leaves from around the rider, or around a stop. */
export function NearList({ rows, without, times, here, query, onTake, onSearch }: {
  rows: BoardRow[];
  /** Lines that leave the stop out at present, whatever TTC says. */
  without: Boarding[];
  times: Times;
  here?: string;
  query: string;
  onTake: (row: BoardRow) => void;
  /** Without it the list ends with its last row. */
  onSearch?: (query: string) => void;
}) {
  const say = useOnboardingText();
  const typed = query.trim();
  const ordered = useKeptOrder(rows, times);
  const shown = typed ? ordered.filter(({ ways }) => ways.some(({ route }) => route.shortName.includes(typed))) : ordered;
  return (
    <>
      {without.length ? <View style={{ marginBottom: 10 }}><NotServedNotice boardings={without} /></View> : null}
      {shown.length ? (
        <Rows>
          {shown.map((row, index) => <LeavingRow key={row.key} row={row} times={times} here={here} first={!index} onPress={() => onTake(row)} />)}
        </Rows>
      ) : null}
      {onSearch ? (
        <LinkButton
          icon="magnify"
          label={shown.length || !typed ? say('searchAll') : say('notHere', { q: typed })}
          onPress={() => onSearch(shown.length ? '' : typed)}
          testID="search-all"
        />
      ) : null}
    </>
  );
}

/** Rows without their words, while the phone looks where it is. */
export function FindingList({ onType }: { onType: () => void }) {
  const styles = getStyles(useAppColors());
  const say = useOnboardingText();
  const reduceMotion = useReducedMotion();
  const breath = useSharedValue(1);
  React.useEffect(() => {
    breath.set(reduceMotion ? 1 : withRepeat(withTiming(0.45, { duration: 1_100 }), -1, true));
  }, [breath, reduceMotion]);
  const breathing = useAnimatedStyle(() => ({ opacity: breath.get() }));
  return (
    <>
      <Rows>
        <Animated.View style={breathing} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {[120, 90, 140, 104].map((width, index) => (
            <View key={width} style={[styles.bone, index > 0 && styles.boneRuled]}>
              <View style={[styles.gray, { width: 46, height: 26 }]} />
              <View style={styles.fill}>
                <View style={[styles.gray, { width, height: 13 }]} />
                <View style={[styles.gray, { width: width + 34, height: 10 }]} />
              </View>
              <View style={[styles.gray, { width: 40, height: 18 }]} />
            </View>
          ))}
        </Animated.View>
      </Rows>
      <LinkButton icon="magnify" label={say('typeInstead')} onPress={onType} testID="type-instead" />
    </>
  );
}

export function StopsHead({ way }: { way: Way }) {
  const styles = getStyles(useAppColors());
  const say = useOnboardingText();
  const label = useWayLabel()(way);
  return (
    <View style={[styles.head, styles.wayHead]}>
      <WayTags ways={[way]} />
      <View style={styles.fill}>
        <Text style={styles.wayTitle}>→ {label}</Text>
        <Text style={styles.wayNote}>{say('tapStop')}</Text>
      </View>
    </View>
  );
}

/** The stops of a line in their order, on its line. With the place known, the three nearest come first. */
export function StopsList({ way, color, metersOf, onPick }: {
  way: Way;
  color: string;
  metersOf: ((stop: NetworkStop) => number) | null;
  onPick: (stop: NetworkStop) => void;
}) {
  const stopLabel = useStopLabel();
  const { t } = useI18n();
  const { notServed } = useNotServed();
  const walkOf = useWalk();
  // Nobody boards where the line ends. A stop passed twice is one stop.
  const stops = way.stops.slice(0, -1).filter((stop, index, all) => all.indexOf(stop) === index);
  const near = metersOf ? [...stops].sort((a, b) => metersOf(a) - metersOf(b)).filter(stop => !isLeftOut(way, stop)).slice(0, 3).filter(stop => metersOf(stop) < 2_500) : [];
  const row = (stop: NetworkStop, index: number, all: NetworkStop[], onLine: boolean) => {
    const walk = metersOf ? walkOf(metersOf(stop)) : null;
    const name = stopLabel(stop);
    const without = isLeftOut(way, stop) ? notServed(way) : null;
    return (
      <Row
        key={stop.id}
        first={!index}
        title={name}
        note={without ?? walk?.text}
        noteIcon={!without && walk?.onFoot ? 'walk' : undefined}
        rail={onLine ? { first: !index, last: index === all.length - 1, color } : undefined}
        label={[name, without ?? walk?.spoken].filter(Boolean).join('. ')}
        onPress={() => onPick(stop)}
        testID={`board-${stop.id}`}
      />
    );
  };
  return (
    <>
      {near.length ? (
        <>
          <SectionTitle>{t('startNearYou')}</SectionTitle>
          <Rows>{near.map((stop, index) => row(stop, index, near, false))}</Rows>
        </>
      ) : null}
      <Rows style={near.length ? { marginTop: 10 } : undefined}>{stops.map((stop, index) => row(stop, index, stops, true))}</Rows>
    </>
  );
}

export function DirectHead({ direct, connection }: { direct: boolean; connection: Connection }) {
  const styles = getStyles(useAppColors());
  const say = useOnboardingText();
  return (
    <View style={styles.head}>
      <Heading accessibilityRole="header" style={styles.headTitle}>{say(direct ? 'direct' : 'noDirect')}</Heading>
      <MissingNote connection={connection} />
    </View>
  );
}

/** Lines that go to a place from where the rider is. */
export function DirectList({ rows, near, times, onTake, onMaps }: {
  rows: DirectRow[];
  near: boolean;
  times: Times;
  onTake: (row: DirectRow) => void;
  onMaps: () => void;
}) {
  const say = useOnboardingText();
  const ordered = useKeptOrder(rows, times);
  // Farther away, what matters is how far.
  const shown = near ? ordered : rows;
  return (
    <>
      {near || !rows.length ? null : <SectionTitle>{say('fartherAway')}</SectionTitle>}
      {shown.length ? (
        <Rows>{shown.map((row, index) => <LeavingRow key={row.key} row={row} times={times} off={row.off} first={!index} onPress={() => onTake(row)} />)}</Rows>
      ) : null}
      <LinkButton icon="google-maps" label={say('withChanges')} onPress={onMaps} testID="with-changes" />
    </>
  );
}

/** Lines that go to a place, for somebody who has not said where they are. */
export function LinesList({ rows, onPick, onMaps }: { rows: ReturnType<typeof linesTo>; onPick: (way: Way) => void; onMaps: () => void }) {
  const say = useOnboardingText();
  const wayLabel = useWayLabel();
  const stopLabel = useStopLabel();
  return (
    <>
      {rows.length ? (
        <Rows>
          {rows.map(({ way, off }, index) => {
            const getOff = say('getOff', { s: stopLabel(off) });
            return (
              <Row
                key={way.key}
                first={!index}
                left={<WayTags ways={[way]} />}
                title={`→\u00A0${wayLabel(way)}`}
                note={getOff}
                label={[way.route.shortName, `→ ${wayLabel(way)}`, getOff].join('. ')}
                onPress={() => onPick(way)}
                testID={`goes-${way.key}`}
              />
            );
          })}
        </Rows>
      ) : null}
      <LinkButton icon="google-maps" label={say('withChanges')} onPress={onMaps} testID="with-changes" />
    </>
  );
}

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  fill: { flex: 1, minWidth: 0, gap: 7 },
  head: { paddingHorizontal: 14, paddingBottom: 9, gap: 9 },
  headTitle: { color: C.text, fontSize: 19, lineHeight: 26, fontWeight: '800', letterSpacing: -0.2, paddingHorizontal: 6 },
  wayHead: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingLeft: 20 },
  wayTitle: { color: C.text, fontSize: 16, lineHeight: 21, fontWeight: '700', marginBottom: -6 },
  wayNote: { color: C.textDim, fontSize: 13, lineHeight: 18, fontWeight: '600' },
  bone: { minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14 },
  boneRuled: { borderTopWidth: 1, borderTopColor: C.border },
  gray: { borderRadius: 13, backgroundColor: C.surfaceHigh },
}));
