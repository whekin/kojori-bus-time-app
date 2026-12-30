import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Heading } from '@/components/heading';
import { alpha, type AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useI18n } from '@/hooks/use-i18n';
import { useTransitCopy } from '@/transit/copy';
import type { TransitCopyKey } from '@/transit/copy-values';
import { useFavorites } from '@/transit/favorites';
import {
  reverseTrip,
  tripRoutes,
  tripStopId,
  tripStops,
  type Favorite,
} from '@/transit/model';
import { useTripUi } from '@/transit/trip-ui';
import { RouteTag, tripAccent, useFavoriteTitle } from '@/transit/ui';
import { createThemedStyles } from '@/utils/themed-styles';

const UNDO_WINDOW_MS = 6000;

type Removed = { trip: Favorite; index: number; title: string };

const getStyles = createThemedStyles(createStyles);

/** Russian needs three plural forms; English and Georgian only pick one/other. */
export function tripCountKey(count: number, language: 'en' | 'ka' | 'ru'): TransitCopyKey {
  const n = Math.abs(Math.trunc(count));
  if (language === 'ru') {
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return 'tripsCountOne';
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'tripsCountFew';
    return 'tripsCountMany';
  }
  return n === 1 ? 'tripsCountOne' : 'tripsCountMany';
}

/** "3 trips", pluralised for the app language. */
export function useTripCountLabel() {
  const copy = useTransitCopy();
  const { resolvedLanguage } = useI18n();
  return (count: number) => copy(tripCountKey(count, resolvedLanguage), { count });
}

/**
 * Saved trips in the settings card style: tap to edit, reorder, delete with
 * undo, and a shortcut to add the way back when a trip has none yet.
 */
export function SettingsTripsCard() {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const copy = useTransitCopy();
  const { formatCount, localizedStopName } = useI18n();
  const favoriteTitle = useFavoriteTitle();
  const { openEditor } = useTripUi();
  const { state, remove, restore, move } = useFavorites();
  const [removed, setRemoved] = useState<Removed | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const trips = state.favorites;

  useEffect(() => () => {
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
  }, []);

  function handleRemove(trip: Favorite, index: number) {
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setRemoved({ trip, index, title: favoriteTitle(trip) });
    remove(trip.id);
    undoTimerRef.current = setTimeout(() => setRemoved(null), UNDO_WINDOW_MS);
  }

  function handleUndo() {
    if (!removed) return;
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    restore(removed.trip, Math.min(removed.index, trips.length));
    setRemoved(null);
  }

  const undoIndex = removed ? Math.min(removed.index, trips.length) : -1;
  const rows: React.ReactNode[] = trips.map((trip, index) => {
    const title = favoriteTitle(trip);
    const accent = tripAccent(trip, colors);
    const stops = tripStops(trip);
    const activeStop = stops.find(stop => stop.id === tripStopId(trip)) ?? stops[0];
    const stopLabel = activeStop ? localizedStopName(activeStop) : '';
    const stopDetail = stops.length > 1
      ? `${stopLabel} · ${formatCount('stops', stops.length)}`
      : stopLabel;
    const way = trip.exit ? `${stopDetail} → ${localizedStopName(trip.exit)}` : stopDetail;
    const routes = tripRoutes(trip);
    const canAddReturn = !reverseTrip(trip, trips);
    const isFirst = index === 0;
    const isLast = index === trips.length - 1;

    return (
      <View key={trip.id} testID={`settings-trip-${trip.id}`}>
        <View style={styles.tripRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={copy('tripsEdit', { title })}
            accessibilityHint={way}
            onPress={() => openEditor({ id: trip.id })}
            style={({ pressed }) => [styles.tripMain, pressed && { backgroundColor: colors.panel }]}>
            <View style={styles.badgeRow}>
              {routes.map(route => <RouteTag key={route.id} route={route} trip={trip} />)}
            </View>
            <Heading style={styles.tripTitle} numberOfLines={2}>{title}</Heading>
            {way ? (
              <View style={styles.stopLine}>
                <MaterialCommunityIcons name="map-marker-outline" size={13} color={colors.textFaint} />
                <Text style={styles.stopText} numberOfLines={trip.exit ? 2 : 1}>{way}</Text>
              </View>
            ) : null}
          </Pressable>
          <View style={styles.controls}>
            {trips.length > 1 ? (
              <View style={styles.reorder}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={copy('tripsMoveUp', { title })}
                  accessibilityState={{ disabled: isFirst }}
                  disabled={isFirst}
                  hitSlop={4}
                  onPress={() => move(trip.id, -1)}
                  style={({ pressed }) => [styles.iconButton, pressed && { backgroundColor: colors.panel }]}>
                  <MaterialCommunityIcons
                    name="chevron-up"
                    size={20}
                    color={isFirst ? colors.border : colors.textDim}
                  />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={copy('tripsMoveDown', { title })}
                  accessibilityState={{ disabled: isLast }}
                  disabled={isLast}
                  hitSlop={4}
                  onPress={() => move(trip.id, 1)}
                  style={({ pressed }) => [styles.iconButton, pressed && { backgroundColor: colors.panel }]}>
                  <MaterialCommunityIcons
                    name="chevron-down"
                    size={20}
                    color={isLast ? colors.border : colors.textDim}
                  />
                </Pressable>
              </View>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={copy('tripsDelete', { title })}
              hitSlop={4}
              onPress={() => handleRemove(trip, index)}
              style={({ pressed }) => [
                styles.iconButton,
                styles.deleteButton,
                pressed && { backgroundColor: alpha(colors.error, '12') },
              ]}>
              <MaterialCommunityIcons name="trash-can-outline" size={19} color={colors.textFaint} />
            </Pressable>
          </View>
        </View>
        {canAddReturn ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${copy('tripReturnAdd')}: ${title}`}
            onPress={() => openEditor({ reverseOf: trip.id })}
            style={({ pressed }) => [styles.returnAction, pressed && { opacity: 0.6 }]}>
            <MaterialCommunityIcons name="swap-horizontal" size={15} color={accent} />
            <Text style={[styles.returnActionText, { color: accent }]}>{copy('tripReturnAdd')}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  });

  if (removed) {
    rows.splice(
      undoIndex,
      0,
      <View
        key={`removed-${removed.trip.id}`}
        accessibilityLiveRegion="polite"
        style={[styles.undoRow, { backgroundColor: alpha(colors.warning, '0E') }]}>
        <Text style={styles.undoText} numberOfLines={2}>
          {copy('tripsRemoved', { title: removed.title })}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copy('undo')}
          hitSlop={8}
          onPress={handleUndo}
          style={({ pressed }) => [
            styles.undoButton,
            { backgroundColor: alpha(colors.primary, pressed ? '2A' : '1C') },
          ]}>
          <MaterialCommunityIcons name="undo-variant" size={15} color={colors.primary} />
          <Text style={[styles.undoButtonText, { color: colors.primary }]}>{copy('undo')}</Text>
        </Pressable>
      </View>,
    );
  }

  return (
    <View style={styles.card}>
      {rows.length === 0 ? (
        <View style={styles.emptyState}>
          <Heading style={styles.emptyTitle}>{copy('tripsEmpty')}</Heading>
          <Text style={styles.emptyNote}>{copy('tripsEmptyNote')}</Text>
        </View>
      ) : (
        rows.map((row, index) => (
          <React.Fragment key={(row as React.ReactElement).key ?? index}>
            {index > 0 ? <View style={styles.itemDivider} /> : null}
            {row}
          </React.Fragment>
        ))
      )}
      <View style={styles.itemDivider} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={copy('tripAdd')}
        testID="settings-trip-add"
        onPress={() => openEditor()}
        style={({ pressed }) => [styles.addButton, pressed && { backgroundColor: colors.panel }]}>
        <MaterialCommunityIcons name="plus" size={18} color={colors.primary} />
        <Text style={[styles.addButtonText, { color: colors.primary }]}>{copy('tripAdd')}</Text>
      </Pressable>
    </View>
  );
}

function createStyles(C: AppColors) {
  return StyleSheet.create({
    card: { backgroundColor: C.surface, borderRadius: 22, borderWidth: 1, borderColor: C.border, overflow: 'hidden' },
    itemDivider: { height: StyleSheet.hairlineWidth, backgroundColor: C.border, marginLeft: 16 },
    tripRow: { flexDirection: 'row', alignItems: 'stretch' },
    tripMain: { flex: 1, minWidth: 0, paddingLeft: 16, paddingRight: 8, paddingVertical: 14, gap: 6 },
    badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    tripTitle: { color: C.text, fontSize: 19, lineHeight: 24, fontWeight: '800', letterSpacing: -0.3 },
    stopLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    stopText: { flex: 1, color: C.textDim, fontSize: 13, lineHeight: 18 },
    controls: { flexDirection: 'row', alignItems: 'center', paddingRight: 8, gap: 2 },
    reorder: { alignItems: 'center', gap: 2 },
    iconButton: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
    deleteButton: { marginLeft: 2 },
    returnAction: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 6,
      marginLeft: 16,
      marginTop: -6,
      paddingVertical: 8,
      paddingRight: 12,
      marginBottom: 6,
    },
    returnActionText: { fontSize: 13, fontWeight: '700' },
    undoRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingLeft: 17,
      paddingRight: 12,
      paddingVertical: 14,
    },
    undoText: { flex: 1, color: C.textDim, fontSize: 13, lineHeight: 18, fontWeight: '600' },
    undoButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      borderRadius: 999,
      paddingHorizontal: 14,
      paddingVertical: 8,
    },
    undoButtonText: { fontSize: 13, fontWeight: '800' },
    emptyState: { paddingHorizontal: 18, paddingVertical: 18, gap: 5 },
    emptyTitle: { color: C.text, fontSize: 18, fontWeight: '800', letterSpacing: -0.2 },
    emptyNote: { color: C.textDim, fontSize: 13, lineHeight: 18 },
    addButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingHorizontal: 16,
      paddingVertical: 14,
    },
    addButtonText: { fontSize: 15, fontWeight: '700' },
  });
}
