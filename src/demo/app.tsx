import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { GolosText_700Bold } from '@expo-google-fonts/golos-text/700Bold';
import { NotoSansGeorgian_800ExtraBold } from '@expo-google-fonts/noto-sans-georgian/800ExtraBold';
import { NunitoSans_800ExtraBold } from '@expo-google-fonts/nunito-sans/800ExtraBold';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaFrameContext, SafeAreaInsetsContext } from 'react-native-safe-area-context';

import AppTabs from '@/components/app-tabs';
import { AppColorsProvider, useAppColors } from '@/hooks/use-app-colors';
import { useHintMemory } from '@/hooks/use-hints';
import { SettingsProvider } from '@/hooks/use-settings';
import { setDrivenAgain } from '@/transit/detours';
import { FavoritesProvider, useFavorites } from '@/transit/favorites';

import { tellPage, tellWhenDrawn } from './page';
import { language } from './seed';
import './ttc';
import { DEMO_WORDS } from './words';

// The demo's buses drive the whole of their lines, whatever real ones leave out at present.
setDrivenAgain({ 'kojori-loop': { at: Date.now(), past: 0 } });

const client = new QueryClient({ defaultOptions: { queries: { retry: 0, staleTime: 60_000, networkMode: 'always' } } });

/** Where a phone has its clock and battery: here it says that this is a demo, over everything that opens. */
const MARK_HEIGHT = 28;
const INSETS = { top: MARK_HEIGHT, right: 0, bottom: 0, left: 0 };

function DemoMark() {
  const colors = useAppColors();
  return createPortal(
    <View testID="demo-mark" pointerEvents="none" style={styles.mark}>
      <View style={[styles.pill, { backgroundColor: colors.text }]}>
        <Text style={[styles.words, { color: colors.bg }]} numberOfLines={1} maxFontSizeMultiplier={1.2}>{DEMO_WORDS[language].mark}</Text>
      </View>
    </View>,
    document.body,
  );
}

/** The app from its tabs down, without what stands before them: the splash, the welcome, the choice of a trip, installing, counting. */
function Tabs() {
  const colors = useAppColors();
  const { isLoaded } = useFavorites();
  const { loaded: hintsLoaded } = useHintMemory();
  const [fontsLoaded, fontsError] = useFonts({ NunitoSans_800ExtraBold, NotoSansGeorgian_800ExtraBold, GolosText_700Bold, ...MaterialCommunityIcons.font });
  const ready = isLoaded && hintsLoaded && (fontsLoaded || fontsError != null);
  useEffect(() => ready ? tellWhenDrawn() : undefined, [ready]);
  return (
    <View style={[styles.fill, { backgroundColor: colors.bg }]}>
      {ready ? <AppTabs /> : null}
      <DemoMark />
    </View>
  );
}

class Watched extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    tellPage('failed');
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function Demo() {
  const { width, height } = useWindowDimensions();
  return (
    <Watched>
      <GestureHandlerRootView style={styles.fill}>
        <SafeAreaFrameContext value={{ x: 0, y: 0, width, height }}>
          <SafeAreaInsetsContext value={INSETS}>
            <QueryClientProvider client={client}>
              <SettingsProvider>
                <FavoritesProvider>
                  <AppColorsProvider>
                    <Tabs />
                  </AppColorsProvider>
                </FavoritesProvider>
              </SettingsProvider>
            </QueryClientProvider>
          </SafeAreaInsetsContext>
        </SafeAreaFrameContext>
      </GestureHandlerRootView>
    </Watched>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // Over the lists and maps that open in a window of their own.
  mark: { position: 'absolute', top: 0, left: 0, right: 0, height: MARK_HEIGHT, zIndex: 100_000, alignItems: 'center', justifyContent: 'center' },
  pill: { maxWidth: '92%', height: 20, paddingHorizontal: 10, borderRadius: 10, justifyContent: 'center' },
  words: { fontSize: 11.5, lineHeight: 16, fontWeight: '700' },
});
