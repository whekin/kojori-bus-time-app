import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { createContext, useContext } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Heading } from '@/components/heading';
import { useAppColors } from '@/hooks/use-app-colors';
import { useI18n } from '@/hooks/use-i18n';
import { LEADS, type LeadMinutes } from '@/transit/web-push';

export const ReminderSettingsContext = createContext<{
  lead: LeadMinutes;
  update: (minutes: LeadMinutes) => void;
  active: boolean;
} | null>(null);

export function LeadPicker({ value, options = LEADS, onChange, disabled }: {
  value: LeadMinutes; options?: readonly LeadMinutes[]; onChange: (lead: LeadMinutes) => void; disabled?: boolean;
}) {
  const colors = useAppColors();
  const { formatDuration, t } = useI18n();
  return (
    <View style={[styles.track, { backgroundColor: colors.surfaceHigh }]} accessibilityRole="radiogroup" accessibilityLabel={t('pushTitle')}>
      {options.map(minutes => {
        const selected = minutes === value;
        return (
          <Pressable key={minutes} testID={`lead-${minutes}`} accessibilityRole="radio" accessibilityState={{ checked: selected }}
            accessibilityLabel={formatDuration('minute', minutes)} disabled={disabled} onPress={() => onChange(minutes)}
            style={[styles.item, selected && { backgroundColor: colors.primary }]}>
            <Text style={[styles.number, { color: selected ? colors.bg : colors.text }]}>{minutes}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ReminderSettings() {
  const settings = useContext(ReminderSettingsContext);
  const colors = useAppColors();
  const { t } = useI18n();
  if (!settings) return null;
  return (
    <View testID="reminder-settings" style={[styles.settings, { borderTopColor: colors.border }]}>
      <View style={styles.row}>
        <MaterialCommunityIcons name="bell-outline" size={21} color={colors.primary} />
        <Heading style={[styles.label, { color: colors.text }]}>{t('pushLead', { minutes: settings.lead })}</Heading>
      </View>
      <LeadPicker value={settings.lead} onChange={settings.update} />
      {settings.active && <Text style={[styles.note, { color: colors.textDim }]}>{t('pushNewOnly')}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  settings: { padding: 14, gap: 9, borderTopWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  label: { flex: 1, fontSize: 17, lineHeight: 22, fontWeight: '800' },
  note: { fontSize: 13, lineHeight: 18 },
  track: { flexDirection: 'row', padding: 3, borderRadius: 22 },
  item: { flex: 1, minHeight: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 20 },
  number: { fontSize: 15, fontWeight: '800' },
});
