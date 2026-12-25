import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { RoundButton } from '@/components/round-button';
import type { AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useI18n } from '@/hooks/use-i18n';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { useTtcStatusCopy } from '@/hooks/use-ttc-status-copy';
import { useTtcStatusRefresh } from '@/hooks/use-ttc-status-refresh';
import { createThemedStyles } from '@/utils/themed-styles';

const DETAILS_WIDTH = 280;
/** The explanation stays this far from the sides of the window. */
const EDGE = 12;

/**
 * A round sign that something is wrong with TTC's data: red when there is none, amber when
 * it may be old, quiet when only the live buses are missing. A tap says what it is and offers to try again. Nothing while all is well.
 */
export function TtcStatusButton({ large = false }: { large?: boolean }) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const { t } = useI18n();
  const status = useTtcStatusCopy();
  const { isRefreshing, refreshTtcStatus } = useTtcStatusRefresh();
  const reduceMotion = useReducedMotion();
  const { width, height } = useWindowDimensions();
  const button = useRef<React.ComponentRef<typeof View>>(null);
  /** Where the explanation hangs while it is open: under the button, inside the window it was opened in. */
  const [spot, setSpot] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  // Turning the phone or resizing the window moves the button away from it.
  if (spot && (!status || spot.width !== width || spot.height !== height)) setSpot(null);
  if (!status) return null;
  const close = () => setSpot(null);
  const open = () => button.current?.measureInWindow((x, y, buttonWidth, buttonHeight) => {
    const left = Math.min(x + buttonWidth, width - EDGE) - DETAILS_WIDTH;
    setSpot({ top: y + buttonHeight + 8, left: Math.max(left, EDGE), width, height });
  });
  return (
    <View ref={button} collapsable={false}>
      <RoundButton
        icon={status.tone === 'calm' ? 'bus-clock' : status.status === 'schedule-stale' ? 'calendar-alert' : status.status === 'device-offline' ? 'wifi-off' : 'cloud-alert'}
        color={{ calm: colors.textDim, warning: colors.warning, error: colors.error }[status.tone]}
        label={`${status.label}. ${t('ttcStatusExpand')}`}
        expanded={spot !== null}
        onPress={open}
        large={large}
        testID="ttc-status"
      />
      <Modal transparent visible={spot !== null} animationType={reduceMotion ? 'none' : 'fade'} statusBarTranslucent navigationBarTranslucent onRequestClose={close}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('ttcStatusCollapse')} onPress={close} style={StyleSheet.absoluteFill} />
        <View style={[styles.details, spot && { top: spot.top, left: spot.left }]}>
          <Text style={styles.label}>{status.labelWithAge}</Text>
          <Text style={styles.detail}>{status.detail}</Text>
          <View style={styles.footer}>
            <Text style={styles.meta}>{status.meta}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('ttcStatusRefresh')}
              accessibilityState={{ busy: isRefreshing, disabled: isRefreshing }}
              disabled={isRefreshing}
              hitSlop={6}
              onPress={refreshTtcStatus}
              style={({ pressed }) => [styles.retry, pressed && { backgroundColor: colors.surfaceHigh }]}>
              {isRefreshing
                ? <ActivityIndicator size="small" color={colors.text} />
                : <MaterialCommunityIcons name="refresh" size={16} color={colors.text} />}
              <Text style={styles.retryText}>{t('commonRefresh')}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  details: {
    position: 'absolute', width: DETAILS_WIDTH, padding: 14, gap: 6, borderRadius: 18,
    backgroundColor: C.surface, borderWidth: 1, borderColor: C.mode === 'dark' ? C.borderStrong : C.border,
    boxShadow: '0px 6px 20px rgba(30, 20, 10, 0.28)',
  },
  label: { color: C.text, fontSize: 15, lineHeight: 20, fontWeight: '800' },
  detail: { color: C.textDim, fontSize: 13, lineHeight: 18 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  meta: { flex: 1, color: C.textFaint, fontSize: 12, lineHeight: 16 },
  retry: {
    minHeight: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: C.border,
    flexDirection: 'row', alignItems: 'center', gap: 6,
  },
  retryText: { color: C.text, fontSize: 13, fontWeight: '700' },
}));
