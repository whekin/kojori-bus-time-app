import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { StyleSheet, Text, View } from 'react-native';

import { alpha } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useI18n } from '@/hooks/use-i18n';
import { transitTime } from '@/transit/model';
import type { PassedEarly } from '@/transit/passed-early';

/**
 * A departure whose bus is already gone, at the top of the next bus card. One
 * that left earlier than the app said stands out; one that came when it usually
 * does, only before the timetable, is told quietly.
 */
export function PassedEarlyNotice({ card }: { card: PassedEarly }) {
  const colors = useAppColors();
  const { t } = useI18n();
  const from = transitTime(card.passedFrom);
  const to = transitTime(card.passedTo);
  const { unexpected, minutesEarly: minutes } = card;
  const title = t('homePassedTitle', { route: card.boarding.route.shortName, time: transitTime(card.scheduledAt) });
  const detail = [
    from === to ? t('passedEarlyAround', { time: to }) : t('passedEarlyInterval', { from, to }),
    t(unexpected ? 'homeEarly' : 'passedEarlyAsUsual', { minutes }),
  ].join(', ');
  return (
    <View
      testID="passed-early-card"
      accessible
      accessibilityRole="alert"
      accessibilityLabel={`${title}. ${detail}`}
      style={[styles.notice, { backgroundColor: unexpected ? alpha(colors.warning, '1A') : colors.surfaceHigh }]}>
      <MaterialCommunityIcons name="bus-clock" size={22} color={unexpected ? colors.warning : colors.textDim} />
      <View style={styles.copy}>
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>{title}</Text>
        <Text style={[styles.detail, { color: colors.textDim }]}>{detail}</Text>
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
