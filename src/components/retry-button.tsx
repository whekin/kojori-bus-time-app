import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';

import type { AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useTransitCopy } from '@/transit/copy';
import { createThemedStyles } from '@/utils/themed-styles';

/** Asks again for what did not come, and turns while it is asking. */
export function RetryButton({ onRetry }: { onRetry: () => Promise<unknown> }) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const copy = useTransitCopy();
  const [busy, setBusy] = useState(false);
  function retry() {
    setBusy(true);
    const done = () => setBusy(false);
    onRetry().then(done, done);
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy, disabled: busy }}
      disabled={busy}
      onPress={retry}
      testID="retry"
      style={({ pressed }) => [styles.button, pressed && { opacity: 0.6 }]}>
      {/* The word keeps its place, so that the button does not change its size. */}
      <Text style={[styles.text, busy && { opacity: 0 }]} maxFontSizeMultiplier={1.4}>{copy('retry')}</Text>
      {busy ? <ActivityIndicator size="small" color={colors.text} style={StyleSheet.absoluteFill} /> : null}
    </Pressable>
  );
}

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  button: { minHeight: 44, paddingHorizontal: 18, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: C.surfaceHigh },
  text: { color: C.text, fontSize: 14, lineHeight: 20, fontWeight: '800' },
}));
