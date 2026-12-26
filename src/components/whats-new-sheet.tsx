import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useEffect, useEffectEvent, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BrandMark } from '@/components/brand-mark';
import { Heading } from '@/components/heading';
import { TripFonts, type AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { markTold, useHintMemory } from '@/hooks/use-hints';
import { useOnboardingText } from '@/hooks/use-onboarding-text';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { toScene } from '@/scene/projection';
import { SceneStill } from '@/scene/scene-map';
import { useSceneLook } from '@/scene/use-scene-look';
import { useFavorites } from '@/transit/favorites';
import { KOJORI_TRIP_IDS } from '@/transit/legacy';
import { isPlainBus, type TransitRoute } from '@/transit/model';
import { transitModeIcon } from '@/transit/ui';
import { createThemedStyles } from '@/utils/themed-styles';

/**
 * Whether to tell that Kojoring Time is now Gzaap: once, to whoever opens the app with the Kojori trips. Riders who had
 * 2.0 already cannot be told from those who began with it. Whoever starts without these trips knows the app as Gzaap,
 * also when they take the ready trip later. Decided once, when the app is `ready` to show anything.
 */
export function useWhatsNew(ready: boolean, mayShow: boolean) {
  const { state } = useFavorites();
  const memory = useHintMemory();
  const [due, setDue] = useState<boolean | null>(null);
  const has = state.favorites.some(({ id }) => id === KOJORI_TRIP_IDS.toKojori || id === KOJORI_TRIP_IDS.toTbilisi);
  const told = memory.told('news');
  if (ready && memory.loaded && due === null) setDue(has && !told && mayShow);
  const settle = useEffectEvent(() => {
    if (!has) markTold('news');
  });
  useEffect(() => {
    if (due !== null) settle();
  }, [due]);
  // A phone that does not say what was told is not worth waiting for.
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => setLate(true), 1_500);
    return () => clearTimeout(timer);
  }, [ready]);
  return {
    /** Known whether there is something to tell. */
    known: due !== null || late,
    due: due === true,
    close() {
      setDue(false);
      markTold('news');
    },
  };
}

const ANY: TransitRoute[] = [
  { id: '1:R1', shortName: '326', longName: '', mode: 'BUS' }, { id: '1:M', shortName: '1', longName: '', mode: 'SUBWAY' },
  { id: '1:R2', shortName: '541', longName: '', mode: 'BUS' }, { id: '1:G', shortName: '1', longName: '', mode: 'GONDOLA' },
];

/** What is safe comes first, then three things that are new, then the way on. */
export function WhatsNewSheet({ onClose }: { onClose: () => void }) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const say = useOnboardingText();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const accents = [colors.route380, colors.route316, colors.route3, colors.route4];
  const row = (picture: React.ReactNode, title: string, note: string) => (
    <View style={styles.row} accessible accessibilityLabel={`${title}. ${note}`}>
      <View style={styles.picture} importantForAccessibility="no-hide-descendants">{picture}</View>
      <View style={styles.words}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowNote}>{note}</Text>
      </View>
    </View>
  );
  return (
    <Modal visible transparent statusBarTranslucent navigationBarTranslucent animationType={reduceMotion ? 'none' : 'slide'} onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet} accessibilityViewIsModal testID="whats-new">
          <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 20 }} showsVerticalScrollIndicator={false}>
            <View style={styles.top}>
              <BrandMark size={48} />
              <Heading accessibilityRole="header" style={styles.title} maxFontSizeMultiplier={1.25}>{say('newsTitle')}</Heading>
            </View>
            <Text style={styles.safe}>{say('newsNote')}</Text>
            {row(<MapPicture />, say('newsMap'), say('newsMapNote'))}
            {row(
              <>
                <Text style={styles.usual} maxFontSizeMultiplier={1}>14:23</Text>
                <View><Text style={styles.planned} maxFontSizeMultiplier={1}>14:27</Text><View style={styles.strike} /></View>
              </>, say('newsTimes'), say('newsTimesNote'),
            )}
            {row(
              <View style={styles.tags}>
                {ANY.map((route, index) => (
                  <View key={route.id} style={[styles.tag, { backgroundColor: accents[index] }]}>
                    {isPlainBus(route) || route.mode === 'BUS' ? null : <MaterialCommunityIcons name={transitModeIcon(route)} size={11} color={colors.bg} />}
                    <Text style={styles.tagText} maxFontSizeMultiplier={1}>{route.shortName}</Text>
                  </View>
                ))}
              </View>, say('newsAny'), say('newsAnyNote'),
            )}
            <Pressable accessibilityRole="button" onPress={onClose} testID="whats-new-close" style={({ pressed }) => [styles.go, pressed && { opacity: 0.8 }]}>
              <Text style={styles.goText}>{say('newsGo')}</Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** A piece of the city with the sheet of buses over it. */
function MapPicture() {
  const styles = getStyles(useAppColors());
  const look = useSceneLook();
  return (
    <>
      <SceneStill look={look} routes={[]} at={toScene(41.6965, 44.8035)!} scale={0.11} focus={0.3} style={StyleSheet.absoluteFill} />
      <View style={styles.little}><View style={styles.grip} /><View style={styles.bar} /></View>
    </>
  );
}

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: 'rgba(10, 18, 24, 0.42)' },
  sheet: { width: '100%', maxWidth: 560, maxHeight: '92%', borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: C.bg },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { flex: 1, color: C.text, fontSize: 23, lineHeight: 30, fontWeight: '800', letterSpacing: -0.4 },
  safe: { color: C.text, fontSize: 15, lineHeight: 21, fontWeight: '700', marginTop: 6, marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, borderTopWidth: 1, borderTopColor: C.border },
  picture: { width: 74, height: 60, borderRadius: 16, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: C.surfaceHigh },
  words: { flex: 1, minWidth: 0 },
  rowTitle: { color: C.text, fontSize: 15.5, lineHeight: 21, fontWeight: '800' },
  rowNote: { color: C.textDim, fontSize: 13.5, lineHeight: 19, fontWeight: '600' },
  little: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 26, borderTopLeftRadius: 9, borderTopRightRadius: 9, backgroundColor: C.surface, alignItems: 'center', gap: 5, paddingTop: 4 },
  grip: { width: 16, height: 3, borderRadius: 2, backgroundColor: C.textFaint },
  bar: { width: 46, height: 6, borderRadius: 3, backgroundColor: C.text },
  usual: { color: C.text, fontFamily: TripFonts.clock, fontSize: 21, lineHeight: 27, fontVariant: ['tabular-nums'] },
  planned: { color: C.textFaint, fontFamily: TripFonts.clock, fontSize: 13, lineHeight: 17, fontVariant: ['tabular-nums'] },
  strike: { position: 'absolute', left: -2, right: -2, top: '50%', height: 1.5, backgroundColor: C.textFaint },
  tags: { width: 74, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 3 },
  tag: { minWidth: 31, height: 20, paddingHorizontal: 4, borderRadius: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2 },
  tagText: { color: C.bg, fontSize: 11, lineHeight: 15, fontWeight: '800', fontVariant: ['tabular-nums'] },
  go: { minHeight: 54, marginTop: 12, borderRadius: 27, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: C.primary },
  goText: { color: C.bg, fontSize: 17, lineHeight: 23, fontWeight: '800', textAlign: 'center' },
}));
