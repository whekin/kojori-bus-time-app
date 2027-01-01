// Development-only gallery of every state Departures can be in; never shown in release builds.
// EXPO_PUBLIC_GZAAP_DEPARTURES_DEMO=true bun start
import * as SplashScreen from 'expo-splash-screen';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { OtherBuses } from '@/components/departure-board';
import { DepartureRows } from '@/components/departure-rows';
import { NextBusCard, type NextBusCardProps } from '@/components/next-bus-card';
import { OverdueNotice } from '@/components/overdue-notice';
import { useAppColors } from '@/hooks/use-app-colors';
import { useI18n } from '@/hooks/use-i18n';
import type { FollowPlan } from '@/transit/follow';
import { useSettings } from '@/hooks/use-settings';
import { FollowDemoProvider } from '@/transit/follow-context';
import { boardingKey, type Boarding, type Favorite } from '@/transit/model';
import type { EstimatedDeparture } from '@/transit/our-times';
import type { PassedEarly } from '@/transit/passed-early';
import { riderDeparture } from '@/transit/rider-departure';

const MIN = 60_000;
const stop = { id: '1:3932', label: 'Baratashvili Street' };
const boarding = (id: string, shortName: string, mode: Boarding['route']['mode'] = 'BUS'): Boarding => ({
  route: { id, shortName, longName: '', mode }, pattern: { patternSuffix: '0:01', headsign: 'Kojori' }, stop,
});
const B380 = boarding('1:R97505', '380');
const B316 = boarding('1:R98445', '316');
const B531 = boarding('1:R531', '531');
const METRO = boarding('1:Metro1', '1', 'SUBWAY');
const trip = (...boardings: Boarding[]): Favorite => ({ id: 'demo', title: '', boardings, stopId: stop.id });

/** Minutes from now: by the timetable, and where the live estimate puts it. */
function bus(now: number, at: Boarding, planned: number, live?: number, more: Partial<EstimatedDeparture> = {}): EstimatedDeparture {
  const scheduledEpochMs = now + planned * MIN + 20_000;
  const epochMs = live == null ? scheduledEpochMs : now + live * MIN + 20_000;
  return {
    key: `${boardingKey(at)}/${scheduledEpochMs}`, boarding: at, epochMs, scheduledEpochMs, live: live != null, confirmed: true,
    basis: live == null ? 'timetable' : 'ttc_live', ttcLiveMs: live == null ? null : epochMs, ourLive: null, altScheduledEpochMs: null,
    typical: null, unscheduled: false, window: { from: epochMs, to: epochMs + MIN }, ...more,
  };
}

type Scene = { name: string; trip: Favorite; next?: EstimatedDeparture; card?: Partial<NextBusCardProps>; overdue?: EstimatedDeparture[]; later?: EstimatedDeparture[]; nextDay?: boolean; /** The last of the later ones is the last today. */ toLast?: boolean; /** Under the button: how many more there are and when the last one comes, or the day of the next first one; null when nobody knows. */ rest?: [count: number | 'widgetToday' | 'widgetTomorrow', time: string] | null; /** Which of the later buses stands open at first. */ open?: number };

function scenes(now: number): Scene[] {
  const both = trip(B380, B316);
  const van = trip(B531);
  const away = (stopsAway: number) => ({ approach: [{ vehicleId: 'v', stopsAway, nextStop: { id: '1:1', name: 'Vake Park' }, drive: null }] });
  const ours = (from: number, to: number): Partial<EstimatedDeparture> => ({
    basis: 'ours_live', ourLive: { from: now + from * MIN, to: now + to * MIN, freshAt: now - 12_000, vehicleId: 'v' }, window: { from: now + from * MIN + 5000, to: now + to * MIN },
  });
  const gone = (at: Boarding, unexpected: boolean): PassedEarly => ({
    key: 'p', boarding: at, vehicleId: 'v', scheduledAt: now + 3 * MIN, passedFrom: now - 5 * MIN, passedTo: now - 4 * MIN,
    minutesEarly: 8, unexpected, hideAt: now + 8 * MIN,
  });
  const usual = (from: number, to: number): Partial<EstimatedDeparture> => ({
    basis: 'typical', typical: { at: now + (from + 2) * MIN, from: now + from * MIN, to: now + to * MIN, samples: 23, measured: { on: 'month' } },
    window: { from: now + from * MIN + 5000, to: now + to * MIN }, epochMs: now + (from + 2) * MIN,
  });
  const tomorrow = (planned: number) => bus(now, B380, planned, undefined, usual(planned - 6, planned - 1));
  return [
    { name: 'later, live and early', trip: both, next: bus(now, B380, 3, 3), card: away(1), later: [bus(now, B316, 24, 19), bus(now, B380, 41), bus(now, B316, 63), bus(now, B380, 83)], open: 0, rest: [17, '23:19'] },
    { name: 'later, from the timetable', trip: both, next: bus(now, B316, 12), later: [bus(now, B380, 28), bus(now, B316, 65), bus(now, B380, 120)], open: 1, rest: [2, '23:19'] },
    { name: 'later, several times', trip: van, next: bus(now, B531, 6), later: [bus(now, B531, 17, 11, ours(11, 15)), bus(now, B531, 32, undefined, usual(24, 30)), bus(now, B531, 76)], open: 0 },
    { name: 'the whole evening', trip: both, next: bus(now, B380, 11), later: [bus(now, B316, 12), bus(now, B380, 50), bus(now, B316, 51), bus(now, B380, 88), bus(now, B316, 89)], toLast: true, rest: ['widgetTomorrow', '07:17'] },
    { name: 'the evening, last one open', trip: both, next: bus(now, B380, 11), later: [bus(now, B316, 50, 47), bus(now, B380, 89, undefined, usual(82, 87))], toLast: true, open: 1, rest: ['widgetTomorrow', '07:17'] },
    { name: 'a timetable is missing', trip: both, next: bus(now, B380, 11), later: [bus(now, B380, 50), bus(now, B380, 88)], rest: null },
    { name: 'tonight is over, several times', trip: both, next: bus(now, B380, 584), card: { news: 'homeFirstBusTomorrow', anotherDay: true }, later: [tomorrow(1590), bus(now, B316, 1610), tomorrow(1640)], nextDay: true, open: 2, rest: ['widgetTomorrow', '07:17'] },
    { name: 'live, two stops away, late', trip: van, next: bus(now, B531, -21, 3), card: away(2), later: [bus(now, B531, 17, 11), bus(now, B531, 32), bus(now, B531, 76)] },
    { name: 'live, your stop is next', trip: both, next: bus(now, B316, 1, 1), card: away(0), later: [bus(now, B380, 18, 14), bus(now, B316, 25), bus(now, B380, 41)] },
    { name: 'live, far away, early', trip: both, next: bus(now, B380, 19, 14), card: away(9) },
    { name: 'any minute', trip: both, next: bus(now, B380, 0, -1), card: away(0) },
    { name: 'live, bus not placed', trip: van, next: bus(now, B531, 12, 12) },
    { name: 'live, over an hour', trip: both, next: bus(now, B380, 70, 78) },
    { name: 'our forecast, a range', trip: both, next: bus(now, B380, 10, 13, ours(12, 16)), card: away(4) },
    { name: 'our forecast, either slot', trip: both, next: bus(now, B380, 10, 13, { ...ours(12, 13), altScheduledEpochMs: now + 22 * MIN }), card: away(3) },
    { name: 'live, not in the timetable', trip: both, next: bus(now, B380, 8, 8, { unscheduled: true }), card: away(4) },
    { name: 'timetable only', trip: both, next: bus(now, B316, 12), overdue: [bus(now, B380, -4)], later: [bus(now, B380, 28), bus(now, B316, 43)] },
    { name: 'the bus before left early', trip: both, next: bus(now, B380, 18), card: { passed: [gone(B380, true)] } },
    { name: 'the bus before came as usual', trip: both, next: bus(now, B380, 18), card: { passed: [gone(B380, false)] } },
    { name: 'timetable, should be running', trip: van, next: bus(now, B531, 6), card: { unseen: true } },
    { name: 'live, lost by TTC for a while', trip: both, next: bus(now, B380, 9, 4, { ...usual(1, 9), basis: 'ttc_live', epochMs: now + 4 * MIN, window: { from: now + 4 * MIN + 5000, to: now + 4 * MIN + 5000 }, timedAt: now - 2.2 * MIN, shortened: true }), card: away(3), later: [bus(now, B316, 21, 18, { timedAt: now - 2.2 * MIN })] },
    { name: 'late leaving its first stop', trip: both, next: bus(now, B380, 16, 10, { ...usual(9, 20), basis: 'ttc_live', epochMs: now + 10 * MIN, window: { from: now + 12 * MIN, to: now + 20 * MIN }, notLeft: { leavesAt: now - 3 * MIN, here: false }, shortened: true }), later: [bus(now, B316, 32), bus(now, B380, 54, 40, { window: { from: now + 45 * MIN, to: now + 45 * MIN }, notLeft: { leavesAt: now - 3 * MIN, here: false } })] },
    { name: 'late leaving, first stop is yours', trip: both, next: bus(now, B380, -3, undefined, { window: { from: now, to: now + 1000 }, notLeft: { leavesAt: now - 3 * MIN, here: true } }), later: [bus(now, B380, 35)] },
    { name: 'first stop', trip: both, next: bus(now, B380, 26), card: { start: { waitingVehicleId: null } } },
    { name: 'first stop, bus is there', trip: both, next: bus(now, B380, 7), card: { start: { waitingVehicleId: 'v' } } },
    { name: 'usual time has begun', trip: both, next: bus(now, B380, 4, undefined, usual(-2, 9)) },
    { name: 'usual time', trip: both, next: bus(now, B380, 11, undefined, usual(4, 9)), overdue: [bus(now, B316, -4), bus(now, B380, -6)] },
    { name: 'usual time, over an hour', trip: both, next: bus(now, B380, 95, undefined, usual(88, 99)) },
    { name: 'last bus today, live', trip: both, next: bus(now, B380, 10, 4, { ...usual(1, 9), basis: 'ttc_live', epochMs: now + 4 * MIN, window: { from: now + 4 * MIN + 5000, to: now + 4 * MIN + 5000 } }), card: { news: 'homeLastToday', ...away(3) } },
    { name: 'first bus tomorrow, usual time', trip: both, next: tomorrow(584), card: { news: 'homeFirstBusTomorrow', anotherDay: true } },
    { name: 'usual time, a range', trip: both, next: bus(now, B380, 10, undefined, { basis: 'typical', typical: { at: now + 14 * MIN, from: now + 12 * MIN, to: now + 17 * MIN, samples: 23, measured: { on: 'month' } }, window: { from: now + 12 * MIN + 5000, to: now + 17 * MIN }, epochMs: now + 14 * MIN }) },
    { name: 'metro', trip: trip(METRO), next: bus(now, METRO, 3) },
    { name: 'last bus today', trip: both, next: bus(now, B380, 34), card: { news: 'homeLastToday' }, rest: ['widgetTomorrow', '07:17'] },
    { name: 'first bus tomorrow', trip: both, next: bus(now, B380, 584), card: { news: 'homeFirstBusTomorrow', anotherDay: true } },
    { name: 'loading', trip: both, card: { isLoading: true } },
    { name: 'nothing', trip: both },
  ];
}

export function DeparturesPreview() {
  const colors = useAppColors();
  const { setLanguage } = useI18n();
  const { update } = useSettings();
  const [now] = useState(() => Date.now());
  const [followed, setFollowed] = useState<string | null>(null);
  // The app does this once its own screens are ready, and here they never are.
  useEffect(() => { void SplashScreen.hideAsync(); }, []);
  const pick = (label: string, onPress: () => void) => (
    <Pressable key={label} accessibilityRole="button" onPress={onPress} style={styles.pick}><Text style={{ color: colors.text }}>{label}</Text></Pressable>
  );
  const follow = {
    supported: true, silent: false, stop: () => setFollowed(null),
    followed: followed == null ? null : { key: followed } as FollowPlan,
    follow: (dep: EstimatedDeparture) => setFollowed(dep.key),
  };
  return (
    <FollowDemoProvider value={follow}>
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={styles.page} testID="departures-preview">
      <View style={styles.picks}>
        {(['en', 'ru', 'ka'] as const).map(language => pick(language, () => setLanguage(language)))}
        {(['light', 'dark'] as const).map(themeMode => pick(themeMode, () => update({ themeMode })))}
      </View>
      {scenes(now).map(scene => <SceneView key={scene.name} scene={scene} now={now} />)}
    </ScrollView>
    </FollowDemoProvider>
  );
}

function SceneView({ scene: { name, trip: favorite, next, card, overdue = [], later = [], nextDay, toLast, rest, open }, now }: { scene: Scene; now: number }) {
  const colors = useAppColors();
  const { t } = useI18n();
  const [opened, setOpened] = useState(open == null ? null : later[open]!.key);
  const [left, setLeft] = useState(0);
  // A tap on the name takes the first of the later buses away, as time does.
  const rows = later.slice(left);
  return (
    <View style={styles.scene} testID={`scene-${name}`}>
      <Text style={[styles.name, { color: colors.textFaint }]} onPress={() => setLeft(left + 1)} testID={`leave-${name}`}>{name}</Text>
      <NextBusCard
        dep={next && riderDeparture(next, now)} trip={favorite} isLoading={false} approach={[]} passed={[]} start={null} unseen={false}
        {...card}
        news={card?.news ? t(card.news as 'homeLastToday') : null}
      />
      <OverdueNotice deps={overdue} />
      {later.length ? (
        // As far from the edges as under the card on Buses.
        <View style={styles.later}>
          <DepartureRows
            departures={rows.map(dep => riderDeparture(dep, now))} trip={favorite}
            lastKey={toLast ? later.at(-1)!.key : null} anotherDay={nextDay} opened={opened} onOpen={setOpened}
          />
        </View>
      ) : null}
      {rest === undefined ? null : (
        <OtherBuses
          rest={rest && (typeof rest[0] === 'number'
            ? t('homeRestToday', { count: rest[0], time: rest[1] }) : t('homeRestFirst', { day: t(rest[0]), time: rest[1] }))}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  later: { paddingHorizontal: 6 },
  page: { padding: 16, paddingTop: 48, gap: 28, flexDirection: 'row', flexWrap: 'wrap' },
  picks: { flexDirection: 'row', width: '100%' },
  pick: { padding: 10 },
  scene: { width: 328, gap: 8 },
  name: { fontSize: 11 },
});
