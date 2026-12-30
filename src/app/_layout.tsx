import { PwaSupport } from '@/components/pwa-support';
import { EtaPreviewDemo } from '@/components/eta-preview-demo';
import { DeparturesPreview } from '@/components/departures-preview';
import { DefaultTheme, ThemeProvider, type Theme } from '@react-navigation/native';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { GolosText_700Bold } from '@expo-google-fonts/golos-text/700Bold';
import { NotoSansGeorgian_800ExtraBold } from '@expo-google-fonts/noto-sans-georgian/800ExtraBold';
import { NunitoSans_800ExtraBold } from '@expo-google-fonts/nunito-sans/800ExtraBold';
import { useFonts } from 'expo-font';
import * as Linking from 'expo-linking';
import { useGlobalSearchParams, usePathname, useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import React, { useEffect, useEffectEvent, useRef, useState } from 'react';
import { AppState, BackHandler, Platform, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AnimatedSplashOverlay, AppReveal } from '@/components/splash-overlay';
import AppTabs from '@/components/app-tabs';
import { FinderHost, useCarriedTrip } from '@/components/first-launch/finder-host';
import type { FinderPlace } from '@/components/first-launch/finder';
import { WhatsNewSheet, useWhatsNew } from '@/components/whats-new-sheet';
import { useAutoRotation } from '@/hooks/use-auto-rotation';
import { StartScreen } from '@/components/start-screen';
import { TripEditor } from '@/components/trip-editor';
import { UnderCover } from '@/components/under-cover';
import { UsageReporter } from '@/components/usage-reporter';
import { WidgetSync } from '@/components/widget-sync';
import { AppColorsProvider, useAppColors, useResolvedAppThemeMode } from '@/hooks/use-app-colors';
import { useTripStart } from '@/hooks/use-far-end';
import { afterHistorySteps, useHistoryStep } from '@/hooks/use-history-step';
import { useLocation } from '@/hooks/use-location';
import { SettingsProvider, useSettings } from '@/hooks/use-settings';
import { requestNearby, type NearbyRequest } from '@/services/ask-place';
import { loadDetours } from '@/services/detour-memory';
import { placeForHint, type RiderPlace } from '@/services/rider-place';
import { cardKey, readTurn, TURNED_BY_HAND_MS } from '@/transit/card-turns';
import { FavoritesProvider, useFavorites } from '@/transit/favorites';
import { FollowProvider } from '@/transit/follow-context';
import { nearbyFavorite, tripStopId } from '@/transit/model';
import type { NearbyRide } from '@/transit/nearby-ride';
import { startGroups, tripTowards } from '@/transit/start-hints';
import { TripUiContext, type TripEditorHandle, type TripEditorOptions } from '@/transit/trip-ui';

SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      staleTime: 60_000,
      gcTime: 24 * 60 * 60_000,
    },
  },
});

const SMART_TRIP_GRACE_MS = 1800;
/** With one card to choose from, the place may answer for the rider if it does so this quickly. */
const ONE_CARD_GRACE_MS = 1200;

function AppReady() {
  useAutoRotation();
  const { isLoaded: settingsLoaded, settings } = useSettings();
  const { isLoaded: tripsLoaded, state, select, setStop } = useFavorites();
  const fromStart = useTripStart();
  // Native bundles the icon font; the web downloads it, and drawing before it
  // lands shows empty boxes where every icon goes.
  const [fontsLoaded, fontsError] = useFonts({
    NunitoSans_800ExtraBold, NotoSansGeorgian_800ExtraBold, GolosText_700Bold,
    ...(Platform.OS === 'web' ? MaterialCommunityIcons.font : null),
  });
  const isLoaded = settingsLoaded && tripsLoaded && (fontsLoaded || Boolean(fontsError));
  const pathname = usePathname();
  const router = useRouter();
  // A shared or bookmarked web link to a tab goes straight there.
  const [deepLinked] = useState(() => Platform.OS === 'web' && pathname !== '/');
  const [dismissedStart, setDismissedStart] = useState(false);
  /** Opened over Buses to pick another trip, or gone back to from there; `null` while it is not asked for. */
  const [askedStart, setAskedStart] = useState<'over' | 'back' | null>(null);
  const [editor, setEditor] = useState<{ key: number; options: TripEditorOptions; look?: { nearby: NearbyRequest } | { ride: NearbyRide } } | null>(null);
  /** Where a first trip was taken that the rider has thought better of. */
  const [resume, setResume] = useState<FinderPlace>();
  const noTrips = state.favorites.length === 0;
  const carried = useCarriedTrip(isLoaded, () => setDismissedStart(true));
  const [waitingForSmart, setWaitingForSmart] = useState(false);
  const [onlyCard, setOnlyCard] = useState<{ place: RiderPlace | null; last: boolean } | null>(null);
  const editorRef = useRef<TripEditorHandle>(null);
  const graceInitialized = useRef(false);
  const { widgetMode, widgetFavoriteId } = useGlobalSearchParams<{
    widgetMode?: string;
    widgetFavoriteId?: string;
  }>();
  const { resolvedLocation } = useLocation(settings.launchBehavior === 'smart');

  const launchedFromWidget =
    Boolean(widgetFavoriteId) || widgetMode === 'kojori' || widgetMode === 'tbilisi';
  const news = useWhatsNew(isLoaded, !launchedFromWidget && !deepLinked);

  useEffect(() => { void loadDetours(); }, []);

  useEffect(() => {
    focusManager.setFocused(AppState.currentState === 'active');
    const listener = AppState.addEventListener('change', next =>
      focusManager.setFocused(next === 'active'),
    );
    return () => listener.remove();
  }, []);

  // Start a one-shot grace window the moment data hydrates, so a nearby trip
  // gets a short chance to resolve before we fall back to the trip chooser.
  useEffect(() => {
    if (!isLoaded || !news.known || graceInitialized.current) return;
    graceInitialized.current = true;
    // The sheet about the new name stands over the trips it speaks of.
    if (news.due) return;
    const eligible =
      settings.launchBehavior === 'smart' && !launchedFromWidget && state.favorites.length > 0;
    const hasOnlyCard = settings.launchBehavior === 'ask' && !launchedFromWidget && !deepLinked
      && state.favorites.length === 2 && startGroups(state.favorites).groups.length === 1;
    if (hasOnlyCard) {
      setWaitingForSmart(true);
      void readTurn(cardKey(state.favorites)).then(turn => {
        // Whoever has just turned the card by hand finds it as they left it.
        if (turn && Date.now() - turn.at < TURNED_BY_HAND_MS) return;
        return placeForHint(ONE_CARD_GRACE_MS, place => setOnlyCard({ place, last: false }));
      }).finally(() => setOnlyCard(told => ({ place: told?.place ?? null, last: true })));
    }
    if (!eligible) return;

    setWaitingForSmart(true);
    const timeout = setTimeout(() => setWaitingForSmart(false), SMART_TRIP_GRACE_MS);
    return () => clearTimeout(timeout);
  }, [deepLinked, isLoaded, launchedFromWidget, news.due, news.known, settings.launchBehavior, state.favorites]);

  // One trip and its way back: where the rider stands says which of the two, and there is nothing else to choose.
  useEffect(() => {
    if (!waitingForSmart || !onlyCard) return;
    const [there, back] = state.favorites;
    const towards = tripTowards([fromStart(there, back), fromStart(back, there)], onlyCard.place, Date.now());
    if (!towards) {
      if (onlyCard.last) setWaitingForSmart(false);
      return;
    }
    setStop(towards.id, tripStopId(towards));
    select(towards.id);
    setDismissedStart(true);
    setWaitingForSmart(false);
  }, [fromStart, onlyCard, select, setStop, state.favorites, waitingForSmart]);

  // A single unambiguous nearby trip skips the chooser.
  useEffect(() => {
    if (!waitingForSmart || !resolvedLocation) return;
    const nearby = nearbyFavorite(
      state.favorites.map(trip => fromStart(trip)),
      resolvedLocation.latitude,
      resolvedLocation.longitude,
    );
    if (nearby.status !== 'available') return;
    setStop(nearby.favorite.id, tripStopId(nearby.favorite));
    select(nearby.favorite.id);
    setDismissedStart(true);
    setWaitingForSmart(false);
  }, [fromStart, resolvedLocation, select, setStop, state.favorites, waitingForSmart]);

  useEffect(() => {
    if (isLoaded && news.known && !waitingForSmart && !carried) {
      SplashScreen.hideAsync();
    }
  }, [carried, isLoaded, news.known, waitingForSmart]);

  // With no trips the rider is asked for one; with one there is nothing to choose.
  const opensOnStart =
    state.favorites.length !== 1 && (settings.launchBehavior !== 'remember' || state.favorites.length === 0);
  const showStart =
    askedStart != null || news.due ||
    (!dismissedStart &&
      opensOnStart &&
      !launchedFromWidget &&
      !(deepLinked && state.favorites.length > 0));

  useEffect(() => {
    // Gone back to, the chooser is the first screen of the app, and the next step back leaves it.
    if (!isLoaded || !showStart || askedStart !== 'over' || waitingForSmart || editor) return;

    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setAskedStart(null);
      setDismissedStart(true);
      return true;
    });

    return () => subscription.remove();
  }, [askedStart, editor, isLoaded, showStart, waitingForSmart]);

  // A widget with no trip links to one without a name. Opened by it, the app asks for the first trip; so it does when it
  // was only put away, on Settings or an empty Buses.
  const askForFirst = useEffectEvent((url: string) => {
    if (noTrips && !showStart && Linking.parse(url).queryParams?.widgetFavoriteId === '') openStart('over');
  });
  useEffect(() => {
    const subscription = Linking.addEventListener('url', ({ url }) => askForFirst(url));
    return () => subscription.remove();
  }, []);

  function handleStartDone() {
    setDismissedStart(true);
    setAskedStart(null);
  }
  useHistoryStep(showStart && askedStart === 'over', handleStartDone);
  useHistoryStep(editor !== null, () => editor?.options.id ? editorRef.current?.goBack() : setEditor(null));

  if (!isLoaded || !news.known || carried) return null;

  function openStart(asked: 'over' | 'back') {
    setAskedStart(asked);
    setDismissedStart(false);
  }

  const tripUi = {
    openPicker: () => openStart('over'),
    openEditor: (options: TripEditorOptions = {}) => {
      // The first trip is looked for from the beginning, wherever it was asked for.
      if (noTrips) openStart('over');
      else setEditor(prev => ({ key: (prev?.key ?? 0) + 1, options }));
    },
    openRide: (ride: NearbyRide) => setEditor({ key: Date.now(), options: {}, look: { ride } }),
  };

  function handleTaken() {
    // The trip that was found opens, also when it was looked for from Settings. A way back is only added there.
    if (pathname !== '/' && !editor?.options.reverseOf) afterHistorySteps(() => router.navigate('/'));
    setEditor(null);
    setResume(undefined);
    handleStartDone();
  }

  // Android's Tab and Enter would still find what lies under the buses nearby or a line. Fabric gives only this frame no size and
  // leaves what it holds as it was, scrolled where it was.
  const away = Platform.OS === 'android' && editor?.look ? styles.away : undefined;

  return (
    <TripUiContext.Provider value={tripUi}>
      <WidgetSync />
      <PwaSupport />
      <UsageReporter />
      {!waitingForSmart ? (
        <AppReveal>
          <UnderCover covered={showStart || editor !== null} style={away}>
            <AppTabs
              backEnabled={!showStart && !editor}
              // Under a line that is looked at the map and the list it was opened from ask for nothing.
              covered={showStart || editor?.look != null}
              onReminder={handleStartDone}
              onLeave={opensOnStart ? () => openStart('back') : undefined}
            />
          </UnderCover>
        </AppReveal>
      ) : null}
      {!waitingForSmart && showStart ? (
        <View style={styles.startOverlay}>
          {noTrips ? (
            <FinderHost
              start="first"
              resume={resume}
              onTaken={handleTaken}
              onUndo={place => {
                setResume(place);
                setDismissedStart(false);
              }}
              onClose={askedStart === 'over' ? handleStartDone : undefined}
            />
          ) : (
            <UnderCover covered={editor !== null} style={away}>
              <StartScreen
                active={!editor}
                onDone={handleStartDone}
                onNearby={() => setEditor({ key: Date.now(), options: {}, look: { nearby: requestNearby() } })}
              />
            </UnderCover>
          )}
        </View>
      ) : null}
      {editor ? (
        <View style={styles.editorOverlay}>
          {editor.options.id ? (
            <TripEditor ref={editorRef} key={editor.key} id={editor.options.id} onClose={() => setEditor(null)} />
          ) : (
            <FinderHost key={editor.key} start={editor.look ?? 'search'} wayBackOf={editor.options.reverseOf} onTaken={handleTaken} onClose={() => setEditor(null)} />
          )}
        </View>
      ) : null}
      {news.due ? <WhatsNewSheet onClose={news.close} /> : null}
      <AnimatedSplashOverlay />
    </TripUiContext.Provider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0F0B10',
  },
  appSurface: {
    flex: 1,
  },
  away: {
    flex: 1,
    display: 'none',
  },
  startOverlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 10,
    elevation: 10,
  },
  editorOverlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 20,
    elevation: 20,
  },
});

function AppThemeShell() {
  const colors = useAppColors();
  const resolvedMode = useResolvedAppThemeMode();

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(colors.bg);
  }, [colors.bg]);

  const navigationTheme: Theme = {
    dark: resolvedMode === 'dark',
    colors: {
      ...DefaultTheme.colors,
      primary: colors.primary,
      background: colors.bg,
      card: colors.surface,
      text: colors.text,
      border: colors.border,
      notification: colors.error,
    },
    fonts: DefaultTheme.fonts,
  };

  return (
    <ThemeProvider value={navigationTheme}>
      <StatusBar
        style={resolvedMode === 'light' ? 'dark' : 'light'}
      />
      <View style={[styles.appSurface, { backgroundColor: colors.bg }]}>
        {__DEV__ && process.env.EXPO_PUBLIC_GZAAP_DEPARTURES_DEMO === 'true' ? <DeparturesPreview /> : __DEV__ && process.env.EXPO_PUBLIC_GZAAP_ETA_DEMO === 'true' ? <EtaPreviewDemo /> : <AppReady />}
      </View>
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <QueryClientProvider client={queryClient}>
        <SettingsProvider>
          <FavoritesProvider>
            <AppColorsProvider>
              <FollowProvider>
                <AppThemeShell />
              </FollowProvider>
            </AppColorsProvider>
          </FavoritesProvider>
        </SettingsProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}
