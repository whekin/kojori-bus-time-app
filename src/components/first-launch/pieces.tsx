import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useState, type Ref } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';

import { Heading } from '@/components/heading';
import { LiveDot } from '@/components/live-dot';
import { alpha, TripFonts, type AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import type { Connection } from '@/hooks/use-connection';
import { useI18n } from '@/hooks/use-i18n';
import { useOnScreen } from '@/hooks/use-on-screen';
import { useOnboardingText } from '@/hooks/use-onboarding-text';
import type { useNearTimes } from '@/hooks/use-near-times';
import { capitalize } from '@/i18n/capitalize';
import { formatDate } from '@/i18n/dates';
import { useTransitCopy } from '@/transit/copy';
import { transitDate, shiftTransitDate, type TransitRoute } from '@/transit/model';
import { walkMinutes, type BoardRow, type RowTime } from '@/transit/near-board';
import { boardingOf, type Way } from '@/transit/network';
import { RouteTag } from '@/transit/ui';
import { createThemedStyles } from '@/utils/themed-styles';

export type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

/**
 * A button that rests under a ride. There Android's Tab and arrow keys would still find it, and Enter press it, unless it is
 * disabled: neither `focusable` nor being hidden from touches and screen readers takes a view out of their way.
 */
export function Tappable(props: Omit<React.ComponentProps<typeof Pressable>, 'disabled'>) {
  return <Pressable {...props} disabled={!useOnScreen()} />;
}

/** Whether a list scrolls. One that does is itself a stop for Android's keyboard, whose arrows would move it under a ride. */
export function useScrolls() {
  return useOnScreen() || Platform.OS !== 'android';
}

/** One calm note about what is missing, with the way on. Nothing while all is well. */
export function MissingNote({ connection, style }: { connection: Connection; style?: StyleProp<ViewStyle> }) {
  const colors = useAppColors();
  const styles = usePieces();
  const say = useOnboardingText();
  const onScreen = useOnScreen();
  if (connection === 'ok') return null;
  const offline = connection === 'offline';
  return (
    <View accessible={onScreen} accessibilityRole="alert" style={[styles.note, style]} testID={`missing-${connection}`}>
      <MaterialCommunityIcons name={offline ? 'wifi-off' : 'bus-alert'} size={22} color={colors.warning} />
      <View style={styles.fill}>
        <Text style={styles.noteTitle}>{say(offline ? 'offline' : 'silent')}</Text>
        <Text style={styles.noteText}>{say(offline ? 'offlineNote' : 'silentNote')}</Text>
      </View>
    </View>
  );
}

/** A field that is not one yet: it opens the search. */
export function FieldButton({ onPress }: { onPress: () => void }) {
  const colors = useAppColors();
  const styles = usePieces();
  const say = useOnboardingText();
  return (
    <Tappable accessibilityRole="search" onPress={onPress} testID="find-field" style={({ pressed }) => [styles.field, pressed && styles.pressed]}>
      <MaterialCommunityIcons name="magnify" size={22} color={colors.textFaint} />
      <Text style={styles.fieldHint} numberOfLines={1} maxFontSizeMultiplier={1.3}>{say('field')}</Text>
    </Tappable>
  );
}

export function SearchInput({ value, onChange, hint, quiet = false, digits = false, autoFocus = false, onFocus, testID, ref }: {
  value: string;
  onChange: (text: string) => void;
  hint: string;
  /** Inside a list, where it only narrows it. */
  quiet?: boolean;
  digits?: boolean;
  autoFocus?: boolean;
  onFocus?: () => void;
  testID?: string;
  ref?: Ref<React.ComponentRef<typeof TextInput>>;
}) {
  const colors = useAppColors();
  const styles = usePieces();
  const { t } = useI18n();
  const onScreen = useOnScreen();
  const [focused, setFocused] = useState(false);
  return (
    <View style={[quiet ? styles.filter : styles.field, focused && styles.focused]}>
      <MaterialCommunityIcons name="magnify" size={quiet ? 20 : 22} color={colors.textFaint} />
      <TextInput
        ref={ref}
        value={value}
        editable={onScreen}
        onChangeText={onChange}
        placeholder={hint}
        placeholderTextColor={colors.textFaint}
        accessibilityLabel={hint}
        inputMode={digits ? 'numeric' : 'text'}
        autoFocus={autoFocus}
        autoCorrect={false}
        autoCapitalize="none"
        autoComplete="off"
        returnKeyType="search"
        maxFontSizeMultiplier={1.3}
        onFocus={() => { setFocused(true); onFocus?.(); }}
        onBlur={() => setFocused(false)}
        testID={testID}
        style={styles.input}
      />
      {value ? (
        <Tappable accessibilityRole="button" accessibilityLabel={t('commonClear')} hitSlop={12} onPress={() => onChange('')}>
          <MaterialCommunityIcons name="close-circle" size={20} color={colors.textFaint} />
        </Tappable>
      ) : null}
    </View>
  );
}

/** Rows drawn as one rounded card. */
export function Rows({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[usePieces().rows, style]}>{children}</View>;
}

export function Row({ first = false, left, title, note, noteIcon, right, label, onPress, testID, rail }: {
  first?: boolean;
  left?: React.ReactNode;
  title: string;
  note?: React.ReactNode;
  noteIcon?: IconName;
  right?: React.ReactNode;
  /** What a screen reader says for the whole row. */
  label: string;
  onPress: () => void;
  testID?: string;
  /** Drawn on the line of a route, with the row's place on it. */
  rail?: { first: boolean; last: boolean; color: string };
}) {
  const colors = useAppColors();
  const styles = usePieces();
  return (
    <Tappable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [styles.row, !first && styles.ruled, rail && styles.railRow, pressed && { backgroundColor: colors.surfaceHigh }]}>
      {rail ? (
        <View style={styles.rail}>
          <View style={[styles.railLine, { backgroundColor: alpha(rail.color, '66') }, rail.first && styles.railFirst, rail.last && styles.railLast]} />
          <View style={[styles.railDot, { borderColor: rail.color }]} />
        </View>
      ) : left}
      <View style={[styles.fill, rail && styles.railWords]}>
        {/* "IV M/D" stays in one piece. */}
        <Text style={styles.rowTitle}>{title.replaceAll('/', '/\u2060')}</Text>
        {note ? (
          <Text style={styles.rowNote}>
            {noteIcon ? <MaterialCommunityIcons name={noteIcon} size={14} color={colors.textDim} /> : null}
            {noteIcon ? '\u200A' : null}
            {note}
          </Text>
        ) : null}
      </View>
      {right ?? <MaterialCommunityIcons name="chevron-right" size={20} color={colors.textFaint} />}
    </Tappable>
  );
}

/** The numbers of a row on their colours: one line, or 380 and 316 one over the other. */
export function WayTags({ ways }: { ways: Way[] }) {
  const { ttcLocale } = useI18n();
  const trip = { id: '', title: '', boardings: ways.map(way => boardingOf(way, way.stops[0]!, ttcLocale)) };
  return <View style={staticStyles.tags}>{ways.map(way => <RouteTag key={way.key} route={way.route} trip={trip} />)}</View>;
}

export function LineTag({ route }: { route: TransitRoute }) {
  return <RouteTag route={route} trip={{ id: '', title: '', boardings: [{ route, pattern: { patternSuffix: '', headsign: '' }, stop: { id: '', label: '' } }] }} />;
}

/** Where a time comes from, in words, with its day when it is not today's. */
export function useTimeSource() {
  const { t, resolvedLanguage } = useI18n();
  const say = useOnboardingText();
  return ({ source, live, minutes }: Pick<RowTime, 'source' | 'live' | 'minutes'>, now: number, at = now + minutes * 60_000) => {
    const label = capitalize({
      live: t('homeSourceTtcLive'), previous: say('previousEstimate'), forecast: t('homeSourceOurLive'),
      typical: t('homeUsualTime'), timetable: t('homeSourceTimetable'), waiting: t('homeNotLeft'),
    }[source ?? (live ? 'live' : 'timetable')]);
    const date = transitDate(at), today = transitDate(now);
    if (date <= today) return label;
    const day = date === shiftTransitDate(today, 1) ? t('widgetTomorrow')
      : formatDate(new Date(`${date}T12:00:00`), resolvedLanguage, { month: 'short', day: 'numeric' });
    return `${day} · ${label}`;
  };
}

/** The same for a row of the list, or that nobody knows its time. */
export function useRowSource({ timeOf, unknown, browsing, now }: Pick<ReturnType<typeof useNearTimes>, 'timeOf' | 'unknown' | 'browsing' | 'now'>) {
  const say = useOnboardingText();
  const describe = useTimeSource();
  return (row: BoardRow) => {
    const time = timeOf(row);
    if (!browsing) return null;
    return time ? describe(time, now) : unknown(row) ? say('unknownTime') : null;
  };
}

/** Whole minutes in words, for the eye and for a screen reader. */
export function useMinutes() {
  const { t } = useI18n();
  return ({ minutes, clock }: RowTime) => clock ?? (minutes < 1 ? t('commonNow') : t('widgetCountdownCompactMinutes', { minutes: Math.floor(minutes) }));
}

/** How long until the bus, green with a dot when somebody sees it. */
export function RowMinutes({ time }: { time: RowTime }) {
  const styles = usePieces();
  const text = useMinutes()(time);
  const [, figure = '', unit = text] = /^(\d+(?::\d+)?)\s*(.*)$/.exec(text) ?? [];
  return (
    <View style={styles.minutes}>
      {time.live ? <LiveDot /> : null}
      <Text style={[styles.figure, time.live && styles.live]} numberOfLines={1} maxFontSizeMultiplier={1.4}>
        {figure}
        <Text style={styles.unit}>{figure && unit ? ` ${unit}` : unit}</Text>
      </Text>
    </View>
  );
}

export function useWalk() {
  const { t } = useI18n();
  const copy = useTransitCopy();
  const say = useOnboardingText();
  /** Minutes on foot, or kilometres when nobody would walk. `spoken` says that it is a walk. */
  return (meters: number) => {
    if (meters >= 2_000) {
      const far = copy('tripKm', { km: (meters / 1000).toFixed(1) });
      return { text: far, spoken: far, onFoot: false };
    }
    const minutes = walkMinutes(meters);
    return { text: t('widgetCountdownCompactMinutes', { minutes }), spoken: say('walk', { n: minutes }), onFoot: true };
  };
}

export function SectionTitle({ children }: { children: string }) {
  return <Heading accessibilityRole="header" style={usePieces().section}>{children}</Heading>;
}

/** A quiet way on, under a list. */
export function LinkButton({ icon, label, onPress, dark = false, testID }: {
  icon: IconName;
  label: string;
  onPress: () => void;
  /** In the colour of text, for one that is not what the screen is about. */
  dark?: boolean;
  testID?: string;
}) {
  const colors = useAppColors();
  const styles = usePieces();
  return (
    <Tappable accessibilityRole="button" onPress={onPress} testID={testID} style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
      <MaterialCommunityIcons name={icon} size={20} color={colors.primary} />
      <Text style={[styles.linkText, dark && { color: colors.text }]}>{label}</Text>
    </Tappable>
  );
}

export function Chip({ icon, label, onPress, testID }: { icon?: IconName; label: string; onPress: () => void; testID?: string }) {
  const colors = useAppColors();
  const styles = usePieces();
  return (
    <Tappable accessibilityRole="button" onPress={onPress} testID={testID} style={({ pressed }) => [styles.chip, pressed && { backgroundColor: colors.surfaceHigh }]}>
      {icon ? <MaterialCommunityIcons name={icon} size={18} color={colors.primary} /> : null}
      <Text style={styles.chipText}>{label}</Text>
    </Tappable>
  );
}

const staticStyles = StyleSheet.create({ tags: { gap: 4 } });

const getPieces = createThemedStyles((C: AppColors) => StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.6 },
  note: { flexDirection: 'row', gap: 11, paddingHorizontal: 14, paddingVertical: 11, borderRadius: 18, backgroundColor: alpha(C.warning, '1F') },
  noteTitle: { color: C.text, fontSize: 14.5, lineHeight: 20, fontWeight: '800' },
  noteText: { color: C.text, fontSize: 13.5, lineHeight: 19, fontWeight: '500' },
  field: {
    minHeight: 52, borderRadius: 26, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10,
    borderWidth: 1.5, borderColor: C.borderStrong, backgroundColor: C.surface,
  },
  fieldHint: { flex: 1, color: C.textFaint, fontSize: 16, lineHeight: 22, fontWeight: '600' },
  filter: {
    minHeight: 46, borderRadius: 23, paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', gap: 9,
    borderWidth: 1.5, borderColor: C.surfaceHigh, backgroundColor: C.surfaceHigh,
  },
  focused: { borderColor: C.primary },
  input: {
    flex: 1, minWidth: 0, minHeight: 44, paddingVertical: 0, color: C.text, fontSize: 16, fontWeight: '600',
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' as never } : null),
  },
  rows: { borderRadius: 22, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface, overflow: 'hidden' },
  row: { minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 12, paddingRight: 14, paddingVertical: 10 },
  ruled: { borderTopWidth: 1, borderTopColor: C.border },
  rowTitle: { color: C.text, fontSize: 16, lineHeight: 21, fontWeight: '700' },
  rowNote: { color: C.textDim, fontSize: 13, lineHeight: 18, fontWeight: '600' },
  railRow: { minHeight: 54, paddingLeft: 14, paddingVertical: 0 },
  railWords: { paddingVertical: 7 },
  rail: { width: 16, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  railLine: { position: 'absolute', top: -1, bottom: 0, width: 4 },
  railFirst: { top: '50%' },
  railLast: { bottom: '50%' },
  railDot: { width: 14, height: 14, borderRadius: 7, borderWidth: 3, backgroundColor: C.surface },
  minutes: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  figure: { color: C.text, fontFamily: TripFonts.clock, fontSize: 20, lineHeight: 26, fontVariant: ['tabular-nums'] },
  live: { color: C.live },
  unit: { fontSize: 13, fontWeight: '700' },
  section: { color: C.text, fontSize: 15.5, lineHeight: 21, fontWeight: '800', paddingHorizontal: 6 },
  link: { minHeight: 48, paddingHorizontal: 14, borderRadius: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  linkText: { flexShrink: 1, color: C.primary, fontSize: 15, lineHeight: 21, fontWeight: '700', textAlign: 'center' },
  chip: {
    maxWidth: '100%',
    minHeight: 44, paddingHorizontal: 15, paddingVertical: 8, borderRadius: 22, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface,
    flexDirection: 'row', alignItems: 'center', gap: 7,
  },
  chipText: { flexShrink: 1, color: C.text, fontSize: 14.5, lineHeight: 20, fontWeight: '700', fontVariant: ['tabular-nums'] },
}));

export function usePieces() {
  return getPieces(useAppColors());
}
