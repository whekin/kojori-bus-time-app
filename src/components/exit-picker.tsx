import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Keyboard, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ExitMap } from '@/components/exit-map';
import { Heading } from '@/components/heading';
import { UnderCover } from '@/components/under-cover';
import { alpha, type AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useDetours } from '@/hooks/use-detours';
import { useExitWords } from '@/hooks/use-exit-words';
import { useHistoryStep } from '@/hooks/use-history-step';
import { useI18n } from '@/hooks/use-i18n';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import type { StopInfo } from '@/services/ttc';
import { useTransitCopy } from '@/transit/copy';
import { tripStopId, tripStops, type Favorite } from '@/transit/model';
import { networkStopInfo } from '@/transit/network';
import { stopMatches } from '@/transit/network-search';
import { exitsOf, type Exit } from '@/transit/trip-exit';
import { useNetwork } from '@/transit/use-network';
import { createThemedStyles } from '@/utils/themed-styles';

/** Every stop one can ride to without a change from where the trip is boarded. Both sides of a street stand by themselves. A list, and the same on a map. */
export function ExitPicker({ trip, onPick, onClose }: { trip: Favorite; onPick: (exit: StopInfo | null) => void; onClose: () => void }) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const copy = useTransitCopy();
  const { t, ttcLocale, localizedStopName } = useI18n();
  const { nameOf, noteOf } = useExitWords();
  const detours = useDetours();
  const index = useNetwork();
  const [typed, setTyped] = useState('');
  const [onMap, setOnMap] = useState(false);
  /** From the map back to the list, which is as it was left. */
  const back = () => onMap ? setOnMap(false) : onClose();
  useHistoryStep(true, back);

  // eslint-disable-next-line react-hooks/exhaustive-deps -- `exitsOf` reads the detours by itself.
  const exits = useMemo(() => index && exitsOf(index.network, trip), [detours, index, trip]);
  const shown = useMemo(() => index && exits ? exits.filter(({ stop }) => stopMatches(index, stop, typed)) : [], [exits, index, typed]);
  const found = useMemo(() => typed.trim() ? new Set(shown.map(({ stop }) => stop.id)) : null, [shown, typed]);
  const from = tripStops(trip).find(({ id }) => id === tripStopId(trip));

  function pick(exit: StopInfo | null) {
    onPick(exit);
    onClose();
  }

  function row({ item: exit, index: place }: { item: Exit; index: number }) {
    const { stop, ways } = exit;
    const name = nameOf(stop);
    const chosen = stop.id === trip.exit?.id;
    const note = noteOf(exit);
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name}. ${note}`}
        accessibilityState={{ selected: chosen, disabled: !ways.length }}
        disabled={!ways.length}
        onPress={() => pick(networkStopInfo(stop, ttcLocale))}
        testID={`exit-${stop.id}`}
        style={({ pressed }) => [
          styles.row, place === 0 && styles.first, place === shown.length - 1 && styles.last, pressed && styles.pressed, !ways.length && styles.off,
        ]}>
        <View style={styles.words}>
          <Text style={styles.name} numberOfLines={2}>{name}</Text>
          <Text style={styles.note} numberOfLines={2}>{note}</Text>
        </View>
        {chosen ? <MaterialCommunityIcons name="check" size={22} color={colors.primary} /> : null}
      </Pressable>
    );
  }

  return (
    <Modal visible transparent statusBarTranslucent navigationBarTranslucent animationType={reducedMotion ? 'none' : 'fade'} onRequestClose={back}>
      <View style={styles.screen} testID="exit-picker" accessibilityViewIsModal>
        {/* Android can still focus a covered row with Tab. Keep the list mounted but hide its frame from focus search. */}
        <UnderCover covered={onMap} style={onMap && Platform.OS === 'android' ? styles.hiddenList : undefined}>
          <View style={[styles.column, { paddingTop: insets.top + 8 }]}>
            <View style={styles.head}>
              <Heading accessibilityRole="header" style={styles.title} numberOfLines={2}>{t('exitTitle')}</Heading>
              <Pressable accessibilityRole="button" accessibilityLabel={t('commonCancel')} hitSlop={4} onPress={onClose} testID="exit-close" style={({ pressed }) => [styles.close, pressed && styles.pressed]}>
                <MaterialCommunityIcons name="close" size={22} color={colors.text} />
              </Pressable>
            </View>
            {from ? <Text style={styles.from} numberOfLines={2}>{t('exitNote', { stop: localizedStopName(from) })}</Text> : null}
            <View style={styles.find}>
              <View style={styles.search}>
                <MaterialCommunityIcons name="magnify" size={22} color={colors.textFaint} />
                <TextInput
                  value={typed}
                  onChangeText={setTyped}
                  placeholder={t('exitSearch')}
                  placeholderTextColor={colors.textFaint}
                  accessibilityLabel={t('exitSearch')}
                  autoCorrect={false}
                  autoComplete="off"
                  returnKeyType="search"
                  maxFontSizeMultiplier={1.3}
                  testID="exit-search"
                  style={styles.input}
                />
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: !exits?.length }}
                disabled={!exits?.length}
                onPress={() => {
                  Keyboard.dismiss();
                  setOnMap(true);
                }}
                testID="exit-on-map"
                style={({ pressed }) => [styles.map, pressed && styles.pressed, !exits?.length && styles.off]}>
                <MaterialCommunityIcons name="map-outline" size={20} color={colors.text} />
                <Text style={styles.mapText} numberOfLines={1} maxFontSizeMultiplier={1.3}>{t('exitOnMap')}</Text>
              </Pressable>
            </View>
            {trip.exit ? (
              <Pressable accessibilityRole="button" onPress={() => pick(null)} testID="exit-remove" style={({ pressed }) => [styles.remove, pressed && styles.pressed]}>
                <MaterialCommunityIcons name="flag-off-outline" size={20} color={colors.textDim} />
                <Text style={styles.removeText}>{t('exitRemove')}</Text>
              </Pressable>
            ) : null}
            <FlatList
              data={shown}
              keyExtractor={({ stop }) => stop.id}
              renderItem={row}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode={Platform.OS === 'web' ? 'none' : 'on-drag'}
              initialNumToRender={14}
              style={styles.list}
              contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
              ListEmptyComponent={!index
                ? <ActivityIndicator color={colors.textDim} style={styles.waiting} />
                : <Text style={styles.empty}>{typed ? t('exitNotFound') : copy('noMatches')}</Text>}
            />
          </View>
        </UnderCover>
        {onMap && index && exits ? (
          <ExitMap
            trip={trip}
            exits={exits}
            boarding={index.network.stopById.get(tripStopId(trip) ?? '') ?? null}
            found={found}
            onPick={stop => pick(networkStopInfo(stop, ttcLocale))}
            onBack={back}
            onClose={onClose}
          />
        ) : null}
      </View>
    </Modal>
  );
}

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  hiddenList: { display: 'none' },
  column: { flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 16 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 6 },
  title: { flex: 1, color: C.text, fontSize: 25, lineHeight: 33, fontWeight: '800' },
  close: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: C.surfaceHigh },
  from: { color: C.textDim, fontSize: 14, lineHeight: 20, fontWeight: '600', paddingHorizontal: 6, paddingTop: 4 },
  find: { flexDirection: 'row', gap: 8, marginTop: 12 },
  search: {
    flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, paddingHorizontal: 14,
    borderRadius: 18, backgroundColor: C.surfaceHigh,
  },
  input: { flex: 1, minWidth: 0, minHeight: 50, paddingVertical: 0, color: C.text, fontSize: 16, fontWeight: '600', ...(Platform.OS === 'web' ? { outlineStyle: 'none' as never } : null) },
  map: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 50, paddingHorizontal: 14, borderRadius: 18, backgroundColor: C.surfaceHigh },
  mapText: { color: C.text, fontSize: 15, lineHeight: 21, fontWeight: '700' },
  remove: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 46, paddingHorizontal: 8, marginTop: 4 },
  removeText: { flexShrink: 1, color: C.textDim, fontSize: 15, lineHeight: 21, fontWeight: '700' },
  list: { flex: 1, marginTop: 10 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 60, paddingHorizontal: 14, paddingVertical: 9,
    backgroundColor: C.surface, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: alpha(C.textFaint, '55'),
  },
  first: { borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  last: { borderBottomLeftRadius: 20, borderBottomRightRadius: 20, borderBottomWidth: 0 },
  words: { flex: 1, minWidth: 0, gap: 1 },
  name: { color: C.text, fontSize: 16, lineHeight: 22, fontWeight: '700' },
  note: { color: C.textDim, fontSize: 13, lineHeight: 18, fontWeight: '600', fontVariant: ['tabular-nums'] },
  waiting: { marginTop: 40 },
  empty: { color: C.textDim, fontSize: 15, lineHeight: 21, fontWeight: '600', textAlign: 'center', padding: 24 },
  pressed: { opacity: 0.6 },
  off: { opacity: 0.5 },
}));
