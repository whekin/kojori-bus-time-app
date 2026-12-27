import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { StyleSheet, Text, View } from 'react-native';

import { alpha } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useNotServed } from '@/hooks/use-not-served';
import type { Boarding } from '@/transit/model';

/** Buses leave this stop out at present, whatever TTC's timetable says; see detours.ts. */
export function NotServedNotice({ boardings }: { boardings: readonly Boarding[] }) {
  const colors = useAppColors();
  const { notServed, servedNearest } = useNotServed();
  return boardings.map(boarding => {
    const [title, detail] = [notServed(boarding), servedNearest(boarding)];
    return (
      <View
        key={`${boarding.route.id}/${boarding.pattern.patternSuffix}`}
        testID="not-served"
        accessible
        accessibilityRole="alert"
        accessibilityLabel={[title, detail].filter(Boolean).join('. ')}
        style={[styles.notice, { backgroundColor: alpha(colors.warning, '1A') }]}>
        <MaterialCommunityIcons name="bus-alert" size={22} color={colors.warning} />
        <View style={styles.copy}>
          <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
          {detail ? <Text style={[styles.detail, { color: colors.textDim }]}>{detail}</Text> : null}
        </View>
      </View>
    );
  });
}

const styles = StyleSheet.create({
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 12 },
  copy: { flex: 1, gap: 2 },
  title: { fontSize: 15, lineHeight: 21, fontWeight: '800' },
  detail: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
});
