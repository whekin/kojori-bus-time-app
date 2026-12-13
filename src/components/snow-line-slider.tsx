import React, { useState } from 'react';
import { StyleSheet, Text, View, type AccessibilityActionEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { ClipPath, Defs, G, Path } from 'react-native-svg';

import { Fonts } from '@/constants/theme';
import { useAppColors, useResolvedAppThemeMode } from '@/hooks/use-app-colors';
import { useI18n, type TranslationKey } from '@/hooks/use-i18n';
import { SNOW_STEPS } from '@/scene/season';
import { NO_SNOW, SNOW_EVERYWHERE, type SnowLine } from '@/scene/tiles';

const HILL_HEIGHT = 148;
const TRACK_HEIGHT = 44;
const THUMB = 26;
/** Metres above the sea at the foot and the top of the drawing. */
const LOW = 300;
const HIGH = 1660;

/** The road from Tbilisi to Kojori: how far along, 0 to 1 (not to scale), and how high. */
const ROAD: [along: number, height: number][] = [
  [0, 400], [0.08, 405], [0.15, 440], [0.21, 490], [0.27, 600], [0.33, 710], [0.39, 770], [0.43, 800], [0.49, 865], [0.55, 905],
  [0.61, 950], [0.67, 1000], [0.72, 1040], [0.78, 1120], [0.83, 1190], [0.88, 1280], [0.93, 1336], [0.97, 1362], [1, 1345],
];
const PLACES: { key: TranslationKey; along: number; height: number }[] = [
  { key: 'cityTbilisi', along: 0.1, height: 412 },
  { key: 'placeShindisi', along: 0.47, height: 845 },
  { key: 'placeTabakhmela', along: 0.71, height: 1032 },
  { key: 'cityKojori', along: 0.91, height: 1315 },
];
const INK = {
  light: { sky: '#C3D6EE', ground: '#B3A270', snow: '#F7FAFE', dot: '#143F38' },
  dark: { sky: '#232E5A', ground: '#6F6C60', snow: '#C6CDE3', dot: '#F4F0E8' },
};

/** Where snow on this line is first met on the way up, in the rider's words. */
function reachKey(line: SnowLine): TranslationKey {
  if (line === SNOW_EVERYWHERE) return 'snowReachCity';
  if (line === NO_SNOW) return 'snowReachNowhere';
  if (line <= 500) return 'snowReachSlopes';
  if (line <= 700) return 'snowReachOkrokana';
  if (line <= 800) return 'snowReachShindisi';
  if (line <= 1000) return 'snowReachTabakhmela';
  return line <= 1100 ? 'snowReachKiketi' : 'snowReachKojori';
}

/**
 * Sets how high the snow starts on the winter map. The road up to Kojori above the track
 * shows what that covers; `onChange` is called once, when the rider lets go.
 */
export function SnowLineSlider({ value, onChange }: { value: SnowLine; onChange: (line: SnowLine) => void }) {
  const colors = useAppColors();
  const ink = INK[useResolvedAppThemeMode()];
  const { t } = useI18n();
  const [width, setWidth] = useState(0);
  const [held, setHeld] = useState<number | null>(null);
  const last = SNOW_STEPS.length - 1;
  const step = held ?? Math.max(SNOW_STEPS.indexOf(value), 0);
  const line = SNOW_STEPS[step]!;
  const room = Math.max(width - THUMB, 1);

  const stepAt = (x: number) => Math.min(Math.max(Math.round((x - THUMB / 2) / room * last), 0), last);
  const move = (x: number) => setHeld(stepAt(x));
  const choose = (next: number) => {
    setHeld(null);
    onChange(SNOW_STEPS[next]!);
  };
  const release = (x: number) => choose(stepAt(x));
  const cancel = () => setHeld(null);

  // A finger going up or down scrolls the page.
  const drag = Gesture.Pan().activeOffsetX([-6, 6]).failOffsetY([-12, 12])
    .onUpdate(event => { scheduleOnRN(move, event.x); })
    .onEnd(event => { scheduleOnRN(release, event.x); })
    .onFinalize((_event, success) => { if (!success) scheduleOnRN(cancel); });
  const tap = Gesture.Tap().onEnd(event => { scheduleOnRN(release, event.x); });

  const title = line === SNOW_EVERYWHERE ? t('settingsSnowEverywhere')
    : line === NO_SNOW ? t('settingsSnowNowhere')
    : t('settingsSnowFrom', { height: line });
  const reach = t(reachKey(line));

  const y = (height: number) => HILL_HEIGHT * (HIGH - height) / (HIGH - LOW);
  const hill = `M0 ${HILL_HEIGHT} ${ROAD.map(([along, height]) => `L${(along * width).toFixed(1)} ${y(height).toFixed(1)}`).join(' ')} L${width} ${HILL_HEIGHT} Z`;
  const edge = y(Math.min(Math.max(line, LOW), HIGH));
  const ripples = Array.from({ length: 13 }, (_, i) => `L${(width * (1 - i / 12)).toFixed(1)} ${(edge + (i % 2 ? 4 : -3)).toFixed(1)}`).join(' ');
  const snow = `M0 -10 L${width} -10 ${ripples} Z`;

  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={t('settingsSnowLine')}
      accessibilityValue={{ text: `${title}. ${reach}` }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={({ nativeEvent: { actionName } }: AccessibilityActionEvent) => {
        const next = step + (actionName === 'increment' ? 1 : -1);
        if (next >= 0 && next <= last) choose(next);
      }}>
      <View style={styles.hill} onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
        {width ? (
          <Svg width={width} height={HILL_HEIGHT} style={{ backgroundColor: ink.sky }}>
            <Defs><ClipPath id="snow-hill"><Path d={hill} /></ClipPath></Defs>
            <Path d={hill} fill={ink.ground} />
            <G clipPath="url(#snow-hill)">{line === NO_SNOW ? null : <Path d={line === SNOW_EVERYWHERE ? hill : snow} fill={ink.snow} />}</G>
          </Svg>
        ) : null}
        {width ? PLACES.map(place => (
          <View key={place.key} pointerEvents="none" style={[styles.place, { left: place.along * width - 50, top: y(place.height) - 25 }]}>
            <Text style={[styles.placeName, { color: ink.dot }]} maxFontSizeMultiplier={1.2} numberOfLines={1}>{t(place.key)}</Text>
            <View style={[styles.dot, { backgroundColor: ink.dot }]} />
          </View>
        )) : null}
      </View>
      <View style={styles.body}>
        <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
        <Text style={[styles.reach, { color: colors.textDim }]}>{reach}</Text>
        <GestureDetector gesture={Gesture.Race(drag, tap)}>
          <View style={styles.track} collapsable={false}>
            <View style={[styles.rail, { backgroundColor: colors.surfaceRaised }]} />
            {SNOW_STEPS.map((stop, i) => (
              <View key={stop} style={[styles.notch, { backgroundColor: colors.borderStrong, left: THUMB / 2 + room * i / last - 1.5 }]} />
            ))}
            <View style={[styles.thumb, { left: room * step / last, backgroundColor: colors.primary, borderColor: colors.surface }]} />
          </View>
        </GestureDetector>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hill: { height: HILL_HEIGHT, overflow: 'hidden' },
  place: { position: 'absolute', width: 100, alignItems: 'center', gap: 3 },
  placeName: { fontSize: 11, lineHeight: 15, fontWeight: '700' },
  dot: { width: 7, height: 7, borderRadius: 4 },
  body: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8 },
  title: { fontFamily: Fonts.rounded, fontSize: 17, lineHeight: 23, fontWeight: '800' },
  reach: { fontSize: 13, lineHeight: 18, marginTop: 1 },
  track: { height: TRACK_HEIGHT, justifyContent: 'center', marginTop: 4 },
  rail: { height: 6, borderRadius: 3, marginHorizontal: THUMB / 2 - 3 },
  notch: { position: 'absolute', top: TRACK_HEIGHT / 2 - 1.5, width: 3, height: 3, borderRadius: 2 },
  thumb: { position: 'absolute', top: (TRACK_HEIGHT - THUMB) / 2, width: THUMB, height: THUMB, borderRadius: THUMB / 2, borderWidth: 3 },
});
