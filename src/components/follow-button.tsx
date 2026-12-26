import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import type { AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useI18n } from '@/hooks/use-i18n';
import { useFollow } from '@/transit/follow-context';
import type { Favorite } from '@/transit/model';
import type { RiderDeparture } from '@/transit/rider-departure';
import { createThemedStyles } from '@/utils/themed-styles';

type Props = { dep: RiderDeparture; trip: Favorite };

/** Whether this bus is the followed one, and what a tap on its button does. Null where it cannot be followed. */
function useFollowing({ dep, trip }: Props) {
  const { supported, followed, follow, stop } = useFollow();
  const { toFollow } = dep;
  if (!supported) return null;
  if (followed?.key === dep.key) return { on: true, toggle: stop };
  return toFollow ? { on: false, toggle: () => follow(toFollow, trip) } : null;
}

/** Says in words what it does. Opens under a departure that was tapped. */
export function FollowButton(props: Props) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const { t } = useI18n();
  const following = useFollowing(props);
  if (!following) return null;
  const { on, toggle } = following;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={toggle}
      testID={on ? 'stop-following' : 'follow-bus'}
      style={({ pressed }) => [styles.button, !on && styles.call, pressed && styles.pressed]}>
      <MaterialCommunityIcons name={on ? 'bell-off-outline' : 'bell-outline'} size={19} color={on ? colors.text : colors.bg} />
      <Text style={[styles.text, !on && styles.callText]} maxFontSizeMultiplier={1.4}>{t(on ? 'followStop' : 'followBus')}</Text>
    </Pressable>
  );
}

/** The same as a bell in the corner of the next bus's card: the words of three languages find no room beside its title. */
export function FollowBell(props: Props) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const { t } = useI18n();
  const following = useFollowing(props);
  if (!following) return null;
  const { on, toggle } = following;
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={t('followBus')}
      accessibilityState={{ checked: on }}
      onPress={toggle}
      testID={on ? 'stop-following' : 'follow-bus'}
      style={({ pressed }) => [styles.bell, on && styles.bellOn, pressed && styles.pressed]}>
      <MaterialCommunityIcons name={on ? 'bell-ring' : 'bell-outline'} size={22} color={on ? colors.bg : colors.text} />
    </Pressable>
  );
}

/** Stands by the time of the followed bus wherever it is listed. */
export function FollowedMark({ small = false, color }: { small?: boolean; color?: string }) {
  const colors = useAppColors();
  return <MaterialCommunityIcons name="bell-ring" size={small ? 14 : 17} color={color ?? colors.primary} />;
}

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  button: {
    minHeight: 44, paddingHorizontal: 18, paddingVertical: 8, borderRadius: 22, alignSelf: 'flex-start',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: C.surfaceHigh,
  },
  call: { backgroundColor: C.primary },
  text: { flexShrink: 1, color: C.text, fontSize: 15, lineHeight: 21, fontWeight: '800' },
  callText: { color: C.bg },
  bell: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: C.surfaceHigh },
  bellOn: { backgroundColor: C.primary },
  pressed: { opacity: 0.6 },
}));
