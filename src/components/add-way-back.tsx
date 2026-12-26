import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { HintBubble } from '@/components/hint-bubble';
import { alpha, type AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useHint } from '@/hooks/use-hints';
import { useOnScreen } from '@/hooks/use-on-screen';
import { useOnboardingText } from '@/hooks/use-onboarding-text';
import { otherWay } from '@/transit/companions';
import { useTransitCopy } from '@/transit/copy';
import type { Favorite } from '@/transit/model';
import { useTripUi } from '@/transit/trip-ui';
import { useNetwork } from '@/transit/use-network';
import { createThemedStyles } from '@/utils/themed-styles';

/** Whether a trip without a way back can have one: a line that only goes round cannot. */
function useCanGoBack(trip: Favorite) {
  const network = useNetwork();
  return network != null && otherWay(network.network, trip) != null;
}

/** ⇄ for a trip that has no way back yet: dashed, with a plus. */
export function AddWayBack({ trip }: { trip: Favorite }) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const copy = useTransitCopy();
  const { openEditor } = useTripUi();
  if (!useCanGoBack(trip)) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={copy('tripReturnAdd')}
      hitSlop={6}
      onPress={() => openEditor({ reverseOf: trip.id })}
      testID="add-way-back"
      style={({ pressed }) => [styles.button, pressed && { backgroundColor: colors.surfaceHigh }]}>
      <MaterialCommunityIcons name="swap-horizontal" size={25} color={colors.text} />
      <View style={styles.plus}><MaterialCommunityIcons name="plus" size={14} color={colors.bg} /></View>
    </Pressable>
  );
}

/** A few seconds after the first trip: that it can be turned around, and where. */
const AFTER_MS = 2_500;

export function WayBackHint({ trip, top }: { trip: Favorite; top: number }) {
  const say = useOnboardingText();
  const copy = useTransitCopy();
  const { openEditor } = useTripUi();
  const onScreen = useOnScreen();
  const can = useCanGoBack(trip);
  const [shown, close] = useHint('back', can && onScreen, AFTER_MS);
  if (!shown) return null;
  return (
    <HintBubble
      testID="hint-back"
      title={say('goingBack')}
      text={say('addBack')}
      tip="up"
      tipAt={{ right: 20 }}
      actions={[
        {
          label: say('add'), main: true, testID: 'hint-back-add',
          onPress() {
            close();
            openEditor({ reverseOf: trip.id });
          },
        },
        { label: copy('tripNotNow'), onPress: close, testID: 'hint-back-later' },
      ]}
      style={{ position: 'absolute', top, right: 12, maxWidth: 304 }}
    />
  );
}

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  button: {
    width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center',
    backgroundColor: alpha(C.surface, 'B8'), borderWidth: 2, borderStyle: 'dashed', borderColor: C.textFaint,
  },
  plus: { position: 'absolute', right: -7, top: -9, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: C.primary },
}));
