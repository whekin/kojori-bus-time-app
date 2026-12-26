import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';

import { alpha, type AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { showNotice } from '@/hooks/use-hints';
import { useI18n } from '@/hooks/use-i18n';
import { useOnboardingText } from '@/hooks/use-onboarding-text';
import { fillFromNetwork } from '@/hooks/use-take-trip';
import { alsoGoesThere } from '@/transit/companions';
import { useFavorites } from '@/transit/favorites';
import { reverseTrip, tripRoutes, type Favorite } from '@/transit/model';
import { useNetwork } from '@/transit/use-network';
import { createThemedStyles } from '@/utils/themed-styles';

/** Beside the trip's only line: another one from the same stop that goes to the same place. One tap makes them one trip. */
export function AlsoGoes({ trip }: { trip: Favorite }) {
  const styles = getStyles(useAppColors());
  const say = useOnboardingText();
  const { ttcLocale } = useI18n();
  const network = useNetwork();
  const client = useQueryClient();
  const { state, save, select } = useFavorites();
  const single = tripRoutes(trip).length === 1;
  const found = useMemo(
    () => single && network ? alsoGoesThere(network.network, trip, state.favorites, ttcLocale) : null,
    [network, single, state.favorites, trip, ttcLocale],
  );
  if (!found) return null;
  const { back } = found;
  function add() {
    const before = back && reverseTrip(trip, state.favorites);
    if (back) save(back);
    save(found!.trip);
    void fillFromNetwork(client, back ? [found!.trip, back] : [found!.trip], ttcLocale);
    showNotice({
      kind: 'also',
      undo() {
        if (before) save(before);
        save(trip);
        select(trip.id);
      },
    });
  }
  const label = say('goesToo', { n: found.way.route.shortName });
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`+ ${label}`} hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }} onPress={add} testID="also-goes" style={({ pressed }) => [styles.tag, pressed && { opacity: 0.7 }]}>
      <Text style={styles.text} numberOfLines={1} maxFontSizeMultiplier={1.3}>+ {label}</Text>
    </Pressable>
  );
}

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  tag: {
    minHeight: 34, paddingHorizontal: 11, borderRadius: 17, justifyContent: 'center', flexShrink: 1,
    backgroundColor: alpha(C.surface, 'E0'), borderWidth: 2, borderStyle: 'dashed', borderColor: C.textFaint,
  },
  text: { color: C.text, fontSize: 13, lineHeight: 18, fontWeight: '700' },
}));
