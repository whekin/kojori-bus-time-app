import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { StyleSheet, Text, View } from 'react-native';
import { alpha, Fonts } from '@/constants/theme';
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
        { backgroundColor: alpha(colors.warning, '10'), borderColor: alpha(colors.warning, '40') },
      ]}>
      <View style={[styles.icon, { backgroundColor: alpha(colors.warning, '22') }]}>
        <MaterialCommunityIcons name="bus-alert" size={16} color={colors.warning} />
      </View>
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
    gap: 10,
    borderWidth: 1,
    borderRadius: 14,
    padding: 10,
    marginBottom: 10,
  },
  icon: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, gap: 3 },
  title: { fontFamily: Fonts?.sans, fontSize: 14, lineHeight: 18, fontWeight: '800' },
  detail: { fontFamily: Fonts?.sans, fontSize: 12, lineHeight: 16, fontWeight: '600' },
});
