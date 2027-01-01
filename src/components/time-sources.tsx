import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { fitApart, labelStart } from '@/components/bar-labels';
import type { AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useI18n } from '@/hooks/use-i18n';
import { capitalize } from '@/i18n/capitalize';
import { formatDate } from '@/i18n/dates';
import { transitTime } from '@/transit/model';
import type { RiderDeparture, TimeSources } from '@/transit/rider-departure';
import { routeColor } from '@/transit/ui';
import { createThemedStyles } from '@/utils/themed-styles';

function span({ from, to }: { from: number; to: number }) {
  const [first, last] = [transitTime(from), transitTime(to)];
  return first === last ? first : `${first}–${last}`;
}

/** Every time we have for one departure, best evidence first. */
export function TimeSourcesPanel({ dep: { route, sources } }: { dep: Pick<RiderDeparture, 'route' | 'sources'> }) {
  const styles = getStyles(useAppColors());
  const { t } = useI18n();
  const { ourLive, typical, ttcLive, ttcMinutesAgo, ttcShortenedFor, timetable } = sources;
  // The time is TTC's no longer to the letter, so the line says what was done to it.
  const ttcNote = [
    ttcMinutesAgo != null && t('homeSourceAgo', { minutes: ttcMinutesAgo }),
    ttcShortenedFor && t('homeSourceShortened', { route: ttcShortenedFor }),
  ].filter(Boolean).join(', ');
  const lines = [
    ourLive && { label: t('homeSourceOurLive'), note: t('homeSourceSeen', { seconds: ourLive.seenSecondsAgo }), value: span(ourLive) },
    ttcLive != null && { label: t('homeSourceTtcLive'), note: ttcNote, value: transitTime(ttcLive) },
    // Against a usual time it stands on the bar.
    !(typical && timetable != null) && { label: t('homeSourceTimetable'), value: timetable == null ? t('homeSourceNotListed') : transitTime(timetable) },
  ].filter(line => !!line);
  return (
    <View style={styles.sources}>
      {lines.map(({ label, note, value }) => (
        <View key={label} style={styles.line} accessible>
          <View style={styles.copy}>
            <Text style={styles.label}>{label}</Text>
            {note ? <Text style={styles.note}>{note}</Text> : null}
          </View>
          <Text style={styles.value}>{value}</Text>
        </View>
      ))}
      {typical && timetable != null ? <UsualTime usual={typical} timetable={timetable} route={route} /> : null}
    </View>
  );
}

/** How much of the bar's width is left free at both ends. */
const BAR_SIDE = 0.08;

/**
 * When a bus usually comes, against TTC's time for it: as a bar, and in words with what that rests on. TTC stands above
 * the bar, the window's ends below it and the most frequent time lower still, so that close marks never write over each other.
 */
function UsualTime({ usual, timetable, route }: {
  usual: NonNullable<TimeSources['typical']>;
  timetable: number;
  route: RiderDeparture['route'];
}) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const { t, formatCount, resolvedLanguage } = useI18n();
  const [width, setWidth] = useState(0);
  const [ends, setEnds] = useState({ from: 0, to: 0 });

  const first = Math.min(usual.from, timetable);
  const length = Math.max(usual.to, timetable) - first || 1;
  const place = (at: number) => BAR_SIDE + ((at - first) / length) * (1 - 2 * BAR_SIDE);
  const left = (at: number) => `${place(at) * 100}%` as const;
  const mark = (at: number) => place(at) * width;
  const color = routeColor(route, colors);

  const { measured, samples } = usual;
  const window = span(usual);
  const [from, to] = [transitTime(usual.from), transitTime(usual.to)];
  const apart = from !== to && fitApart([mark(usual.from), mark(usual.to)], [ends.from, ends.to], width);
  const trips = formatCount('trips', samples).replace(/(\d) /, '$1\u00A0');
  const since = 'since' in measured && {
    trips,
    route: route.shortName,
    // Georgian months change with their endings; cut short they only take one.
    date: formatDate(new Date(measured.since), resolvedLanguage, { day: 'numeric', month: resolvedLanguage === 'ka' ? 'short' : 'long', timeZone: 'UTC' }).replace(' ', '\u00A0'),
  };
  const words = since ? capitalize(t(measured.on === 'line' ? 'homeUsualLine' : 'homeUsualMoved', since))
    : measured.on === 'month' ? `${t('homeUsualMonth')} ${capitalize(trips)}.` : t('homeUsualServer', { trips });

  return (
    <View accessible accessibilityLabel={`${t('homeUsualOften', { window, time: transitTime(usual.at) })} ${t('homeSourceTimetable')}: ${transitTime(timetable)}. ${words}`}>
      <View style={styles.bar} onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
        <Label mark={mark(timetable)} bar={width}>{`TTC ${transitTime(timetable)}`}</Label>
        <View style={styles.room}>
          <View style={styles.track} />
          <View style={[styles.window, { left: left(usual.from), width: `${(place(usual.to) - place(usual.from)) * 100}%`, backgroundColor: color }]} />
          <View style={[styles.most, { left: left(usual.at), backgroundColor: color }]} />
          <View style={[styles.planned, { left: left(timetable) }]} />
        </View>
        {/* Both ends are measured even while one label stands for them. */}
        <View>
          <Label mark={mark(usual.from)} bar={width} hidden={!apart} onWidth={wide => setEnds(was => ({ ...was, from: wide }))}>{from}</Label>
          <View style={styles.over}><Label mark={mark(usual.to)} bar={width} hidden={!apart} onWidth={wide => setEnds(was => ({ ...was, to: wide }))}>{to}</Label></View>
          {apart ? null : <View style={styles.over}><Label mark={(mark(usual.from) + mark(usual.to)) / 2} bar={width}>{window}</Label></View>}
        </View>
        <View style={styles.below}><Label mark={mark(usual.at)} bar={width} strong>{t('homeUsualMost', { time: transitTime(usual.at) })}</Label></View>
      </View>
      <Text style={styles.words}>{words}</Text>
    </View>
  );
}

/** Written at a mark of the bar, as close to its middle as the bar's ends allow. */
function Label({ mark, bar, strong = false, hidden = false, onWidth, children }: {
  mark: number;
  bar: number;
  strong?: boolean;
  hidden?: boolean;
  onWidth?: (width: number) => void;
  children: string;
}) {
  const styles = getStyles(useAppColors());
  const [width, setWidth] = useState(0);
  return (
    <Text
      onLayout={({ nativeEvent: { layout } }) => {
        setWidth(layout.width);
        onWidth?.(layout.width);
      }}
      style={[styles.atMark, strong && styles.strong, { left: labelStart(mark, width, bar), opacity: hidden || !width || !bar ? 0 : 1 }]}
      numberOfLines={1}
      maxFontSizeMultiplier={1.3}>
      {children}
    </Text>
  );
}

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  sources: { paddingTop: 2, gap: 10 },
  line: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  copy: { flex: 1, minWidth: 0 },
  label: { color: C.text, fontSize: 14, lineHeight: 19, fontWeight: '600' },
  note: { color: C.textDim, fontSize: 12.5, lineHeight: 17 },
  bar: { maxWidth: 420, paddingBottom: 6 },
  room: { height: 24, justifyContent: 'center' },
  track: { height: 4, borderRadius: 2, backgroundColor: C.border },
  window: { position: 'absolute', top: 6, height: 12, borderRadius: 6, opacity: 0.4 },
  most: { position: 'absolute', top: 3, width: 5, height: 18, marginLeft: -2.5, borderRadius: 2.5 },
  planned: { position: 'absolute', top: 0, width: 2, height: 22, marginLeft: -1, borderRadius: 1, backgroundColor: C.text },
  over: { ...StyleSheet.absoluteFill },
  below: { marginTop: 4 },
  atMark: { alignSelf: 'flex-start', color: C.textDim, fontSize: 12, lineHeight: 17, fontWeight: '500', fontVariant: ['tabular-nums'] },
  strong: { color: C.text, fontSize: 13, lineHeight: 18, fontWeight: '700' },
  words: { color: C.textDim, fontSize: 13.5, lineHeight: 19 },
  value: { flexShrink: 0, color: C.text, fontSize: 15, lineHeight: 20, fontWeight: '700', fontVariant: ['tabular-nums'] },
}));
