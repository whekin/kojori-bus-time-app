import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { StyleSheet, Text, View } from 'react-native';
import { alpha } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useI18n } from '@/hooks/use-i18n';
import { transitTime } from '@/transit/model';
import type { EstimatedDeparture } from '@/transit/our-times';

/**
 * A bus whose window closed, or whose live estimate vanished just before it
 * was due, with nothing confirming it has gone. Shown above the next card for
 * a short while so a late bus never silently disappears from the screen.
 * A trip served by several routes gets one notice with a line per route.
 */
export function OverdueNotice({ deps }: { deps: readonly EstimatedDeparture[] }) {
  const colors = useAppColors();
  const { t } = useI18n();
  if (!deps.length) return null;
  const titles = deps.map((dep) => ({
    key: dep.key,
    text: t('homeOverdueTitle', {
      route: dep.boarding.route.shortName,
      time: transitTime(dep.scheduledEpochMs),
    }),
  }));
  const body = t('homeOverdueBody');
  return (
    <View
      testID="overdue-notice"
      accessible
      accessibilityRole="alert"
      accessibilityLabel={`${titles.map((title) => title.text).join('. ')}. ${body}`}
      style={[
        styles.notice,
        { backgroundColor: alpha(colors.warning, '1A') },
      ]}>
      <MaterialCommunityIcons name="bus-alert" size={22} color={colors.warning} />
      <View style={styles.copy}>
        {titles.map((title) => (
          <Text key={title.key} style={[styles.title, { color: colors.text }]} numberOfLines={2}>
            {title.text}
          </Text>
        ))}
        <Text style={[styles.detail, { color: colors.textDim }]} numberOfLines={2}>
          {body}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  copy: { flex: 1, gap: 2 },
  title: { fontSize: 15, lineHeight: 20, fontWeight: '800' },
  detail: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
});
