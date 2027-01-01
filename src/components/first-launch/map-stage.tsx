import BottomSheet, { BottomSheetScrollView, type BottomSheetBackgroundProps, type BottomSheetScrollViewMethods } from '@gorhom/bottom-sheet';
import React, { createContext, useContext, useEffect, useEffectEvent, useRef, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Heading } from '@/components/heading';
import { MapSky } from '@/components/map-sky';
import { RoundButton } from '@/components/round-button';
import { ThemeMotif } from '@/components/theme-motif';
import { UnderCover } from '@/components/under-cover';
import { mapTint } from '@/constants/map-tints';
import { alpha, type AppColors } from '@/constants/theme';
import { useAppColors, useResolvedAppThemeMode } from '@/hooks/use-app-colors';
import { useI18n } from '@/hooks/use-i18n';
import { MEDIUM_COLUMN_WIDTH, PANEL_WIDTH, useLayoutClass, useScreenSize } from '@/hooks/use-layout';
import { OnScreenContext, useOnScreen } from '@/hooks/use-on-screen';
import { useOnboardingText } from '@/hooks/use-onboarding-text';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { CityScene } from '@/scene/city-scene';
import { sceneLookFor } from '@/scene/scene-look';
import { useWinterMap } from '@/scene/use-scene-look';
import { HOST } from '@/services/host';
import { useTransitCopy } from '@/transit/copy';
import { createThemedStyles } from '@/utils/themed-styles';

import { Tappable, useScrolls } from './pieces';

const HEADER = 60;
const HANDLE = 26;
/** How much of the screen the list takes; a short one leaves more of the map. */
const SHARE = { list: 0.64, short: 0.46, ride: 0.51 };
const WHEEL_PAUSE_MS = 450;

export type Scene = Omit<React.ComponentProps<typeof CityScene>, 'insets' | 'focus' | 'hiddenBottom' | 'width' | 'isActive' | 'themeMode' | 'colors'>;

/** The map over the whole screen with a list on a sheet over it; on a wide screen the list stands beside it. */
export function MapStage({ scene, header, sheet, tall = 'list', raise, isActive, page }: {
  scene: Scene;
  /** Over the map. Null while a page of its own takes its place. */
  header: {
    title: string; over?: string; onBack: () => void; /** What back leads to, where it is not simply back. */ backLabel?: string;
    onSearch?: () => void; onLocate?: () => void; locating?: boolean; onClose?: () => void;
  } | null;
  /** What the list holds. Its first part stays in place while the rest scrolls. */
  sheet: { head: React.ReactNode; body?: React.ReactNode } | null;
  /** `line`: a sentence and no list. `ride`: stands over the list it was opened from. */
  tall?: 'list' | 'short' | 'line' | 'ride';
  /** Counts up to have the sheet take all the room there is. */
  raise?: number;
  isActive: boolean;
  /** Shown instead of the list on a wide screen, and over everything on a phone. */
  page?: React.ReactNode;
}) {
  const colors = useAppColors();
  const themeMode = useResolvedAppThemeMode();
  const styles = getStyles(colors);
  const insets = useSafeAreaInsets();
  const { width, height } = useScreenSize();
  const beside = useLayoutClass() === 'expanded';
  const winter = useWinterMap();
  const { sky } = mapTint(colors, sceneLookFor(themeMode, winter));
  const [lineHeight, setLineHeight] = useState(HANDLE + 70);

  const usual = beside || !sheet ? 0 : tall === 'line' ? lineHeight : Math.round(height * SHARE[tall]);
  const top = header ? insets.top + HEADER : 0;
  const mapWidth = beside ? width - PANEL_WIDTH : width;
  const map = (
    <View style={[styles.map, beside && { left: PANEL_WIDTH }]} pointerEvents={header || beside ? 'auto' : 'none'}>
      <CityScene
        {...scene}
        insets={{ top, bottom: usual }}
        focus={(top + (height - usual - top) * 0.58) / height}
        width={mapWidth}
        isActive={isActive}
        themeMode={themeMode}
        colors={colors}
      />
      {header || beside ? (
        <View style={[styles.overSheet, { bottom: usual }]} pointerEvents="box-none">
          <Credit />
          {header?.onLocate ? <LocateButton onPress={header.onLocate} busy={!!header.locating} /> : null}
        </View>
      ) : null}
      {header ? <StageHeader {...header} sky={sky} top={insets.top} /> : null}
    </View>
  );
  const riding = !page && tall === 'ride';
  if (beside) {
    const list = sheet ? (
      <View style={[styles.fill, { paddingTop: insets.top + 16 }]}>
        {sheet.head}
        <BesideList>{sheet.body}</BesideList>
      </View>
    ) : null;
    return (
      <View style={styles.fill}>
        {map}
        <View style={styles.panel}>
          <LeftList under={riding}>{page ?? list}</LeftList>
          {riding ? <View style={StyleSheet.absoluteFill}>{list}</View> : null}
        </View>
      </View>
    );
  }
  const list = page || !sheet ? null : tall === 'line' ? (
    <View
      style={[styles.line, { paddingBottom: insets.bottom + 18 }]}
      onLayout={({ nativeEvent }) => setLineHeight(Math.round(nativeEvent.layout.height))}>
      <Ground />
      {sheet.head}
    </View>
  ) : <ListSheet key={tall} usual={usual} most={height - insets.top - HEADER - 4} raise={raise} side={Math.max((width - MEDIUM_COLUMN_WIDTH) / 2, 0)} {...sheet} />;
  return (
    <View style={styles.fill}>
      {map}
      <LeftList under={riding}>{list}</LeftList>
      {riding ? list : null}
      {page ? <View style={styles.page}>{page}</View> : null}
    </View>
  );
}

/**
 * The list a ride is opened from. It stays there unseen, as it was when the rider left it: a list built anew would have to be
 * scrolled back, and a sheet holds its list at the top until it is all the way up.
 */
function LeftList({ under, children }: { under: boolean; children: React.ReactNode }) {
  // Turned to its other side, a phone may show a ride with no list before it.
  const [left, setLeft] = useState(under ? null : children);
  if (!under && left !== children) setLeft(children);
  const onScreen = useOnScreen();
  return (
    <UnderCover covered={under} through style={[{ flex: 1 }, under && UNSEEN]}>
      <OnScreenContext value={onScreen && !under}>{under ? left : children}</OnScreenContext>
    </UnderCover>
  );
}
// Not `display: none`: without a size the list would lose its place.
const UNSEEN = Platform.OS === 'web' ? { visibility: 'hidden' } as object : { opacity: 0 };

function BesideList({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView
      scrollEnabled={useScrolls()} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled"
      contentContainerStyle={getStyles(useAppColors()).list}>
      {children}
    </ScrollView>
  );
}

// The sheet takes components for its handle and its ground. They have to stay the same ones, or they would be built anew on every render.
const HandleContext = createContext({ raised: false, press: () => {} });
function Handle() {
  const styles = getStyles(useAppColors());
  const { t } = useI18n();
  const { raised, press } = useContext(HandleContext);
  return (
    <Tappable accessibilityRole="button" accessibilityLabel={t(raised ? 'sheetLower' : 'sheetRaise')} onPress={press} style={styles.handle}>
      <View style={styles.grip} />
    </Tappable>
  );
}
function Back({ style, pointerEvents }: BottomSheetBackgroundProps) {
  return <View style={style} pointerEvents={pointerEvents}><Ground /></View>;
}
/** The theme's own ground with round corners, lifted off the map. */
function Ground() {
  const colors = useAppColors();
  const styles = getStyles(colors);
  return (
    <>
      <View style={styles.lift} />
      <View style={styles.back}><ThemeMotif theme={colors.theme} mode={colors.mode} /></View>
    </>
  );
}

function ListSheet({ usual, most, raise = 0, side, head, body }: {
  usual: number;
  most: number;
  raise?: number;
  side: number;
  head: React.ReactNode;
  body?: React.ReactNode;
}) {
  const styles = getStyles(useAppColors());
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const scrolls = useScrolls();
  const sheet = useRef<BottomSheet>(null);
  const list = useRef<BottomSheetScrollViewMethods>(null);
  const area = useRef<React.ComponentRef<typeof View>>(null);
  const [raised, setRaised] = useState(false);
  const [headHeight, setHeadHeight] = useState(100);
  useEffect(() => {
    if (raise) sheet.current?.snapToIndex(1);
  }, [raise]);

  // A wheel has no finger to pull the sheet with: first it takes the room there is, then the list scrolls.
  const wheel = useEffectEvent((event: WheelEvent) => {
    const up = event.deltaY > 0;
    if (up === raised) return false;
    if (!up) {
      for (let node = event.target as Element | null; node && node !== event.currentTarget; node = node.parentElement) {
        if (node.scrollTop > 0) return false;
      }
    }
    sheet.current?.snapToIndex(up ? 1 : 0);
    return true;
  });
  useEffect(() => {
    if (Platform.OS !== 'web' || !HOST.ownsWheel) return;
    const node = area.current as unknown as HTMLElement;
    let movedAt = 0;
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaY) < 4) return;
      if (event.timeStamp - movedAt < WHEEL_PAUSE_MS || wheel(event)) {
        if (event.timeStamp - movedAt >= WHEEL_PAUSE_MS) movedAt = event.timeStamp;
        event.preventDefault();
      }
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, []);

  return (
    <View ref={area} pointerEvents="box-none" style={[styles.area, { left: side, right: side }]}>
      <HandleContext value={{ raised, press: () => sheet.current?.snapToIndex(raised ? 0 : 1) }}>
      <BottomSheet
        ref={sheet}
        index={0}
        snapPoints={[usual, most]}
        onChange={index => setRaised(index === 1)}
        onAnimate={(_, next) => {
          if (next === 0) list.current?.scrollTo({ y: 0, animated: !reduceMotion });
        }}
        animateOnMount={!reduceMotion}
        enableDynamicSizing={false}
        enableOverDrag={false}
        keyboardBehavior="extend"
        overrideReduceMotion={reduceMotion ? ReduceMotion.Always : ReduceMotion.System}
        handleComponent={Handle}
        backgroundComponent={Back}
        accessible={false}
        accessibilityRole={null}
        accessibilityLabel={null}>
        <View onLayout={({ nativeEvent }) => setHeadHeight(nativeEvent.layout.height)}>{head}</View>
        <View style={{ height: most - HANDLE - headHeight }}>
          <BottomSheetScrollView
            ref={list}
            scrollEnabled={scrolls}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 24 }]}>
            {body}
          </BottomSheetScrollView>
        </View>
      </BottomSheet>
      </HandleContext>
    </View>
  );
}

function StageHeader({ title, over, onBack, backLabel, onSearch, onClose, sky, top }: NonNullable<React.ComponentProps<typeof MapStage>['header']> & { sky: string; top: number }) {
  const styles = getStyles(useAppColors());
  const copy = useTransitCopy();
  const say = useOnboardingText();
  const { t, resolvedLanguage } = useI18n();
  const long = title.length > (resolvedLanguage === 'ka' ? 11 : 17);
  return (
    <View style={styles.header} pointerEvents="box-none">
      <MapSky color={sky} />
      <View style={[styles.headerRow, { marginTop: top + 8 }]} pointerEvents="box-none">
        <RoundButton icon="arrow-left" label={backLabel ?? copy('back')} onPress={onBack} testID="finder-back" />
        <View style={styles.titleBox} pointerEvents="none">
          {over ? <Text style={styles.over} maxFontSizeMultiplier={1.3}>{over}</Text> : null}
          <Heading accessibilityRole="header" style={[styles.title, long && styles.longTitle]} numberOfLines={2} maxFontSizeMultiplier={1.2}>{title}</Heading>
        </View>
        {onSearch ? <RoundButton icon="magnify" label={say('field')} onPress={onSearch} testID="finder-search" /> : null}
        {onClose ? <RoundButton icon="close" label={t('commonCancel')} onPress={onClose} testID="stage-close" /> : null}
      </View>
    </View>
  );
}

function LocateButton({ onPress, busy }: { onPress: () => void; busy: boolean }) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const { t } = useI18n();
  return (
    <View style={styles.locate}>
      <RoundButton
        icon={busy ? 'crosshairs-question' : 'crosshairs-gps'} color={busy ? colors.primary : undefined} disabled={busy}
        label={t(busy ? 'mapLocatingMe' : 'mapLocateMe')} onPress={onPress} testID="finder-locate"
      />
    </View>
  );
}

function Credit() {
  const styles = getStyles(useAppColors());
  return (
    <Pressable
      accessibilityRole={HOST.opensLinks ? 'link' : 'text'}
      disabled={!HOST.opensLinks}
      accessibilityLabel="© OpenStreetMap"
      hitSlop={8}
      onPress={() => void Linking.openURL('https://www.openstreetmap.org/copyright')}
      style={styles.credit}>
      <Text style={styles.creditText} maxFontSizeMultiplier={1.2}>© OpenStreetMap</Text>
    </Pressable>
  );
}

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  fill: { flex: 1 },
  map: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, overflow: 'hidden' },
  panel: {
    position: 'absolute', left: 0, top: 0, bottom: 0, width: PANEL_WIDTH, overflow: 'hidden', backgroundColor: C.bg,
    borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: alpha(C.borderStrong, C.mode === 'dark' ? '90' : '70'),
  },
  page: { ...StyleSheet.absoluteFill, backgroundColor: C.bg },
  area: { position: 'absolute', top: 0, bottom: 0 },
  list: { paddingHorizontal: 12, paddingTop: 2, paddingBottom: 24, gap: 6 },
  handle: { height: HANDLE, alignItems: 'center', justifyContent: 'center' },
  grip: { width: 40, height: 5, borderRadius: 3, backgroundColor: C.textFaint },
  back: { ...StyleSheet.absoluteFill, backgroundColor: C.bg, borderTopLeftRadius: 26, borderTopRightRadius: 26, overflow: 'hidden' },
  // As tall as the round corners need, like the sheet on Buses: a larger shadow takes Android too much memory.
  lift: {
    position: 'absolute', top: 0, left: 0, right: 0, height: 60, borderRadius: 26,
    boxShadow: `0px -3px 14px ${C.mode === 'dark' ? 'rgba(0, 0, 0, 0.45)' : 'rgba(30, 20, 10, 0.16)'}`,
  },
  line: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 18 },
  overSheet: { position: 'absolute', left: 0, right: 0, height: 70 },
  credit: { position: 'absolute', left: 12, bottom: 10, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8, backgroundColor: alpha(C.surface, 'B8') },
  creditText: { color: C.textDim, fontSize: 10, lineHeight: 14, fontWeight: '600' },
  locate: { position: 'absolute', right: 14, bottom: 12 },
  header: { position: 'absolute', left: 0, right: 0, top: 0 },
  headerRow: { minHeight: 48, marginHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 11 },
  titleBox: { flex: 1, minWidth: 0 },
  over: { color: C.route380, fontSize: 13, lineHeight: 17, fontWeight: '700' },
  title: { color: C.text, fontSize: 25, lineHeight: 33, fontWeight: '800', letterSpacing: -0.5 },
  longTitle: { fontSize: 20, lineHeight: 26 },
}));
