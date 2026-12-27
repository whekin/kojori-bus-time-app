import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useI18n } from '@/hooks/use-i18n';
import { transitTime } from '@/transit/model';
import type { TimeSources } from '@/transit/rider-departure';
import { createThemedStyles } from '@/utils/themed-styles';

/** Every time we have for one departure, best evidence first. */
export function TimeSourcesPanel({ sources }: { sources: TimeSources }) {
  const styles = getStyles(useAppColors());
  const { t, formatCount } = useI18n();
  const span = ({ from, to }: { from: number; to: number }) => {
    const [first, last] = [transitTime(from), transitTime(to)];
    return first === last ? first : `${first}–${last}`;
  };
  const { ourLive, typical, ttcLive, ttcMinutesAgo, ttcShortenedFor, timetable } = sources;
  // The time is TTC's no longer to the letter, so the line says what was done to it.
  const ttcNote = [
    ttcMinutesAgo != null && t('homeSourceAgo', { minutes: ttcMinutesAgo }),
    ttcShortenedFor && t('homeSourceShortened', { route: ttcShortenedFor }),
  ].filter(Boolean).join(', ');
  const lines = [
    ourLive && { label: t('homeSourceOurLive'), note: t('homeSourceSeen', { seconds: ourLive.seenSecondsAgo }), value: span(ourLive) },
    ttcLive != null && { label: t('homeSourceTtcLive'), note: ttcNote, value: transitTime(ttcLive) },
    typical && { label: t('homeSourceTypical'), note: formatCount('trips', typical.samples), value: span(typical) },
    { label: t('homeSourceTimetable'), value: timetable == null ? t('homeSourceNotListed') : transitTime(timetable) },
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
    </View>
  );
}

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  sources: { paddingTop: 12, gap: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
  line: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  copy: { flex: 1, minWidth: 0 },
  label: { color: C.text, fontSize: 14, lineHeight: 19, fontWeight: '600' },
  note: { color: C.textDim, fontSize: 12.5, lineHeight: 17 },
  value: { flexShrink: 0, color: C.text, fontSize: 15, lineHeight: 20, fontWeight: '700', fontVariant: ['tabular-nums'] },
}));
