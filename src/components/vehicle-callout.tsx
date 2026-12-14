import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import type { TransitRoute } from '@/transit/model';
import { transitModeIcon } from '@/transit/ui';
import { createThemedStyles } from '@/utils/themed-styles';

/** What a tapped bus says about itself: where it goes and when it reaches the rider. */
export function VehicleCallout({ route, accent, title, subtitle }: {
  route: Pick<TransitRoute, 'mode' | 'shortName'>;
  accent: string;
  title: string;
  subtitle: string;
}) {
  const styles = getStyles(useAppColors());
  return (
    <View style={styles.card}>
      <View style={[styles.icon, { backgroundColor: accent }]}>
        <MaterialCommunityIcons name={transitModeIcon(route)} size={22} color="#FFFFFF" />
      </View>
      <View style={styles.copy}>
        <Text style={styles.title} numberOfLines={2}>{title}</Text>
        <Text style={styles.subtitle} numberOfLines={2}>{subtitle}</Text>
      </View>
    </View>
  );
}

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  card: {
    width: 260,
    minHeight: 72,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: C.border,
    paddingHorizontal: 15,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: `${C.panel}F2`,
    boxShadow: '0px 5px 14px rgba(0, 0, 0, 0.22)',
  },
  icon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  copy: { flex: 1, minWidth: 0, gap: 3 },
  title: { color: C.text, fontSize: 17, lineHeight: 21, fontWeight: '800' },
  subtitle: { color: C.textDim, fontSize: 13, lineHeight: 16, fontWeight: '600' },
}));
