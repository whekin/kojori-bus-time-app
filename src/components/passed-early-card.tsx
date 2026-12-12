import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { StyleSheet, Text, View } from 'react-native';

import { alpha } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useI18n } from '@/hooks/use-i18n';
import { transitTime } from '@/transit/model';
import { minutesEarly, type PassedEarlyCard } from '@/transit/passed-early';

/** A timetable slot whose bus is already gone. Shown at the top of the next bus card. */
export function PassedEarlyNotice({ card }: { card: PassedEarlyCard }) {
  const colors = useAppColors();
  const { t } = useI18n();
  const from = transitTime(card.passedFrom);
  const to = transitTime(card.passedTo);
  const scheduled = transitTime(card.scheduledAt);
  const route = card.boarding.route.shortName;
  const early = minutesEarly(card);
  const detail = [t('passedEarlyInterval', { from, to }), early >= 1 ? t('homeEarly', { minutes: early }) : null];
  return (
    <View
      testID="passed-early-card"
      accessible
      accessibilityRole="alert"
      accessibilityLabel={t('passedEarlyA11y', { route, from, to, scheduled })}
      style={[styles.notice, { backgroundColor: alpha(colors.warning, '1A') }]}>
      <MaterialCommunityIcons name="bus-clock" size={22} color={colors.warning} />
      <View style={styles.copy}>
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>
          {t('homePassedTitle', { route, time: scheduled })}
        </Text>
        <Text style={[styles.detail, { color: colors.textDim }]}>{detail.filter(Boolean).join(', ')}</Text>
        {card.timetableSource === 'weekly' ? (
          <Text style={[styles.detail, { color: colors.textDim }]}>
            {t('passedEarlyWeeklySchedule', { time: scheduled })}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10 },
  copy: { flex: 1, gap: 2 },
  title: { fontSize: 15, lineHeight: 20, fontWeight: '800' },
  detail: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
});
