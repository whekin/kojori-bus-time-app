import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { ExitPicker } from '@/components/exit-picker';
import { Heading } from '@/components/heading';
import { RetryButton } from '@/components/retry-button';
import type { AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useI18n } from '@/hooks/use-i18n';
import type { RiddenTrip } from '@/hooks/use-ride';
import type { StopInfo } from '@/services/ttc';
import type { Favorite } from '@/transit/model';
import { createThemedStyles } from '@/utils/themed-styles';

/** Where the rider gets off, in one line: a tap names the stop or another one, the cross takes it away. Never asked for. */
export function ExitRow({ trip, onChange, here, testID = 'exit-row' }: {
  trip: Favorite;
  onChange: (exit: StopInfo | null) => void;
  testID?: string;
  /** The stop on the map that is looked at, to get off right there. */
  here?: { stop: StopInfo; /** Whether something goes there from where the trip is boarded. */ reached: boolean; onPick: () => void };
}) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const { t, localizedStopName } = useI18n();
  const [picking, setPicking] = useState(false);
  const { exit } = trip;
  const isHere = here != null && exit?.id === here.stop.id;
  const line = isHere ? t('exitIsHere') : exit ? t('exitTo', { stop: localizedStopName(exit) }) : t('exitChoose');
  return (
    <View style={styles.row} testID={testID}>
      {here && !isHere ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !here.reached }}
          disabled={!here.reached}
          hitSlop={{ top: 3, bottom: 3 }}
          onPress={here.onPick}
          testID="exit-here"
          style={({ pressed }) => [styles.here, pressed && styles.pressed, !here.reached && styles.off]}>
          <Text style={styles.hereText} numberOfLines={1} maxFontSizeMultiplier={1.3}>{t('exitHere')}</Text>
        </Pressable>
      ) : null}
      {here && !isHere && !exit ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={exit ? `${line}. ${t('exitChange')}` : line}
          hitSlop={{ top: 3, bottom: 3 }}
          onPress={() => setPicking(true)}
          testID="exit-choose"
          style={({ pressed }) => [styles.line, pressed && styles.pressed]}>
          <MaterialCommunityIcons name="flag-checkered" size={18} color={exit ? colors.primary : colors.textDim} />
          {/* Beside the button there is room for the name alone. */}
          <Text style={[styles.text, exit && styles.set]} numberOfLines={1} maxFontSizeMultiplier={1.4}>{here && !isHere && exit ? localizedStopName(exit) : line}</Text>
          {here && !isHere ? null : <MaterialCommunityIcons name="chevron-right" size={18} color={colors.textFaint} />}
        </Pressable>
      )}
      {exit ? (
        <Pressable accessibilityRole="button" accessibilityLabel={t('exitRemove')} hitSlop={4} onPress={() => onChange(null)} testID="exit-clear" style={({ pressed }) => [styles.clear, pressed && styles.pressed]}>
          <MaterialCommunityIcons name="close" size={18} color={colors.textDim} />
        </Pressable>
      ) : null}
      {picking ? <ExitPicker trip={trip} onPick={onChange} onClose={() => setPicking(false)} /> : null}
    </View>
  );
}

/** Why no bus is told of, or null when some go to the exit. */
export function useExitTrouble() {
  const { t, localizedStopName } = useI18n();
  return ({ trouble, leftOut }: Pick<RiddenTrip, 'trouble' | 'leftOut'>, exit: StopInfo | undefined): { title: string; note?: string } | null => {
    if (!exit || !trouble || trouble === 'reading') return null;
    const stop = localizedStopName(exit);
    if (trouble === 'failed') return { title: t('exitFailed', { stop }) };
    if (trouble === 'unknown') return { title: t('exitUnknown', { stop }), note: t('exitUnknownNote') };
    if (trouble === 'here') return { title: t('exitIsHere'), note: t('exitNoneNote') };
    if (trouble === 'none') return { title: t('exitNone', { stop }), note: t('exitNoneNote') };
    return { title: t('exitLeftOut', { stop, routes: [...new Set(leftOut.map(({ shortName }) => shortName))].join(', ') }), note: t('exitNoneNote') };
  };
}

/** Stands in place of the buses where none goes to the exit: not one that goes elsewhere. */
export function NoRide({ ride, exit }: { ride: Pick<RiddenTrip, 'trouble' | 'leftOut' | 'retry'>; exit: StopInfo }) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const said = useExitTrouble()(ride, exit);
  return (
    <View style={styles.card} testID={said ? `no-ride-${ride.trouble}` : 'ride-reading'} accessibilityLiveRegion="polite">
      {said ? (
        <>
          <Heading style={styles.title}>{said.title}</Heading>
          {said.note ? <Text style={styles.note}>{said.note}</Text> : null}
          {ride.trouble === 'failed' ? <View style={styles.retry}><RetryButton onRetry={ride.retry} /></View> : null}
        </>
      ) : <ActivityIndicator color={colors.textDim} />}
    </View>
  );
}

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40, marginTop: 6 },
  line: { flexShrink: 1, flexGrow: 1, minWidth: 0, minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 7 },
  text: { flexShrink: 1, color: C.textDim, fontSize: 14.5, lineHeight: 21, fontWeight: '700' },
  set: { color: C.text },
  here: { flexShrink: 0, minHeight: 40, paddingHorizontal: 14, borderRadius: 20, flexDirection: 'row', alignItems: 'center', backgroundColor: C.surfaceHigh },
  hereText: { color: C.text, fontSize: 14.5, lineHeight: 21, fontWeight: '800' },
  clear: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  card: { minHeight: 96, justifyContent: 'center', padding: 16, gap: 6, borderRadius: 24, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border },
  title: { color: C.text, fontSize: 17, lineHeight: 24, fontWeight: '800' },
  note: { color: C.textDim, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  retry: { flexDirection: 'row', paddingTop: 4 },
  pressed: { opacity: 0.6 },
  off: { opacity: 0.4 },
}));
