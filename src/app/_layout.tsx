import { PwaSupport } from '@/components/pwa-support';
import { EtaPreviewDemo } from '@/components/eta-preview-demo';
import { DeparturesPreview } from '@/components/departures-preview';
import { PassedEarlyPreview } from '@/components/passed-early-preview';
import { DefaultTheme, ThemeProvider, type Theme } from '@react-navigation/native';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useFonts } from 'expo-font';
import { useGlobalSearchParams, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import React, { useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, Platform, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AnimatedSplashOverlay, AppReveal } from '@/components/splash-overlay';
import AppTabs from '@/components/app-tabs';
import { useAutoRotation } from '@/hooks/use-auto-rotation';
import { StartScreen } from '@/components/start-screen';
import { TripEditor } from '@/components/trip-editor';
import { UnderCover } from '@/components/under-cover';
import { UsageReporter } from '@/components/usage-reporter';
import { WidgetSync } from '@/components/widget-sync';
import { AppColorsProvider, useAppColors, useResolvedAppThemeMode } from '@/hooks/use-app-colors';
import { useTripStart } from '@/hooks/use-far-end';
import { useHistoryStep } from '@/hooks/use-history-step';
import { useLocation } from '@/hooks/use-location';
import { SettingsProvider, useSettings } from '@/hooks/use-settings';
import { FavoritesProvider, useFavorites } from '@/transit/favorites';
import { nearbyFavorite, tripStopId } from '@/transit/model';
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

function AppReady() {
  useAutoRotation();
  const { isLoaded: settingsLoaded, settings } = useSettings();
  const { isLoaded: tripsLoaded, state, select, setStop } = useFavorites();
  const fromStart = useTripStart();
  // Native bundles the icon font; the web downloads it, and drawing before it
  // lands shows empty boxes where every icon goes.
  const [iconsLoaded, iconsError] = useFonts(Platform.OS === 'web' ? MaterialCommunityIcons.font : {});
  const isLoaded = settingsLoaded && tripsLoaded && (iconsLoaded || Boolean(iconsError));
  const pathname = usePathname();
  // A shared or bookmarked web link to a tab goes straight there.
  const [deepLinked] = useState(() => Platform.OS === 'web' && pathname !== '/');
  const [dismissedStart, setDismissedStart] = useState(false);
  const [forcedStartOpen, setForcedStartOpen] = useState(false);
  const [editor, setEditor] = useState<{ key: number; options: TripEditorOptions } | null>(null);
  const [waitingForSmart, setWaitingForSmart] = useState(false);
  const editorRef = useRef<TripEditorHandle>(null);
  const graceInitialized = useRef(false);
  const { widgetMode, widgetFavoriteId } = useGlobalSearchParams<{
    widgetMode?: string;
    widgetFavoriteId?: string;
  }>();
  const { resolvedLocation } = useLocation(settings.launchBehavior === 'smart');

  const launchedFromWidget =
    Boolean(widgetFavoriteId) || widgetMode === 'kojori' || widgetMode === 'tbilisi';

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
    if (!isLoaded || graceInitialized.current) return;
    graceInitialized.current = true;
    const eligible =
      settings.launchBehavior === 'smart' && !launchedFromWidget && state.favorites.length > 0;
    if (!eligible) return;

    setWaitingForSmart(true);
    const timeout = setTimeout(() => setWaitingForSmart(false), SMART_TRIP_GRACE_MS);
    return () => clearTimeout(timeout);
  }, [isLoaded, launchedFromWidget, settings.launchBehavior, state.favorites.length]);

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
    if (isLoaded && !waitingForSmart) {
      SplashScreen.hideAsync();
    }
  }, [isLoaded, waitingForSmart]);

  // With no trips the chooser is the welcome screen; with one there is
  // nothing to choose.
  const showStart =
    forcedStartOpen ||
    (!dismissedStart &&
      state.favorites.length !== 1 &&
      (settings.launchBehavior !== 'remember' || state.favorites.length === 0) &&
      !launchedFromWidget &&
      !(deepLinked && state.favorites.length > 0));

  useEffect(() => {
    if (!isLoaded || !showStart || !forcedStartOpen || waitingForSmart || editor) return;

    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setForcedStartOpen(false);
      setDismissedStart(true);
      return true;
    });

    return () => subscription.remove();
  }, [editor, forcedStartOpen, isLoaded, showStart, waitingForSmart]);

  function handleStartDone() {
    setDismissedStart(true);
    setForcedStartOpen(false);
  }
  useHistoryStep(showStart && forcedStartOpen, handleStartDone);
  useHistoryStep(editor !== null, () => editorRef.current?.goBack());

  if (!isLoaded) return null;

  const tripUi = {
    openPicker: () => {
      setForcedStartOpen(true);
      setDismissedStart(false);
    },
    openEditor: (options: TripEditorOptions = {}) =>
      setEditor(prev => ({ key: (prev?.key ?? 0) + 1, options })),
  };

  function closeEditor(saved: boolean) {
    setEditor(null);
    // A trip added from the chooser opens straight away; one given up leads back to the chooser.
    if (saved && showStart && state.selectedId) handleStartDone();
  }

  return (
    <TripUiContext.Provider value={tripUi}>
      <WidgetSync />
      <PwaSupport />
      <UsageReporter />
      {!waitingForSmart ? (
        <AppReveal>
          <UnderCover covered={showStart || editor !== null}>
            <AppTabs
              backEnabled={!showStart && !editor}
              covered={showStart}
              onRequestDirectionPicker={tripUi.openPicker}
            />
          </UnderCover>
        </AppReveal>
      ) : null}
      {!waitingForSmart && showStart ? (
        <View style={styles.startOverlay}>
          <UnderCover covered={editor !== null}><StartScreen onDone={handleStartDone} /></UnderCover>
        </View>
      ) : null}
      {editor ? (
        <View style={styles.editorOverlay}>
          <TripEditor
            ref={editorRef}
            key={editor.key}
            options={editor.options}
            onClose={closeEditor}
            onRestart={tripUi.openEditor}
          />
        </View>
      ) : null}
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
        {__DEV__ && process.env.EXPO_PUBLIC_GZAAP_DEPARTURES_DEMO === 'true' ? <DeparturesPreview /> : __DEV__ && process.env.EXPO_PUBLIC_GZAAP_ETA_DEMO === 'true' ? <EtaPreviewDemo /> : __DEV__ && process.env.EXPO_PUBLIC_GZAAP_PASSED_DEMO === 'true' ? <PassedEarlyPreview /> : <AppReady />}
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
              <AppThemeShell />
            </AppColorsProvider>
          </FavoritesProvider>
        </SettingsProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}
