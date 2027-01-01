import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { Heading } from '@/components/heading';
import { RenameStop } from '@/components/rename-stop';
import { EXIT_TOUCH, ExitRow } from '@/components/trip-exit';
import { UnderCover } from '@/components/under-cover';
import type { AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useI18n } from '@/hooks/use-i18n';
import type { AllLines, StopBoard } from '@/hooks/use-stop-board';
import { useFavorites } from '@/transit/favorites';
import { HOST } from '@/services/host';
import type { Favorite } from '@/transit/model';
import { waysBetween } from '@/transit/trip-exit';
import { hasCoordinates, tripHasStop, tripWithoutStop } from '@/transit/trip-stops';
import { createThemedStyles } from '@/utils/themed-styles';

/** The stop whose buses are listed below: its name, and what can be done with it. */
export function StopHeader({ trip, stop, joined, network, all, onNameHeight, onHeight, brief }: Pick<StopBoard, 'stop' | 'joined' | 'network'> & {
  trip: Favorite;
  /** Set where more leaves than the trip has. */
  all: AllLines | null;
  onNameHeight?: (height: number) => void;
  /** Of the name and what can be done with the stop together. */
  onHeight?: (height: number) => void;
  /** What takes the place of the line under the name as the sheet is lowered, and how far that has gone: 0 to 1. */
  brief?: { shown: SharedValue<number>; line: React.ReactNode; /** Set while this line is what is left to read. */ open?: () => void };
}) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const { t, localizedStopName, officialStopName } = useI18n();
  const [renaming, setRenaming] = useState(false);
  const { setExit } = useFavorites();
  const { shown, looking, order, total, lookBack } = stop;

  const name = localizedStopName(shown);
  const official = officialStopName(shown);
  // Where the rider boards needs no word on the screen: it is the stop one always sees.
  const place = !looking ? t('sceneYourStop') : order ? t('sceneStopOrder', { index: order, total }) : null;
  // What TTC's sign says, when the name above is not it.
  const sign = official === name ? null : official;
  const note = looking ? [place, sign].filter(Boolean).join(' · ') : sign;

  const lowered = brief?.open != null;
  const noteStyle = useAnimatedStyle(() => ({ opacity: brief ? 1 - brief.shown.get() : 1 }));
  const briefStyle = useAnimatedStyle(() => ({ opacity: brief ? brief.shown.get() : 0 }));
  // Level with the button for the exit, and beside the name once that button is gone with the lowered sheet.
  const rise = TO_NAME + (note ? LINE - BELOW_NAME : 0);
  const walkStyle = useAnimatedStyle(() => ({ transform: [{ translateY: brief ? -rise * brief.shown.get() : 0 }] }));

  // Walking there is Google Maps' job.
  const directions = HOST.opensLinks && hasCoordinates(shown)
    ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${shown.lat},${shown.lon}`)}&travelmode=walking`
    : null;
  const walk = directions ? (
    <IconAction icon="walk" label={t('mapDirectionsA11y', { stop: name })} role="link" onPress={() => void Linking.openURL(directions)} />
  ) : null;

  const exitRow = (
    <ExitRow
      key={trip.id}
      trip={trip}
      onChange={exit => setExit(trip.id, exit)}
      here={looking ? {
        stop: looking,
        reached: network != null && !!waysBetween(network, stop.boarding.id, looking.id)?.ways.length,
        onPick() {
          setExit(trip.id, looking);
          lookBack();
        },
      } : undefined}
    />
  );

  return (
    <View style={styles.header} onLayout={({ nativeEvent }) => onHeight?.(nativeEvent.layout.height)}>
      <View style={styles.row}>
        <View style={styles.copy}>
          <Pressable
            style={({ pressed }) => [styles.stop, pressed && styles.pressed]}
            onLayout={({ nativeEvent }) => onNameHeight?.(nativeEvent.layout.height - REACH - BELOW_NAME + LINE)}
            onPress={brief?.open ?? (() => setRenaming(true))}
            testID={looking ? `looking-stop-${shown.id}` : `active-boarding-stop-${shown.id}`}
            accessibilityRole="button"
            accessibilityLabel={[place, name, t(lowered ? 'sheetRaise' : 'stopRenameTitle')].filter(Boolean).join('. ')}>
            <Heading style={styles.name} numberOfLines={2}>
              {name}{'  '}
              <MaterialCommunityIcons name="pencil-outline" size={15} color={colors.textFaint} />
            </Heading>
          </Pressable>
          {/* Lowered, the sheet ends one line below the name: whatever else is there would stick out from behind the tabs. */}
          <View>
            <Animated.View style={noteStyle}>
              <UnderCover covered={lowered} style={null}>
                {note ? <Text style={styles.note} numberOfLines={1}>{note}</Text> : null}
                {looking ? null : exitRow}
              </UnderCover>
            </Animated.View>
            {brief ? (
              <Animated.View style={[styles.brief, briefStyle]} pointerEvents={lowered ? 'auto' : 'none'} aria-hidden>
                <Pressable accessible={false} focusable={false} onPress={brief.open}>{brief.line}</Pressable>
              </Animated.View>
            ) : null}
          </View>
        </View>
        {looking ? <IconAction icon="close" label={t('sceneMyStop')} onPress={lookBack} />
          : <Animated.View style={[styles.beside, walkStyle]}>{walk}</Animated.View>}
      </View>
      {looking || all ? (
        <Animated.View style={noteStyle}>
          <UnderCover covered={lowered} style={null}>
            {looking ? <LookingActions trip={trip} stop={stop} joined={joined} name={name}>{walk}</LookingActions> : null}
            {looking ? exitRow : null}
            {all ? <WhichBuses all={all} /> : null}
          </UnderCover>
        </Animated.View>
      ) : null}
      {renaming ? <RenameStop stop={{ id: shown.id, label: official }} onClose={() => setRenaming(false)} /> : null}
    </View>
  );
}

/** Whose buses are listed: the trip's, or everything that leaves from the stop. */
function WhichBuses({ all: { shown, show } }: { all: AllLines }) {
  const styles = getStyles(useAppColors());
  const { t } = useI18n();
  return (
    <View style={styles.which} accessibilityRole="radiogroup">
      {([[false, 'stopMyTrip'], [true, 'stopAllBuses']] as const).map(([value, label]) => (
        <Pressable
          key={label}
          accessibilityRole="radio"
          aria-checked={shown === value}
          hitSlop={{ top: 7, bottom: 7 }}
          onPress={() => show(value)}
          testID={value ? 'stop-all-buses' : 'stop-my-trip'}
          style={({ pressed }) => [styles.choice, shown === value && styles.chosen, pressed && styles.pressed]}>
          <Text style={[styles.choiceText, shown === value && styles.chosenText]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.3}>{t(label)}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** For a stop that is only looked at: board there from now on, or keep it among the trip's stops. */
function LookingActions({ trip, stop: { shown, lookBack }, joined, name, children }: Pick<StopBoard, 'stop' | 'joined'> & {
  trip: Favorite;
  name: string;
  children: React.ReactNode;
}) {
  const styles = getStyles(useAppColors());
  const { t } = useI18n();
  const { save, setStop } = useFavorites();
  const saved = tripHasStop(trip, shown.id);
  const withoutStop = saved ? tripWithoutStop(trip, shown.id) : null;
  const reachable = saved || joined != null;

  function boardHere() {
    if (saved) setStop(trip.id, shown.id);
    else if (joined) save({ ...joined, stopId: shown.id });
    lookBack();
  }

  function toggleSaved() {
    if (withoutStop) save(withoutStop);
    else if (joined) save(joined);
  }

  return (
    <View style={styles.actions}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !reachable }}
        disabled={!reachable}
        onPress={boardHere}
        testID="scene-board-here"
        style={({ pressed }) => [styles.board, pressed && styles.pressed, !reachable && styles.off]}>
        <Text style={styles.boardText} maxFontSizeMultiplier={1.4}>{t('sceneBoardHere')}</Text>
      </Pressable>
      <IconAction
        icon={saved ? 'star' : 'star-outline'}
        label={t(saved ? 'mapRemoveSavedStopA11y' : 'mapSaveStopA11y', { stop: name })}
        selected={saved}
        disabled={saved ? !withoutStop : !joined}
        onPress={toggleSaved}
      />
      {children}
    </View>
  );
}

function IconAction({ icon, label, role = 'button', selected, disabled = false, onPress }: {
  icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  label: string;
  role?: 'button' | 'link';
  selected?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.icon, pressed && styles.pressed, disabled && styles.off]}>
      <MaterialCommunityIcons name={icon} size={22} color={colors.text} />
    </Pressable>
  );
}

const REACH = 12;
const BELOW_NAME = 10;
/** The one under the name: what the stop is, or the next bus once the sheet is lowered. */
const LINE = 26;
/** From the row of the exit up to the end of the line under the name. */
const TO_NAME = EXIT_TOUCH + BELOW_NAME - LINE;

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  header: { paddingLeft: 22, paddingRight: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  copy: { flex: 1, minWidth: 0 },
  // Can be touched from further up than it stands, where there is nothing else to touch.
  stop: { minHeight: 48, marginTop: -REACH, paddingTop: REACH, paddingBottom: BELOW_NAME },
  name: { color: C.text, fontSize: 20, lineHeight: 26, fontWeight: '800', letterSpacing: -0.2 },
  note: { marginTop: -BELOW_NAME, color: C.textDim, fontSize: 13, lineHeight: LINE, fontWeight: '600' },
  brief: { position: 'absolute', left: 0, right: 0, top: -BELOW_NAME, height: LINE, justifyContent: 'center' },
  beside: { alignSelf: 'flex-end' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 8 },
  board: { flex: 1, minHeight: 48, borderRadius: 24, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: C.primary },
  boardText: { color: C.bg, fontSize: 16, lineHeight: 22, fontWeight: '800' },
  which: { flexDirection: 'row', marginVertical: 8, padding: 3, borderRadius: 20, backgroundColor: C.surfaceHigh },
  choice: { flex: 1, minHeight: 34, borderRadius: 17, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  chosen: { backgroundColor: C.surface },
  choiceText: { color: C.textDim, fontSize: 14, lineHeight: 20, fontWeight: '700' },
  chosenText: { color: C.text, fontWeight: '800' },
  icon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: C.surfaceHigh },
  pressed: { opacity: 0.6 },
  off: { opacity: 0.4 },
}));
