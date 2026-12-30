import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { MapStage } from '@/components/first-launch/map-stage';
import { Heading } from '@/components/heading';
import type { AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { linesOf, signOf, useExitWords } from '@/hooks/use-exit-words';
import { useI18n } from '@/hooks/use-i18n';
import { ScreenSizeProvider } from '@/hooks/use-layout';
import { exitsBeside, exitSigns, firstView, viewOf } from '@/scene/exit-signs';
import type { Favorite } from '@/transit/model';
import type { NetworkStop } from '@/transit/network';
import type { Exit } from '@/transit/trip-exit';
import { createThemedStyles } from '@/utils/themed-styles';

/** Lines named on the button of another platform. */
const LINES_BESIDE = 3;

/** The stops of the list on the map. A tap only looks at one; the button takes it. */
export function ExitMap({ trip, exits, boarding, found, onPick, onBack, onClose }: {
  trip: Favorite;
  exits: Exit[];
  boarding: NetworkStop | null;
  /** Ids of the stops that fit what is typed over the list, if anything is. */
  found: ReadonlySet<string> | null;
  onPick: (stop: NetworkStop) => void;
  onBack: () => void;
  onClose: () => void;
}) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const { t } = useI18n();
  const { nameOf, noteOf } = useExitWords();
  const [lookedAt, setLookedAt] = useState<string | null>(null);
  // Turning away from a stop leaves the map where it is.
  const [view, setView] = useState(() => firstView({ trip, exits, boarding, found }));
  // Hundreds of signs, each laid on the hills: once for a choice, not for every render.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `nameOf` changes with every render and says the same.
  const signs = useMemo(() => exitSigns({ trip, exits, boarding, lookedAt, found }, stop => `${nameOf(stop)}, ${signOf(stop)}`), [boarding, exits, found, lookedAt, trip]);
  const chosen = exits.find(({ stop }) => stop.id === trip.exit?.id)?.stop;

  const named = (stop: NetworkStop) => ({ latitude: stop.lat, longitude: stop.lon, name: nameOf(stop) });

  function look(stop: NetworkStop) {
    setLookedAt(stop.id);
    setView(viewOf(stop));
  }

  function card() {
    const exit = exits.find(({ stop }) => stop.id === lookedAt);
    const stop = exit?.stop ?? (lookedAt && lookedAt === boarding?.id ? boarding : null);
    if (!stop) {
      return (
        <View style={styles.hint}>
          <View style={styles.hintIcon}><MaterialCommunityIcons name="gesture-tap" size={22} color={colors.text} /></View>
          <View style={styles.words}>
            <Text style={styles.name}>{t('exitMapTap')}</Text>
            <Text style={styles.note}>{t('exitMapCloser')}</Text>
          </View>
        </View>
      );
    }
    const beside = exitsBeside(exits, stop);
    return (
      <>
        <View style={styles.top}>
          <View style={styles.words} accessible accessibilityLiveRegion="polite" testID={`exit-look-${stop.id}`}>
            <Heading style={styles.name} numberOfLines={2}>{nameOf(stop)}</Heading>
            <Text style={styles.note}>{exit?.ways.length ? noteOf(exit) : `${signOf(stop)} · ${exit ? noteOf(exit) : t('exitBoarding')}`}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={t('exitChange')} hitSlop={6} onPress={() => setLookedAt(null)} testID="exit-unlook" style={({ pressed }) => [styles.unlook, pressed && styles.pressed]}>
            <MaterialCommunityIcons name="close" size={20} color={colors.textDim} />
          </Pressable>
        </View>
        {beside.length ? (
          <View style={styles.beside}>
            <Text style={styles.note}>{t('exitBeside')}</Text>
            {beside.map(other => (
              <Pressable
                key={other.stop.id}
                accessibilityRole="button"
                accessibilityLabel={`${nameOf(other.stop)}. ${noteOf(other)}`}
                hitSlop={4}
                onPress={() => look(other.stop)}
                testID={`exit-beside-${other.stop.id}`}
                style={({ pressed }) => [styles.other, !other.ways.length && styles.off, pressed && styles.pressed]}>
                <Text style={styles.otherText} numberOfLines={1} maxFontSizeMultiplier={1.4}>
                  {[signOf(other.stop), linesOf(other, LINES_BESIDE)].filter(Boolean).join(' · ')}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {stop === chosen ? (
          <View style={styles.already}>
            <MaterialCommunityIcons name="check" size={20} color={colors.primary} />
            <Text style={styles.alreadyText}>{t('exitIsHere')}</Text>
          </View>
        ) : exit?.ways.length ? (
          <Pressable accessibilityRole="button" onPress={() => onPick(stop)} testID="exit-take" style={({ pressed }) => [styles.take, pressed && styles.pressed]}>
            <Text style={styles.takeText}>{t('exitHere')}</Text>
          </Pressable>
        ) : null}
      </>
    );
  }

  return (
    // Android hangs a dialog beside the app, out of reach of the root that reads its fingers. A panel's size is not its size either.
    <GestureHandlerRootView style={styles.screen} testID="exit-map">
      <ScreenSizeProvider value={null}>
        <MapStage
          scene={{ signs, view, rider: null, start: boarding && named(boarding), goal: chosen && named(chosen), onTapStop: look }}
          header={{ title: t('exitTitle'), onBack, backLabel: t('exitToList'), onClose }}
          sheet={{ head: <View style={styles.card}>{card()}</View> }}
          tall="line"
          isActive
        />
      </ScreenSizeProvider>
    </GestureHandlerRootView>
  );
}

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  screen: { ...StyleSheet.absoluteFill, backgroundColor: C.bg },
  // As tall without a stop in hand as with one, or the map would jump at the first tap.
  card: { width: '100%', maxWidth: 560, minHeight: 112, alignSelf: 'center', justifyContent: 'center', paddingHorizontal: 20, gap: 12 },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  hintIcon: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: C.surfaceHigh },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  words: { flex: 1, minWidth: 0, gap: 2 },
  name: { color: C.text, fontSize: 18, lineHeight: 25, fontWeight: '800' },
  note: { color: C.textDim, fontSize: 14, lineHeight: 20, fontWeight: '600', fontVariant: ['tabular-nums'] },
  unlook: { width: 40, height: 40, marginTop: -4, marginRight: -8, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  beside: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  other: { maxWidth: '100%', minHeight: 40, justifyContent: 'center', paddingHorizontal: 13, borderRadius: 20, backgroundColor: C.surfaceHigh },
  otherText: { color: C.text, fontSize: 14, lineHeight: 20, fontWeight: '700', fontVariant: ['tabular-nums'] },
  take: { minHeight: 50, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, paddingVertical: 8, borderRadius: 25, backgroundColor: C.primary },
  takeText: { color: C.bg, fontSize: 16, lineHeight: 22, fontWeight: '800', textAlign: 'center' },
  already: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 8 },
  alreadyText: { flexShrink: 1, color: C.text, fontSize: 15, lineHeight: 21, fontWeight: '700' },
  pressed: { opacity: 0.6 },
  off: { opacity: 0.55 },
}));
