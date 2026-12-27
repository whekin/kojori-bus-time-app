import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import React, { useEffect, useEffectEvent, useImperativeHandle, useState, type Ref } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Heading, useHeadingFace } from '@/components/heading';
import { alpha, MaxContentWidth, type AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useI18n } from '@/hooks/use-i18n';
import { useNotServed } from '@/hooks/use-not-served';
import { useLocation } from '@/hooks/use-location';
import { capitalize } from '@/i18n/capitalize';
import { useTransitCopy } from '@/transit/copy';
import {
  detailsQuery,
  geometryQuery,
  INITIAL_ROUTES,
  routesQuery,
  scheduleQuery,
  stopRoutesQuery,
  stopsQuery,
} from '@/transit/data';
import { useFavorites } from '@/transit/favorites';
import {
  activeBoardings,
  boardingKey,
  isMinibus,
  isPlainBus,
  lookupStopId,
  patternKey,
  reverseTrip,
  tripPatterns,
  tripRoutes,
  tripStopId,
  tripStops,
  twinTrip,
  type Boarding,
  type Favorite,
  type TransitPattern,
  type TransitRoute,
} from '@/transit/model';
import { servedInstead } from '@/transit/detours';
import { patternLabel, routeName } from '@/transit/kojori';
import type { TripEditorHandle, TripEditorOptions } from '@/transit/trip-ui';
import { RouteTag, routeColor, transitModeIcon, tripAccent, useFavoriteTitle } from '@/transit/ui';
import type { StopInfo } from '@/services/ttc';
import { createThemedStyles } from '@/utils/themed-styles';

const NO_ROUTE: TransitRoute = { id: '', shortName: '', longName: '', mode: 'BUS' };
const MAX_SUGGESTION_ROUTES = 10;

type Step = 'route' | 'direction' | 'stop' | 'trip' | 'done';
type RoutePattern = { route: TransitRoute; pattern: TransitPattern };

function newTripId() {
  return `trip:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 8)}`;
}

function distanceMeters(a: { latitude: number; longitude: number }, stop: StopInfo) {
  if (typeof stop.lat !== 'number' || typeof stop.lon !== 'number') return Infinity;
  const rad = Math.PI / 180;
  const dLat = (stop.lat - a.latitude) * rad;
  const dLon = (stop.lon - a.longitude) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.latitude * rad) * Math.cos(stop.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

/** The draft as it will look with these routes, so colours match the result. */
function withPreview(trip: Favorite, patterns: RoutePattern[]): Favorite {
  return {
    ...trip,
    boardings: [
      ...trip.boardings,
      ...patterns.map(p => ({ ...p, stop: { id: '', label: '' } })),
    ],
  };
}

/** Add one boarding per pattern that calls at the stop. */
function withStop(
  boardings: Boarding[],
  patterns: RoutePattern[],
  stopsOf: (p: RoutePattern) => StopInfo[] | undefined,
  stop: StopInfo,
) {
  const added = patterns
    .filter(p => {
      // Kojori's first stop is listed under the bridge stop it shares buses with.
      const lookupId = lookupStopId({ ...p, stop });
      return stopsOf(p)?.some(s => s.id === stop.id || s.id === lookupId);
    })
    .map(p => ({ route: p.route, pattern: p.pattern, stop }));
  return [
    ...boardings,
    ...added.filter(b => !boardings.some(o => boardingKey(o) === boardingKey(b))),
  ];
}

/**
 * Full-screen flow for adding or editing a trip. A trip is built route by
 * route: choose a route, its direction and the stop you board at; later
 * routes reuse the stops already saved wherever they call.
 */
export function TripEditor({
  ref,
  options,
  onClose,
  onRestart,
}: {
  ref?: Ref<TripEditorHandle>;
  options: TripEditorOptions;
  /** `saved` when there is a new or changed trip to show, not when the rider only leaves. */
  onClose: (saved: boolean) => void;
  onRestart: (options: TripEditorOptions) => void;
}) {
  const colors = useAppColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const copy = useTransitCopy();
  const { t, ttcLocale, resolvedLanguage, localizedStopName } = useI18n();
  const headingFace = useHeadingFace();
  const tripTitle = useFavoriteTitle();
  const client = useQueryClient();
  const { state, save, remove, select, saveError } = useFavorites();
  const existing = state.favorites.find(f => f.id === options.id);
  const reverseSource = state.favorites.find(f => f.id === options.reverseOf);

  const [draft, setDraft] = useState<Favorite>(
    () => existing ?? { id: newTripId(), title: '', boardings: [] },
  );
  const [step, setStep] = useState<Step>(existing ? 'trip' : reverseSource ? 'stop' : 'route');
  const [pending, setPending] = useState<RoutePattern[]>([]);
  const [route, setRoute] = useState<TransitRoute | null>(null);
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState('all');
  const [confirmDelete, setConfirmDelete] = useState(false);

  // ── Data ──────────────────────────────────────────────────────────────────
  const catalog = useQuery({ ...routesQuery(ttcLocale), enabled: step === 'route' });
  const details = useQuery({
    ...detailsQuery(route ?? NO_ROUTE, ttcLocale),
    enabled: Boolean(route) && step === 'direction',
  });
  const reverseRoutes = reverseSource ? tripRoutes(reverseSource) : [];
  const reverseDetails = useQueries({
    queries: reverseRoutes.map(r => ({
      ...detailsQuery(r, ttcLocale),
      enabled: step === 'stop' && draft.boardings.length === 0,
    })),
  });
  // The way back runs the same routes; on each, take the first pattern the
  // source trip does not use.
  const reversePending: RoutePattern[] = reverseSource
    ? reverseDetails.flatMap(q => {
        const detail = q.data;
        if (!detail) return [];
        const used = new Set(tripPatterns(reverseSource).map(patternKey));
        const route: TransitRoute = {
          id: detail.id,
          shortName: detail.shortName,
          longName: detail.longName,
          mode: detail.mode,
        };
        const pattern = detail.patterns.find(p => !used.has(patternKey({ route, pattern: p })));
        return pattern ? [{ route, pattern }] : [];
      })
    : [];
  const choosing =
    pending.length || draft.boardings.length ? pending : reversePending;
  // "Add the way back" waits on the route details; once they settle without a
  // direction to offer it stops spinning; only a failed load offers Retry.
  const choosingReverse = Boolean(reverseSource) && !pending.length && !draft.boardings.length;
  const reverseLoading = choosingReverse && reverseDetails.some(q => q.isLoading);
  const reverseFailed =
    choosingReverse && !reverseLoading && !reversePending.length && reverseDetails.some(q => q.isError);

  const draftPatterns: RoutePattern[] = tripPatterns(draft);
  const patternsForStops = [...choosing, ...draftPatterns].filter(
    (p, i, all) => all.findIndex(o => patternKey(o) === patternKey(p)) === i,
  );
  const patternStops = useQueries({
    queries: patternsForStops.map(p => stopsQuery(p, ttcLocale)),
  });
  const stopsOf = (p: RoutePattern) =>
    patternStops[patternsForStops.findIndex(o => patternKey(o) === patternKey(p))]?.data;

  // Suggestions: routes TTC lists at the active stop whose patterns continue
  // to the same destination (same headsign, or one of our last stops later on).
  const activeStopId = tripStopId(draft);
  // TTC lists Kojori's first stop under the bridge stop it shares buses with.
  const firstActive = activeBoardings(draft)[0];
  const lookupId = firstActive ? lookupStopId(firstActive) : activeStopId;
  const destinationStops = new Set(
    draftPatterns.flatMap(p => (stopsOf(p) ?? []).slice(-3).map(s => s.id)),
  );
  const headsigns = new Set(draftPatterns.map(p => p.pattern.headsign.trim().toLowerCase()));
  const stopRoutes = useQuery({
    ...stopRoutesQuery(lookupId, ttcLocale),
    enabled: step === 'trip' && Boolean(lookupId),
  });
  const candidates = (stopRoutes.data ?? [])
    .filter(r => !draft.boardings.some(b => b.route.id === r.id))
    .slice(0, MAX_SUGGESTION_ROUTES);
  const candidateDetails = useQueries({
    queries: candidates.map(r => ({ ...detailsQuery(r, ttcLocale), enabled: step === 'trip' })),
  });
  const candidatePatterns: RoutePattern[] = candidateDetails.flatMap((q, i) =>
    (q.data?.patterns ?? []).map(pattern => ({ route: candidates[i], pattern })),
  );
  const candidateStops = useQueries({
    queries: candidatePatterns.map(p => ({ ...stopsQuery(p, ttcLocale), enabled: step === 'trip' })),
  });
  const suggestions = candidatePatterns.filter((p, i) => {
    const stops = candidateStops[i]?.data;
    if (!stops) return false;
    const at = stops.findIndex(s => s.id === lookupId || s.id === activeStopId);
    if (at < 0 || at === stops.length - 1) return false;
    return (
      headsigns.has(p.pattern.headsign.trim().toLowerCase()) ||
      stops.slice(at + 1).some(s => destinationStops.has(s.id))
    );
  });

  // ── Navigation ────────────────────────────────────────────────────────────
  function goBack() {
    setSearch('');
    setConfirmDelete(false);
    if (step === 'done') return onClose(true);
    if (step === 'trip' || (step === 'stop' && reverseSource && !draft.boardings.length)) return onClose(false);
    if (step === 'stop') return setStep(route ? 'direction' : 'trip');
    if (step === 'direction') return setStep('route');
    if (draft.boardings.length) return setStep('trip');
    onClose(false);
  }
  useImperativeHandle(ref, () => ({ goBack }));
  const handleBack = useEffectEvent(() => {
    goBack();
    return true;
  });
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => handleBack());
    return () => sub.remove();
  }, []);

  function pickRoute(next: TransitRoute) {
    setRoute(next);
    setSearch('');
    setStep('direction');
  }

  async function pickPattern(pattern: TransitPattern) {
    if (!route) return;
    const picked = { route, pattern };
    setPending([picked]);
    if (!draft.boardings.length) return setStep('stop');
    // A further route joins the trip at every saved stop it calls at.
    const stops = await client.fetchQuery(stopsQuery(picked, ttcLocale)).catch(() => []);
    const next = tripStops(draft).reduce(
      (acc, stop) => withStop(acc, [picked], () => stops, stop),
      draft.boardings,
    );
    if (next.length === draft.boardings.length) return setStep('stop');
    setDraft({ ...draft, boardings: next });
    setPending([]);
    setRoute(null);
    setStep('trip');
  }

  function pickStop(stop: StopInfo) {
    const patterns = choosing.length ? choosing : draftPatterns;
    const boardings = withStop(draft.boardings, patterns, stopsOf, stop);
    setDraft({ ...draft, boardings, stopId: draft.boardings.length ? draft.stopId : stop.id });
    setPending([]);
    setRoute(null);
    setSearch('');
    setStep('trip');
  }

  function addSuggestion(p: RoutePattern) {
    const stops = candidateStops[candidatePatterns.indexOf(p)]?.data;
    setDraft({
      ...draft,
      boardings: tripStops(draft).reduce(
        (acc, stop) => withStop(acc, [p], () => stops, stop),
        draft.boardings,
      ),
    });
  }

  function removeRoute(routeId: string) {
    setDraft({ ...draft, boardings: draft.boardings.filter(b => b.route.id !== routeId) });
  }

  function removeStop(stopId: string) {
    setDraft({ ...draft, boardings: draft.boardings.filter(b => b.stop.id !== stopId) });
  }

  function commit() {
    const title = draft.title.trim();
    // The same trip twice in the list would be a puzzle: the one that is there comes up, boarded and called as asked here.
    const twin = existing ? undefined : twinTrip(draft, state.favorites);
    const trip = twin ? { ...twin, title: title || twin.title, stopId: tripStopId(draft) } : { ...draft, title };
    save(trip);
    select(trip.id);
    for (const boarding of tripPatterns(trip)) {
      void client.prefetchQuery(scheduleQuery(boarding));
      void client.prefetchQuery(geometryQuery(boarding));
    }
    const hasReverse = Boolean(reverseTrip(trip, state.favorites));
    if (existing || twin || options.reverseOf || hasReverse) onClose(true);
    else setStep('done');
  }

  function deleteTrip() {
    if (!existing) return onClose(false);
    if (!confirmDelete) return setConfirmDelete(true);
    remove(existing.id);
    onClose(false);
  }

  /** The way to trips that have these buses already: a second stop fits in there. */
  function alreadyIn(these: (boarding: Boarding) => boolean) {
    if (draft.boardings.length) return null;
    return state.favorites.filter(trip => trip.boardings.some(these)).map(trip => (
      <Pressable
        key={trip.id}
        accessibilityRole="button"
        onPress={() => onRestart({ id: trip.id })}
        testID={`open-trip-${trip.id}`}
        style={({ pressed }) => [styles.existing, pressed && styles.pressed]}>
        <Text style={styles.existingText}>{copy('tripExisting', { trip: tripTitle(trip) })}</Text>
        <MaterialCommunityIcons name="chevron-right" size={20} color={colors.textDim} />
      </Pressable>
    ));
  }

  // ── Rendering ─────────────────────────────────────────────────────────────
  const accent = tripAccent(draft.boardings.length ? draft : undefined, colors);
  const title =
    step === 'route'
      ? copy('tripWhichRoute')
      : step === 'direction'
        ? copy('tripWhichWay')
        : step === 'stop'
          ? copy('tripWhereBoard')
          : step === 'done'
            ? copy('tripSaved')
            : existing
              ? copy('tripEdit')
              : copy('tripNew');

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.root, { paddingTop: insets.top + 6 }]}>
      <View style={styles.frame}>
        <View style={styles.topBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={copy('back')}
            onPress={goBack}
            hitSlop={8}
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}>
            <MaterialCommunityIcons
              name={step === 'trip' || step === 'done' ? 'close' : 'arrow-left'}
              size={22}
              color={colors.text}
            />
          </Pressable>
          {step !== 'trip' && step !== 'done' ? (
            <StepDots step={step} accent={accent} />
          ) : null}
        </View>
        <Heading style={styles.title}>{title}</Heading>
        {saveError ? (
          <View accessibilityRole="alert" style={styles.saveError}>
            <MaterialCommunityIcons name="alert-circle-outline" size={16} color={colors.error} />
            <Text style={styles.saveErrorText}>{copy('saveError')}</Text>
          </View>
        ) : null}
      </View>

      {step === 'route' ? (
        <RouteStep
          routes={catalog.data ?? INITIAL_ROUTES}
          taken={new Set(draft.boardings.map(b => b.route.id))}
          search={search}
          onSearch={setSearch}
          mode={mode}
          onMode={setMode}
          onPick={pickRoute}
          bottomInset={insets.bottom}
        />
      ) : null}

      {step === 'direction' && route ? (
        <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 24 }]}>
          <RouteLine
            route={route}
            trip={withPreview(draft, [{ route, pattern: { patternSuffix: '', headsign: '' } }])}
          />
          {details.isLoading ? (
            <ActivityIndicator style={styles.loader} color={accent} />
          ) : details.isError || !details.data?.patterns.length ? (
            <ErrorRow message={copy('unavailable')} onRetry={() => details.refetch()} />
          ) : (
            details.data.patterns.map(pattern => (
              <View key={pattern.patternSuffix} style={styles.direction}>
                <DirectionCard
                  trip={withPreview(draft, [{ route, pattern }])}
                  route={route}
                  pattern={pattern}
                  taken={draft.boardings.some(
                    b => patternKey(b) === patternKey({ route, pattern }),
                  )}
                  onPress={() => void pickPattern(pattern)}
                />
                {alreadyIn(b => patternKey(b) === patternKey({ route, pattern }))}
              </View>
            ))
          )}
          {alreadyIn(b => b.route.id === route.id
            && !details.data?.patterns.some(pattern => patternKey({ route, pattern }) === patternKey(b)))}
        </ScrollView>
      ) : null}

      {step === 'stop' ? (
        <StopStep
          patterns={choosing.length ? choosing : draftPatterns}
          stopsOf={stopsOf}
          loading={reverseLoading || patternStops.some(q => q.isLoading)}
          failed={
            reverseFailed ||
            (patternStops.length > 0 && patternStops.every(q => q.isError))
          }
          onRetry={() => {
            reverseDetails.forEach(q => void q.refetch());
            patternStops.forEach(q => void q.refetch());
          }}
          saved={new Set(tripStops(draft).map(s => s.id))}
          search={search}
          onSearch={setSearch}
          onPick={pickStop}
          trip={draft}
          bottomInset={insets.bottom}
          note={
            pending.length && draft.boardings.length
              ? copy('tripNotServed', { route: pending[0].route.shortName })
              : undefined
          }
        />
      ) : null}

      {step === 'trip' ? (
        <>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[styles.scroll, { paddingBottom: 24 }]}>
            <View style={styles.hero}>
              <View style={styles.heroContent}>
                <Text style={[styles.heroTo, { color: accent }]}>
                  {capitalize(t('directionTo'))}
                </Text>
                <TextInput
                  value={draft.title}
                  onChangeText={value => setDraft({ ...draft, title: value })}
                  placeholder={tripTitle({ ...draft, title: '' })}
                  placeholderTextColor={colors.text}
                  accessibilityLabel={copy('tripName')}
                  style={[styles.heroName, headingFace]}
                  maxLength={40}
                />
                <View style={styles.heroBadges}>
                  {tripRoutes(draft).map(r => (
                    <RouteTag key={r.id} route={r} trip={draft} />
                  ))}
                  <MaterialCommunityIcons name="pencil-outline" size={15} color={colors.textFaint} style={styles.heroPencil} />
                </View>
              </View>
            </View>

            <SectionLabel label={copy('tripRoutes')} />
            <View style={styles.group}>
              {draftPatterns.map(p => (
                <View key={patternKey(p)} style={styles.groupRow}>
                  <RouteTag route={p.route} trip={draft} />
                  <View style={styles.rowCopy}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      → {patternLabel(p, t, resolvedLanguage)}
                    </Text>
                    <Text style={styles.rowSub} numberOfLines={1}>
                      {routeName(p.route, resolvedLanguage)}
                    </Text>
                  </View>
                  {tripRoutes(draft).length > 1 ? (
                    <RemoveButton
                      label={copy('tripRemoveRoute', { route: p.route.shortName })}
                      onPress={() => removeRoute(p.route.id)}
                    />
                  ) : null}
                </View>
              ))}
              <AddRow
                label={copy('tripAddRoute')}
                accent={accent}
                onPress={() => {
                  setRoute(null);
                  setStep('route');
                }}
              />
            </View>

            {suggestions.length ? (
              <>
                <SectionLabel label={copy('tripAlsoHere')} />
                <View style={styles.suggestions}>
                  {suggestions.map(p => (
                    <Pressable
                      key={patternKey(p)}
                      accessibilityRole="button"
                      onPress={() => addSuggestion(p)}
                      style={({ pressed }) => [styles.suggestion, pressed && styles.pressed]}>
                      <MaterialCommunityIcons name="plus" size={16} color={colors.textDim} />
                      <Text style={styles.suggestionNumber}>
                        {p.route.shortName}
                      </Text>
                      <Text style={styles.suggestionText} numberOfLines={1}>
                        → {patternLabel(p, t, resolvedLanguage)}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </>
            ) : null}

            <SectionLabel label={copy('tripStops')} />
            <View style={styles.group}>
              {tripStops(draft).map(stop => {
                const active = stop.id === activeStopId;
                const served = draft.boardings.filter(b => b.stop.id === stop.id);
                return (
                  <Pressable
                    key={stop.id}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: active }}
                    onPress={() => setDraft({ ...draft, stopId: stop.id })}
                    style={({ pressed }) => [styles.groupRow, pressed && styles.pressed]}>
                    <View style={[styles.radio, { borderColor: active ? accent : colors.borderStrong }]}>
                      {active ? <View style={[styles.radioDot, { backgroundColor: accent }]} /> : null}
                    </View>
                    <View style={styles.rowCopy}>
                      <Text style={styles.rowTitle} numberOfLines={1}>
                        {localizedStopName(stop)}
                      </Text>
                      <Text style={[styles.rowSub, styles.nums]} numberOfLines={1}>
                        {served.map(b => b.route.shortName).join(' · ')}
                      </Text>
                    </View>
                    {tripStops(draft).length > 1 ? (
                      <RemoveButton
                        label={copy('tripRemoveStop', { stop: localizedStopName(stop) })}
                        onPress={() => removeStop(stop.id)}
                      />
                    ) : null}
                  </Pressable>
                );
              })}
              <AddRow
                label={copy('tripAddStop')}
                accent={accent}
                onPress={() => {
                  setPending([]);
                  setRoute(null);
                  setStep('stop');
                }}
              />
            </View>

            {existing ? (
              <Pressable
                accessibilityRole="button"
                onPress={deleteTrip}
                style={({ pressed }) => [styles.deleteButton, pressed && styles.pressed]}>
                <MaterialCommunityIcons name="trash-can-outline" size={18} color={colors.error} />
                <Text style={[styles.deleteText, { color: colors.error }]}>
                  {confirmDelete ? copy('tripDeleteConfirm') : copy('tripDelete')}
                </Text>
              </Pressable>
            ) : null}
          </ScrollView>
          <View style={[styles.footer, { paddingBottom: insets.bottom + 14 }]}>
            <PrimaryButton
              label={copy('tripSave')}
              accent={accent}
              disabled={!draft.boardings.length}
              onPress={commit}
            />
          </View>
        </>
      ) : null}

      {step === 'done' ? (
        <View style={[styles.done, { paddingBottom: insets.bottom + 24 }]}>
          <View style={[styles.doneIcon, { backgroundColor: alpha(accent, '22') }]}>
            <MaterialCommunityIcons name="check" size={36} color={accent} />
          </View>
          <Heading style={styles.doneTitle}>{copy('tripReturnPrompt')}</Heading>
          <Text style={styles.doneNote}>{copy('tripReturnNote')}</Text>
          <View style={styles.doneActions}>
            <PrimaryButton
              label={copy('tripReturnAdd')}
              icon="swap-horizontal"
              accent={accent}
              onPress={() => onRestart({ reverseOf: draft.id })}
            />
            <Pressable
              accessibilityRole="button"
              onPress={() => onClose(true)}
              style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}>
              <Text style={styles.secondaryText}>{copy('tripNotNow')}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

// ── Steps ───────────────────────────────────────────────────────────────────
function StepDots({ step, accent }: { step: Step; accent: string }) {
  const styles = useStyles();
  const colors = useAppColors();
  const index = step === 'route' ? 0 : step === 'direction' ? 1 : 2;
  return (
    <View style={styles.dots} accessibilityLabel={`${index + 1} / 3`}>
      {[0, 1, 2].map(i => (
        <View
          key={i}
          style={[
            styles.dot,
            i === index && styles.dotActive,
            { backgroundColor: i <= index ? accent : colors.borderStrong },
          ]}
        />
      ))}
    </View>
  );
}

function RouteStep({
  routes,
  taken,
  search,
  onSearch,
  mode,
  onMode,
  onPick,
  bottomInset,
}: {
  routes: TransitRoute[];
  taken: Set<string>;
  search: string;
  onSearch: (value: string) => void;
  mode: string;
  onMode: (value: string) => void;
  onPick: (route: TransitRoute) => void;
  bottomInset: number;
}) {
  const styles = useStyles();
  const copy = useTransitCopy();
  const { resolvedLanguage } = useI18n();
  const query = search.trim().toLocaleLowerCase();
  const kindOf = (route: TransitRoute) => (isMinibus(route) ? 'MINIBUS' : route.mode);
  const modes = [
    ['all', copy('allModes')],
    ['BUS', copy('bus')],
    ['MINIBUS', copy('minibus')],
    ['SUBWAY', copy('subway')],
    ['GONDOLA', copy('gondola')],
  ].filter(([value]) => value === 'all' || routes.some(r => kindOf(r) === value));
  const visible = routes
    .filter(
      r =>
        (mode === 'all' || kindOf(r) === mode) &&
        `${r.shortName} ${r.longName} ${routeName(r, resolvedLanguage)}`.toLocaleLowerCase().includes(query),
    )
    .sort(
      (a, b) =>
        Number(b.shortName.toLocaleLowerCase() === query) -
          Number(a.shortName.toLocaleLowerCase() === query) ||
        Number(b.shortName.toLocaleLowerCase().startsWith(query)) -
          Number(a.shortName.toLocaleLowerCase().startsWith(query)) ||
        a.shortName.localeCompare(b.shortName, undefined, { numeric: true }),
    );
  return (
    <FlatList
      data={visible}
      keyExtractor={r => r.id}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[styles.scroll, styles.listScroll, { paddingBottom: bottomInset + 24 }]}
      ListHeaderComponent={
        <View style={styles.listHeader}>
          <SearchField
            value={search}
            onChange={onSearch}
            placeholder={copy('searchRoute')}
            autoFocus
          />
          {modes.length > 2 ? (
            <View style={styles.modes}>
              {modes.map(([value, label]) => (
                <Chip key={value} label={label} selected={mode === value} onPress={() => onMode(value)} />
              ))}
            </View>
          ) : null}
        </View>
      }
      ListEmptyComponent={<Text style={styles.empty}>{copy('noMatches')}</Text>}
      renderItem={({ item, index }) => (
        <RouteRow
          route={item}
          taken={taken.has(item.id)}
          first={index === 0}
          last={index === visible.length - 1}
          onPress={() => onPick(item)}
        />
      )}
    />
  );
}

function StopStep({
  patterns,
  stopsOf,
  loading,
  failed,
  onRetry,
  saved,
  search,
  onSearch,
  onPick,
  trip,
  note,
  bottomInset,
}: {
  patterns: RoutePattern[];
  stopsOf: (p: RoutePattern) => StopInfo[] | undefined;
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
  saved: Set<string>;
  search: string;
  onSearch: (value: string) => void;
  onPick: (stop: StopInfo) => void;
  trip: Favorite;
  note?: string;
  bottomInset: number;
}) {
  const styles = useStyles();
  const colors = useAppColors();
  const copy = useTransitCopy();
  const { t, resolvedLanguage, localizedStopName } = useI18n();
  const { notServed } = useNotServed();
  const { resolvedLocation, permission, isLocating, requestLocationAccess } = useLocation(true);
  // The first pattern sets the order; stops only other routes call at follow.
  const all = patterns
    .flatMap(p => stopsOf(p) ?? [])
    .filter((stop, i, list) => list.findIndex(s => s.id === stop.id) === i);
  const query = search.trim().toLocaleLowerCase();
  const visible = all.filter(stop =>
    `${localizedStopName(stop)} ${stop.label} ${stop.id}`.toLocaleLowerCase().includes(query),
  );
  // Stops that every chosen route calling there leaves out at present.
  const leftOut = (stop: StopInfo) => {
    const calling = patterns.filter(p => stopsOf(p)?.some(({ id }) => id === stop.id));
    return calling.length && calling.every(p => servedInstead(patternKey(p), stop.id, Date.now())) ? calling[0] : undefined;
  };
  const nearby = resolvedLocation && !query
    ? all
        .filter(stop => !leftOut(stop))
        .map(stop => ({ stop, meters: distanceMeters(resolvedLocation, stop) }))
        .filter(n => n.meters < 2_500)
        .sort((a, b) => a.meters - b.meters)
        .slice(0, 3)
    : [];
  const preview = withPreview(trip, patterns);
  const accent = patterns[0] ? routeColor(patterns[0].route, colors, preview) : colors.route380;
  const formatDistance = (m: number) =>
    m < 1000
      ? copy('tripMeters', { meters: Math.max(10, Math.round(m / 10) * 10) })
      : copy('tripKm', { km: (m / 1000).toFixed(1) });

  return (
    <FlatList
      data={loading || failed ? [] : visible}
      keyExtractor={stop => stop.id}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[styles.scroll, styles.listScroll, { paddingBottom: bottomInset + 24 }]}
      ListHeaderComponent={
        <View style={styles.listHeader}>
          {patterns.length ? (
            <View style={styles.heroBadges}>
              {patterns.map(p => (
                <RouteTag key={patternKey(p)} route={p.route} trip={preview} />
              ))}
              <Text style={styles.rowSub} numberOfLines={1}>
                → {patternLabel(patterns[0], t, resolvedLanguage)}
              </Text>
            </View>
          ) : null}
          {note ? <Text style={styles.note}>{note}</Text> : null}
          <SearchField value={search} onChange={onSearch} placeholder={copy('searchStop')} />
          {loading ? <ActivityIndicator style={styles.loader} color={accent} /> : null}
          {failed ? <ErrorRow message={copy('unavailable')} onRetry={onRetry} /> : null}
          {!loading && !failed && nearby.length ? (
            <>
              <SectionLabel label={copy('tripNearby')} />
              <View style={styles.group}>
                {nearby.map(({ stop, meters }, i) => (
                  <Pressable
                    key={stop.id}
                    accessibilityRole="button"
                    onPress={() => onPick(stop)}
                    style={({ pressed }) => [
                      styles.groupRow,
                      i === nearby.length - 1 && styles.groupRowLast,
                      pressed && styles.pressed,
                    ]}>
                    <MaterialCommunityIcons name="crosshairs-gps" size={18} color={accent} />
                    <Text style={[styles.rowTitle, styles.rowCopy]} numberOfLines={1}>
                      {localizedStopName(stop)}
                    </Text>
                    <Text style={[styles.rowSub, styles.nums]}>{formatDistance(meters)}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}
          {!loading && !failed && !resolvedLocation && permission !== 'denied' ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => void requestLocationAccess()}
              style={({ pressed }) => [styles.locate, pressed && styles.pressed]}>
              {isLocating ? (
                <ActivityIndicator size="small" color={accent} />
              ) : (
                <MaterialCommunityIcons name="crosshairs-gps" size={18} color={accent} />
              )}
              <Text style={styles.locateText}>{copy('location')}</Text>
            </Pressable>
          ) : null}
          {!loading && !failed ? <SectionLabel label={copy('tripAllStops')} /> : null}
        </View>
      }
      renderItem={({ item, index }) => {
        const isSaved = saved.has(item.id);
        const without = leftOut(item);
        const isEdge = !query && (index === 0 || index === visible.length - 1);
        return (
          <Pressable
            accessibilityRole="button"
            disabled={isSaved}
            onPress={() => onPick(item)}
            style={({ pressed }) => [
              styles.listCard,
              styles.timelineRow,
              index === 0 && styles.listCardFirst,
              index === visible.length - 1 && styles.listCardLast,
              pressed && styles.pressed,
            ]}>
            <View style={styles.timelineRail}>
              <View
                style={[
                  styles.timelineLine,
                  { backgroundColor: alpha(accent, '55') },
                  index === 0 && styles.timelineLineFirst,
                  index === visible.length - 1 && styles.timelineLineLast,
                ]}
              />
              <View
                style={[
                  styles.timelineDot,
                  isEdge && styles.timelineDotEdge,
                  {
                    borderColor: accent,
                    backgroundColor: isSaved || isEdge ? accent : colors.bg,
                  },
                ]}
              />
            </View>
            <View style={styles.timelineCopy}>
              <Text
                style={[styles.timelineName, isSaved && styles.timelineSaved]}
                numberOfLines={2}>
                {localizedStopName(item)}
              </Text>
              {without ? <Text style={styles.timelineNote}>{notServed(without)}</Text> : null}
            </View>
            {isSaved ? (
              <MaterialCommunityIcons name="check" size={18} color={accent} />
            ) : (
              <Text style={styles.timelineCode}>
                #{item.id.split(':')[1] ?? item.id}
              </Text>
            )}
          </Pressable>
        );
      }}
    />
  );
}

// ── Pieces ──────────────────────────────────────────────────────────────────
function RouteLine({ route, trip }: { route: TransitRoute; trip: Favorite }) {
  const styles = useStyles();
  const { resolvedLanguage } = useI18n();
  return (
    <View style={styles.routeLine}>
      <RouteTag route={route} trip={trip} />
      <Text style={styles.rowSub} numberOfLines={2}>
        {routeName(route, resolvedLanguage)}
      </Text>
    </View>
  );
}

function RouteRow({
  route,
  taken,
  first,
  last,
  onPress,
}: {
  route: TransitRoute;
  taken: boolean;
  first: boolean;
  last: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  const colors = useAppColors();
  const { resolvedLanguage } = useI18n();
  const name = routeName(route, resolvedLanguage);
  const [from, to] = name.split(/\s+[-–—]\s+/);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${route.shortName} ${name}`}
      disabled={taken}
      onPress={onPress}
      style={({ pressed }) => [
        styles.listCard,
        styles.routeRow,
        first ? styles.listCardFirst : styles.listCardDivider,
        last && styles.listCardLast,
        pressed && styles.pressed,
        taken && styles.taken,
      ]}>
      <View style={styles.routeNumberBox}>
        {!isPlainBus(route) ? (
          <MaterialCommunityIcons name={transitModeIcon(route)} size={16} color={colors.textDim} />
        ) : null}
        <Text style={styles.routeNumber} numberOfLines={1} adjustsFontSizeToFit>
          {route.shortName}
        </Text>
      </View>
      <View style={styles.rowCopy}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {from ?? name}
        </Text>
        {to ? (
          <Text style={styles.rowSub} numberOfLines={1}>
            ↔ {to}
          </Text>
        ) : null}
      </View>
      <MaterialCommunityIcons
        name={taken ? 'check' : 'chevron-right'}
        size={20}
        color={colors.textFaint}
      />
    </Pressable>
  );
}

function DirectionCard({
  trip,
  route,
  pattern,
  taken,
  onPress,
}: {
  trip: Favorite;
  route: TransitRoute;
  pattern: TransitPattern;
  taken: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  const colors = useAppColors();
  const { t, resolvedLanguage, localizedStopName } = useI18n();
  const accent = routeColor(route, colors, trip);
  const from = pattern.firstStop ? localizedStopName({ id: pattern.firstStop.id, label: pattern.firstStop.name }) : null;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={taken}
      onPress={onPress}
      style={({ pressed }) => [
        styles.directionCard,
        { transform: [{ scale: pressed ? 0.985 : 1 }] },
        taken && styles.taken,
      ]}>
      <View style={styles.directionCopy}>
        <Text style={[styles.heroTo, { color: accent }]}>
          {capitalize(t('directionTo'))}
        </Text>
        <Heading
          style={styles.directionName}
          numberOfLines={2}
          adjustsFontSizeToFit
          minimumFontScale={0.7}>
          {patternLabel({ route, pattern }, t, resolvedLanguage)}
        </Heading>
        {from ? (
          <Text style={styles.rowSub} numberOfLines={1}>
            {t('directionFrom', { origin: from })}
          </Text>
        ) : null}
      </View>
      <View style={[styles.arrow, { backgroundColor: alpha(accent, '24') }]}>
        <MaterialCommunityIcons name={taken ? 'check' : 'arrow-right'} size={22} color={accent} />
      </View>
    </Pressable>
  );
}

function SearchField({
  value,
  onChange,
  placeholder,
  autoFocus,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  autoFocus?: boolean;
}) {
  const styles = useStyles();
  const colors = useAppColors();
  return (
    <View style={styles.search}>
      <MaterialCommunityIcons name="magnify" size={20} color={colors.textFaint} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.textFaint}
        accessibilityLabel={placeholder}
        autoFocus={autoFocus}
        autoCorrect={false}
        style={styles.searchInput}
      />
      {value ? (
        <Pressable accessibilityRole="button" onPress={() => onChange('')} hitSlop={8}>
          <MaterialCommunityIcons name="close-circle" size={18} color={colors.textFaint} />
        </Pressable>
      ) : null}
    </View>
  );
}

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, selected && styles.chipSelected, pressed && styles.pressed]}>
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

function SectionLabel({ label }: { label: string }) {
  const styles = useStyles();
  return <Heading style={styles.sectionLabel}>{label}</Heading>;
}

function AddRow({ label, accent, onPress }: { label: string; accent: string; onPress: () => void }) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.groupRow, styles.groupRowLast, pressed && styles.pressed]}>
      <View style={[styles.addIcon, { backgroundColor: alpha(accent, '22') }]}>
        <MaterialCommunityIcons name="plus" size={16} color={accent} />
      </View>
      <Text style={[styles.rowTitle, { color: accent }]}>{label}</Text>
    </Pressable>
  );
}

function RemoveButton({ label, onPress }: { label: string; onPress: () => void }) {
  const colors = useAppColors();
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={10}
      style={({ pressed }) => [styles.remove, pressed && styles.pressed]}>
      <MaterialCommunityIcons name="close" size={16} color={colors.textFaint} />
    </Pressable>
  );
}

function PrimaryButton({
  label,
  accent,
  onPress,
  disabled,
  icon,
}: {
  label: string;
  accent: string;
  onPress: () => void;
  disabled?: boolean;
  icon?: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
}) {
  const styles = useStyles();
  const colors = useAppColors();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.primary,
        { backgroundColor: accent, opacity: disabled ? 0.4 : pressed ? 0.86 : 1 },
      ]}>
      {icon ? <MaterialCommunityIcons name={icon} size={20} color={colors.bg} /> : null}
      <Text style={[styles.primaryText, { color: colors.bg }]}>{label}</Text>
    </Pressable>
  );
}

function ErrorRow({ message, onRetry }: { message: string; onRetry: () => void }) {
  const styles = useStyles();
  const copy = useTransitCopy();
  return (
    <View style={styles.errorRow}>
      <Text style={styles.errorText}>{message}</Text>
      <Pressable accessibilityRole="button" onPress={onRetry} style={styles.secondaryButton}>
        <Text style={styles.secondaryText}>{copy('retry')}</Text>
      </Pressable>
    </View>
  );
}

// ── Styles ──────────────────────────────────────────────────────────────────
function createStyles(C: AppColors) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: C.bg },
    frame: {
      width: '100%',
      maxWidth: MaxContentWidth,
      alignSelf: 'center',
      paddingHorizontal: 20,
      gap: 6,
      paddingBottom: 10,
    },
    topBar: {
      height: 48,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    iconButton: {
      width: 42,
      height: 42,
      marginLeft: -8,
      borderRadius: 21,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pressed: { opacity: 0.6 },
    title: {
      color: C.text,
      fontSize: 32,
      lineHeight: 42,
      fontWeight: '800',
      letterSpacing: -0.6,
    },
    dots: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    dot: { width: 7, height: 7, borderRadius: 4 },
    dotActive: { width: 22 },
    scroll: {
      width: '100%',
      maxWidth: MaxContentWidth,
      alignSelf: 'center',
      paddingHorizontal: 20,
      gap: 12,
    },
    // The rows below the header join into one card, so no gap between them.
    listScroll: { gap: 0 },
    listHeader: { gap: 12, marginBottom: 16 },
    loader: { marginVertical: 32 },
    empty: { color: C.textDim, fontSize: 14, textAlign: 'center', paddingVertical: 32 },
    note: { color: C.textDim, fontSize: 14, lineHeight: 20 },
    saveError: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 8,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: 16,
      backgroundColor: alpha(C.error, '14'),
    },
    saveErrorText: { flex: 1, color: C.error, fontSize: 13, lineHeight: 18 },
    search: {
      height: 50,
      borderRadius: 25,
      backgroundColor: C.surfaceHigh,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 16,
    },
    searchInput: {
      flex: 1,
      color: C.text,
      fontSize: 16,
      height: '100%',
      ...(Platform.OS === 'web' ? { outlineStyle: 'none' as never } : null),
    },
    modes: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
    chip: {
      height: 36,
      borderRadius: 18,
      backgroundColor: C.surfaceHigh,
      paddingHorizontal: 14,
      justifyContent: 'center',
    },
    chipSelected: { backgroundColor: C.text },
    chipText: { color: C.textDim, fontSize: 14, fontWeight: '700' },
    chipTextSelected: { color: C.bg },
    // Rows of a FlatList drawn as one rounded card.
    listCard: {
      backgroundColor: C.surface,
      borderColor: C.border,
      borderLeftWidth: 1,
      borderRightWidth: 1,
      paddingHorizontal: 14,
    },
    listCardFirst: {
      borderTopWidth: 1,
      borderTopLeftRadius: 22,
      borderTopRightRadius: 22,
      paddingTop: 6,
    },
    listCardLast: {
      borderBottomWidth: 1,
      borderBottomLeftRadius: 22,
      borderBottomRightRadius: 22,
      paddingBottom: 6,
    },
    listCardDivider: { borderTopWidth: 1 },
    routeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      minHeight: 64,
      paddingVertical: 10,
    },
    routeNumberBox: {
      width: 64,
      height: 40,
      borderRadius: 12,
      backgroundColor: C.surfaceHigh,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 3,
      paddingHorizontal: 6,
    },
    routeNumber: {
      color: C.text,
      fontSize: 18,
      lineHeight: 23,
      fontWeight: '800',
      letterSpacing: -0.3,
      fontVariant: ['tabular-nums'],
    },
    taken: { opacity: 0.45 },
    rowCopy: { flex: 1, minWidth: 0, gap: 2 },
    rowTitle: { color: C.text, fontSize: 16, lineHeight: 21, fontWeight: '700' },
    rowSub: { color: C.textDim, fontSize: 13, lineHeight: 18, flexShrink: 1 },
    nums: { fontVariant: ['tabular-nums'] },
    routeLine: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 4 },
    direction: { gap: 8 },
    directionCard: {
      minHeight: 116,
      borderRadius: 24,
      borderWidth: 1,
      borderColor: C.border,
      backgroundColor: C.surface,
      flexDirection: 'row',
      alignItems: 'center',
      overflow: 'hidden',
      paddingRight: 16,
    },
    directionCopy: { flex: 1, minWidth: 0, paddingVertical: 16, paddingLeft: 18, gap: 2 },
    directionName: {
      color: C.text,
      fontSize: 30,
      lineHeight: 39,
      fontWeight: '800',
      letterSpacing: -0.6,
    },
    arrow: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
    },
    hero: {
      borderRadius: 24,
      borderWidth: 1,
      borderColor: C.border,
      backgroundColor: C.surface,
      flexDirection: 'row',
      overflow: 'hidden',
    },
    heroContent: { flex: 1, paddingHorizontal: 18, paddingVertical: 16, gap: 2 },
    heroTo: { fontSize: 15, lineHeight: 20, fontWeight: '700' },
    heroName: {
      color: C.text,
      fontSize: 32,
      lineHeight: 42,
      fontWeight: '800',
      letterSpacing: -0.6,
      padding: 0,
      margin: 0,
      ...(Platform.OS === 'web' ? { outlineStyle: 'none' as never } : null),
    },
    heroBadges: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 6 },
    heroPencil: { marginLeft: 'auto' },
    sectionLabel: {
      color: C.text,
      fontSize: 17,
      lineHeight: 22,
      fontWeight: '800',
      letterSpacing: -0.2,
      marginTop: 10,
      marginLeft: 4,
    },
    group: {
      borderRadius: 22,
      borderWidth: 1,
      borderColor: C.border,
      backgroundColor: C.surface,
      overflow: 'hidden',
    },
    groupRow: {
      minHeight: 58,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: C.border,
    },
    groupRowLast: { borderBottomWidth: 0 },
    addIcon: {
      width: 26,
      height: 26,
      borderRadius: 13,
      alignItems: 'center',
      justifyContent: 'center',
    },
    remove: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: C.surfaceHigh,
    },
    radio: {
      width: 22,
      height: 22,
      borderRadius: 11,
      borderWidth: 2,
      alignItems: 'center',
      justifyContent: 'center',
    },
    radioDot: { width: 10, height: 10, borderRadius: 5 },
    existing: {
      minHeight: 48, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 12,
      flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.surfaceHigh,
    },
    existingText: { flex: 1, color: C.textDim, fontSize: 14, lineHeight: 20, fontWeight: '600' },
    suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    suggestion: {
      height: 38,
      borderRadius: 19,
      backgroundColor: C.surfaceHigh,
      paddingHorizontal: 12,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      maxWidth: '100%',
    },
    suggestionNumber: {
      color: C.text,
      fontSize: 15,
      fontWeight: '800',
      fontVariant: ['tabular-nums'],
    },
    suggestionText: { color: C.textDim, fontSize: 13, flexShrink: 1 },
    locate: {
      height: 44,
      borderRadius: 22,
      backgroundColor: C.surfaceHigh,
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 8,
      paddingHorizontal: 14,
    },
    locateText: { color: C.text, fontSize: 14, fontWeight: '700' },
    timelineRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50 },
    timelineRail: { width: 18, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
    timelineLine: { position: 'absolute', top: 0, bottom: 0, width: 2 },
    timelineLineFirst: { top: '50%' },
    timelineLineLast: { bottom: '50%' },
    timelineDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2 },
    timelineDotEdge: { width: 16, height: 16, borderRadius: 8 },
    timelineCopy: { flex: 1, gap: 2 },
    timelineNote: { color: C.warning, fontSize: 13, lineHeight: 18, fontWeight: '600' },
    timelineName: { color: C.text, fontSize: 15, lineHeight: 20, fontWeight: '600' },
    timelineSaved: { color: C.textDim },
    timelineCode: { color: C.textFaint, fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] },
    footer: {
      width: '100%',
      maxWidth: MaxContentWidth,
      alignSelf: 'center',
      paddingHorizontal: 20,
      paddingTop: 12,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: C.border,
      backgroundColor: C.bg,
    },
    primary: {
      height: 54,
      borderRadius: 27,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      alignSelf: 'stretch',
    },
    primaryText: { fontSize: 16, fontWeight: '800' },
    secondaryButton: {
      height: 46,
      borderRadius: 23,
      paddingHorizontal: 18,
      alignItems: 'center',
      justifyContent: 'center',
      alignSelf: 'center',
    },
    secondaryText: { color: C.textDim, fontSize: 15, fontWeight: '700' },
    deleteButton: {
      marginTop: 18,
      height: 46,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    deleteText: { fontSize: 15, fontWeight: '700' },
    errorRow: { alignItems: 'center', gap: 8, paddingVertical: 24 },
    errorText: { color: C.textDim, fontSize: 14, textAlign: 'center' },
    done: {
      flex: 1,
      width: '100%',
      maxWidth: MaxContentWidth,
      alignSelf: 'center',
      paddingHorizontal: 28,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 12,
    },
    doneIcon: {
      width: 76,
      height: 76,
      borderRadius: 38,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 8,
    },
    doneTitle: {
      color: C.text,
      fontSize: 26,
      lineHeight: 34,
      fontWeight: '800',
      letterSpacing: -0.5,
      textAlign: 'center',
    },
    doneNote: { color: C.textDim, fontSize: 15, lineHeight: 21, textAlign: 'center' },
    doneActions: { alignSelf: 'stretch', gap: 6, marginTop: 18 },
  });
}

const getStyles = createThemedStyles(createStyles);

function useStyles() {
  return getStyles(useAppColors());
}
