import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { NearList, useStopLabel } from '@/components/first-launch/lists';
import { MissingNote } from '@/components/first-launch/pieces';
import { useConnection } from '@/hooks/use-connection';
import { useI18n } from '@/hooks/use-i18n';
import { useNearTimes } from '@/hooks/use-near-times';
import { useOnScreen } from '@/hooks/use-on-screen';
import type { AllLines } from '@/hooks/use-stop-board';
import { rideAt } from '@/transit/nearby-ride';
import { boardingOf } from '@/transit/network';
import { useTripUi } from '@/transit/trip-ui';

/** TTC may take twenty seconds to say nothing at all; the reason for missing minutes should be there before that. */
const SLOW_MS = 7_000;

/** Every line that leaves from one stop, with where it goes: the list of "Buses nearby", without the walk and the search. */
export function AllAtStop({ all: { network, stop, rows, leftOut }, isActive, now }: { all: AllLines; isActive: boolean; now: number }) {
  const { ttcLocale } = useI18n();
  const { openRide } = useTripUi();
  const stopLabel = useStopLabel();
  const active = useOnScreen() && isActive;
  const times = useNearTimes(rows, now, { active, onFoot: false, browsing: true });
  const connection = useConnection();
  const [slow, setSlow] = useState(false);
  if (slow && active && !times.waiting) setSlow(false);
  useEffect(() => {
    if (!times.waiting) return;
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, [times.waiting]);
  return (
    <View style={styles.list} testID={`all-at-${stop.id}`}>
      <MissingNote connection={connection === 'ok' && slow ? 'silent' : connection} />
      <View>
        <NearList
          rows={rows}
          without={leftOut.map(way => boardingOf(way, stop, ttcLocale))}
          times={times}
          here={stopLabel(stop)}
          query=""
          onTake={row => openRide(rideAt(network, row.ways[0]!, row.stop, ttcLocale))}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({ list: { paddingHorizontal: 16, gap: 10 } });
