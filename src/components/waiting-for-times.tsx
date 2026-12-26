import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Heading } from '@/components/heading';
import { RetryButton } from '@/components/retry-button';
import type { AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useConnection } from '@/hooks/use-connection';
import { useI18n } from '@/hooks/use-i18n';
import { useOnboardingText } from '@/hooks/use-onboarding-text';
import { activeBoardings, type Favorite } from '@/transit/model';
import { RouteTag, useFavoriteTitle } from '@/transit/ui';
import { createThemedStyles } from '@/utils/themed-styles';

/** The card of a trip nobody could tell the times of: what is done, what is missing and that it comes by itself. */
export function WaitingForTimes({ trip, saved, onRetry }: { trip: Favorite; saved: boolean; onRetry: () => Promise<unknown> }) {
  const styles = getStyles(useAppColors());
  const say = useOnboardingText();
  const { t } = useI18n();
  const title = useFavoriteTitle();
  const offline = useConnection() === 'offline';
  const [boarding] = activeBoardings(trip);
  return (
    <View style={styles.card} testID="waiting-for-times">
      <View style={styles.head}>
        {boarding ? <RouteTag route={boarding.route} trip={trip} large /> : null}
        <View style={styles.words}>
          <Heading style={styles.title} numberOfLines={2}>{t('homeNextDeparture')}</Heading>
          <Text style={styles.note} numberOfLines={2}>→ {title({ ...trip, title: '' })}</Text>
        </View>
      </View>
      <View accessible accessibilityLiveRegion="polite">
        {saved ? <Text style={styles.saved}>{say('tripSaved')}</Text> : null}
        <Text style={styles.text}>{say(offline ? 'timesOnline' : 'timesTtc')}</Text>
      </View>
      <View style={styles.retry}><RetryButton onRetry={onRetry} /></View>
    </View>
  );
}

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  card: { gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  words: { flex: 1, minWidth: 0 },
  title: { color: C.text, fontSize: 16, lineHeight: 21, fontWeight: '800' },
  note: { color: C.textDim, fontSize: 13.5, lineHeight: 18, fontWeight: '600' },
  saved: { color: C.text, fontSize: 17, lineHeight: 23, fontWeight: '800' },
  text: { color: C.textDim, fontSize: 15, lineHeight: 21, fontWeight: '600' },
  retry: { flexDirection: 'row' },
}));
