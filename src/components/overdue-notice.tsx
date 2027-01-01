import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { StyleSheet, Text, View } from 'react-native';
import { useAppColors } from '@/hooks/use-app-colors';
import { useI18n } from '@/hooks/use-i18n';
import { transitTime } from '@/transit/model';
import type { EstimatedDeparture } from '@/transit/our-times';

/**
 * A bus whose window closed, or whose live estimate vanished just before it
 * was due, with nothing confirming it has gone. It stands right under the next
 * bus for a short while so a late bus never silently disappears from the screen.
 * A trip served by several routes gets a line per route.
 */
export function OverdueNotice({ deps, onHeight }: { deps: readonly EstimatedDeparture[]; onHeight?: (height: number) => void }) {
  const colors = useAppColors();
  const { t } = useI18n();
  if (!deps.length) return null;
  const lines = deps.map((dep) => ({
    key: dep.key,
    text: t('homeMayHavePassed', {
      route: dep.boarding.route.shortName,
      time: transitTime(dep.scheduledEpochMs),
    }),
  }));
  return (
    <View
      testID="overdue-notice"
      accessible
      accessibilityRole="alert"
      accessibilityLabel={lines.map(({ text }) => text).join('. ')}
      onLayout={({ nativeEvent }) => onHeight?.(nativeEvent.layout.height)}
      style={styles.notice}>
      <MaterialCommunityIcons name="bus-alert" size={20} color={colors.warning} />
      <View style={styles.copy}>
        {lines.map(({ key, text }) => (
          <Text key={key} style={[styles.line, { color: colors.text }]} numberOfLines={2} maxFontSizeMultiplier={1.4}>{text}</Text>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // In line with the rows below.
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingHorizontal: 6 },
  copy: { flex: 1 },
  line: { fontSize: 14, lineHeight: 20, fontWeight: '500' },
});
