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
 */
export function OverdueNotice({ dep }: { dep: EstimatedDeparture }) {
  const colors = useAppColors();
  const { t } = useI18n();
  const route = dep.boarding.route.shortName;
  const time = transitTime(dep.scheduledEpochMs);
  const title = t('homeOverdueTitle', { route, time });
  const body = t('homeOverdueBody');
  return (
    <View
      testID="overdue-notice"
      accessible
      accessibilityLabel={`${title}. ${body}`}
      style={[
        styles.notice,
        { backgroundColor: alpha(colors.warning, '10'), borderColor: alpha(colors.warning, '40') },
      ]}>
      <View style={[styles.icon, { backgroundColor: alpha(colors.warning, '22') }]}>
        <MaterialCommunityIcons name="bus-alert" size={16} color={colors.warning} />
      </View>
      <View style={styles.copy}>
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>
          {title}
        </Text>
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
