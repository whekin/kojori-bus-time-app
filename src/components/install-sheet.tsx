import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Heading } from '@/components/heading';
import type { AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useI18n } from '@/hooks/use-i18n';
import { useOnboardingText } from '@/hooks/use-onboarding-text';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { createThemedStyles } from '@/utils/themed-styles';

/** How the web app gets onto an iPhone's Home Screen, and the honest reason to do it. */
export function InstallSheet({ onClose, reminder }: { onClose: () => void; reminder?: boolean }) {
  const { t } = useI18n();
  const colors = useAppColors();
  const styles = getStyles(colors);
  const say = useOnboardingText();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const step = (number: number, text: string, icon: 'export-variant' | 'plus-box-outline') => (
    <View style={styles.step} accessible accessibilityLabel={`${number}. ${text}`}>
      <View style={styles.number}><Text style={styles.numberText} maxFontSizeMultiplier={1.3}>{number}</Text></View>
      <Text style={styles.stepText}>{text}</Text>
      <View style={styles.icon}><MaterialCommunityIcons name={icon} size={23} color={colors.primary} /></View>
    </View>
  );
  return (
    <Modal visible transparent animationType={reduceMotion ? 'none' : 'slide'} onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable accessible={false} onPress={onClose} style={StyleSheet.absoluteFill} />
        <View style={styles.sheet} testID="install-steps" accessibilityViewIsModal>
          <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 20 }}>
            <Heading accessibilityRole="header" style={styles.title} maxFontSizeMultiplier={1.25}>{say('putHome')}</Heading>
            <Text style={styles.why}>{reminder ? t('pushInstall') : say('safariForgets')}</Text>
            {step(1, say('tapShare'), 'export-variant')}
            {step(2, say('chooseAdd'), 'plus-box-outline')}
            <Pressable accessibilityRole="button" onPress={onClose} testID="install-close" style={({ pressed }) => [styles.go, pressed && { opacity: 0.8 }]}>
              <Text style={styles.goText}>{say('gotIt')}</Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: 'rgba(10, 18, 24, 0.42)' },
  sheet: { width: '100%', maxWidth: 560, maxHeight: '92%', borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: C.bg },
  title: { color: C.text, fontSize: 23, lineHeight: 30, fontWeight: '800', letterSpacing: -0.4 },
  why: { color: C.textDim, fontSize: 15, lineHeight: 21, fontWeight: '600', marginTop: 6, marginBottom: 8 },
  step: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 14, borderTopWidth: 1, borderTopColor: C.border },
  number: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: C.surfaceHigh },
  numberText: { color: C.text, fontSize: 15, lineHeight: 20, fontWeight: '800' },
  stepText: { flex: 1, color: C.text, fontSize: 15.5, lineHeight: 21, fontWeight: '800' },
  icon: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: C.surfaceHigh },
  go: { minHeight: 54, marginTop: 12, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: C.primary },
  goText: { color: C.bg, fontSize: 17, lineHeight: 23, fontWeight: '800' },
}));
