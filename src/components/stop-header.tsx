import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { kojoriTripDirection } from '@/components/map-trip';
import { RenameStop } from '@/components/rename-stop';
import { getStopCuration } from '@/constants/curated-stops';
import type { AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useI18n } from '@/hooks/use-i18n';
import type { useStopInHand } from '@/hooks/use-stop-in-hand';
import { useFavorites } from '@/transit/favorites';
import type { Favorite } from '@/transit/model';
import { hasCoordinates, stopAdditions, tripHasStop, tripWithoutStop } from '@/transit/trip-stops';
import { createThemedStyles } from '@/utils/themed-styles';

type StopInHand = ReturnType<typeof useStopInHand>;

/** The stop whose buses are listed below: its name, and what can be done with it. */
export function StopHeader({ trip, stop, patternStops, onNameHeight, brief }: {
  trip: Favorite;
  stop: StopInHand;
  patternStops: Parameters<typeof stopAdditions>[1];
  onNameHeight?: (height: number) => void;
  /** What takes the place of the line under the name as the sheet is lowered, and how far that has gone: 0 to 1. */
  brief?: { shown: SharedValue<number>; line: React.ReactNode; /** Set while only this line is left. */ open?: () => void };
}) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const { t, resolvedLanguage, localizedStopName, officialStopName } = useI18n();
  const [renaming, setRenaming] = useState(false);
  const { shown, looking, order, total, previous, next, look, lookBack } = stop;

  const name = localizedStopName(shown);
  const official = officialStopName(shown);
  const kojoriDirection = kojoriTripDirection(trip);
  const curation = kojoriDirection && getStopCuration(kojoriDirection, shown.id, resolvedLanguage);
  // "Center" under "Kojori Center" says nothing.
  const badge = curation && !name.includes(curation.badge) ? curation.badge : null;
  const place = !looking ? t('sceneYourStop') : order ? t('sceneStopOrder', { index: order, total }) : null;
  // What TTC's sign says, when the name above is not it.
  const note = [place, official === name ? badge : official].filter(Boolean).join(' · ');

  const noteStyle = useAnimatedStyle(() => ({ opacity: brief ? 1 - brief.shown.get() : 1 }));
  const briefStyle = useAnimatedStyle(() => ({ opacity: brief ? brief.shown.get() : 0 }));

  // Walking there is Google Maps' job.
  const directions = hasCoordinates(shown)
    ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${shown.lat},${shown.lon}`)}&travelmode=walking`
    : null;
  const walk = directions ? (
    <IconAction icon="walk" label={t('mapDirectionsA11y', { stop: name })} role="link" onPress={() => void Linking.openURL(directions)} />
  ) : null;

  return (
    <View style={styles.header}>
      <View style={styles.row} onLayout={({ nativeEvent }) => onNameHeight?.(nativeEvent.layout.height)}>
        <Pressable
          style={({ pressed }) => [styles.stop, pressed && styles.pressed]}
          onPress={brief?.open ?? (() => setRenaming(true))}
          accessibilityRole="adjustable"
          accessibilityLabel={[place, name].filter(Boolean).join('. ')}
          accessibilityActions={[
            { name: 'increment', label: t('sceneNextStop') },
            { name: 'decrement', label: t('scenePreviousStop') },
            { name: 'activate', label: t('stopRenameTitle') },
          ]}
          onAccessibilityAction={({ nativeEvent }) => {
            if (nativeEvent.actionName === 'activate') {
              setRenaming(true);
              return;
            }
            const neighbour = nativeEvent.actionName === 'increment' ? next : previous;
            if (neighbour) look(neighbour);
          }}>
          <Text style={styles.name} numberOfLines={2} testID={looking ? `looking-stop-${shown.id}` : `active-boarding-stop-${shown.id}`}>
            {name}{'  '}
            <MaterialCommunityIcons name="pencil-outline" size={15} color={colors.textFaint} />
          </Text>
          <View>
            <Animated.View style={noteStyle}>
              <Text style={styles.note} numberOfLines={1}>{note}</Text>
            </Animated.View>
            {brief ? <Animated.View style={[styles.brief, briefStyle]} pointerEvents="none">{brief.line}</Animated.View> : null}
          </View>
        </Pressable>
        {looking ? <IconAction icon="close" label={t('sceneMyStop')} onPress={lookBack} /> : walk}
      </View>
      {looking ? <LookingActions trip={trip} stop={stop} patternStops={patternStops} name={name}>{walk}</LookingActions> : null}
      {renaming ? <RenameStop stop={{ id: shown.id, label: official }} onClose={() => setRenaming(false)} /> : null}
    </View>
  );
}

/** For a stop that is only looked at: board there from now on, or keep it among the trip's stops. */
function LookingActions({ trip, stop: { shown, lookBack }, patternStops, name, children }: {
  trip: Favorite;
  stop: StopInHand;
  patternStops: Parameters<typeof stopAdditions>[1];
  name: string;
  children: React.ReactNode;
}) {
  const styles = getStyles(useAppColors());
  const { t } = useI18n();
  const { save, setStop } = useFavorites();
  const saved = tripHasStop(trip, shown.id);
  const additions = saved ? [] : stopAdditions(trip, patternStops, shown);
  const withoutStop = saved ? tripWithoutStop(trip, shown.id) : null;
  const reachable = saved || additions.length > 0;

  function boardHere() {
    if (saved) setStop(trip.id, shown.id);
    else save({ ...trip, boardings: [...trip.boardings, ...additions], stopId: shown.id });
    lookBack();
  }

  function toggleSaved() {
    if (withoutStop) save(withoutStop);
    else if (additions.length) save({ ...trip, boardings: [...trip.boardings, ...additions] });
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
        disabled={saved ? !withoutStop : !additions.length}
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

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  header: { paddingLeft: 22, paddingRight: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stop: { flex: 1, minWidth: 0, minHeight: 48, justifyContent: 'center', gap: 1 },
  name: { color: C.text, fontSize: 19, lineHeight: 25, fontWeight: '800', letterSpacing: -0.2 },
  note: { color: C.textDim, fontSize: 13, lineHeight: 26, fontWeight: '600' },
  brief: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, justifyContent: 'center' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 8 },
  board: { flex: 1, minHeight: 46, borderRadius: 23, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: C.primary },
  boardText: { color: C.bg, fontSize: 16, lineHeight: 22, fontWeight: '800' },
  icon: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: C.surfaceHigh },
  pressed: { opacity: 0.6 },
  off: { opacity: 0.4 },
}));
