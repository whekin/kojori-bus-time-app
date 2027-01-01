import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Heading } from '@/components/heading';
import { ThemeModeCard } from '@/components/theme-mode-card';
import { ThemeMotif } from '@/components/theme-motif';
import { ThemePicker } from '@/components/theme-picker';
import type { AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useI18n } from '@/hooks/use-i18n';
import { useBottomTabInset } from '@/hooks/use-layout';
import { useSettings } from '@/hooks/use-settings';
import { createThemedStyles } from '@/utils/themed-styles';

import { DEMO_WORDS } from './words';

/** Stands in for the settings of the app: of all that is there, only the looks mean something here. The rest is about a phone, an account of trips, or leads outside. */
export default function DemoSettings({ isActive: _ }: { isActive?: boolean }) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const insets = useSafeAreaInsets();
  const tabInset = useBottomTabInset();
  const { t, resolvedLanguage } = useI18n();
  const { settings, update } = useSettings();
  const modes = [
    { value: 'system', label: t('settingsThemeSystemShort') },
    { value: 'light', label: t('settingsThemeLightShort') },
    { value: 'dark', label: t('settingsThemeDarkShort') },
  ] as const;
  return (
    <View testID="demo-settings" style={[styles.screen, { paddingTop: insets.top }]}>
      <ThemeMotif theme={colors.theme} mode={colors.mode} height={insets.top + 120} />
      <Heading style={styles.title}>{t('tabsSettings')}</Heading>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + tabInset + 32 }]} showsVerticalScrollIndicator={false}>
        <Heading style={styles.section}>{t('settingsColors')}</Heading>
        <View style={[styles.card, styles.themes]}>
          <ThemePicker selected={settings.colorSource} onSelect={colorSource => update({ colorSource })} />
        </View>
        <Heading style={styles.section}>{t('settingsColorMode')}</Heading>
        <View style={[styles.card, styles.modes]}>
          {modes.map(option => (
            <ThemeModeCard key={option.value} option={option} selected={settings.themeMode === option.value} onSelect={themeMode => update({ themeMode })} />
          ))}
        </View>
        <Text style={styles.about}>{DEMO_WORDS[resolvedLanguage].about}</Text>
      </ScrollView>
    </View>
  );
}

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  title: { color: C.text, fontSize: 24, lineHeight: 32, paddingHorizontal: 24, paddingTop: 14, paddingBottom: 4 },
  content: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 20 },
  section: { color: C.text, fontSize: 19, lineHeight: 25, marginTop: 20, marginBottom: 10, marginHorizontal: 4 },
  card: { backgroundColor: C.surface, borderRadius: 16, borderWidth: 1, borderColor: C.border, padding: 12 },
  themes: { gap: 10 },
  modes: { flexDirection: 'row', gap: 10 },
  about: { color: C.textDim, fontSize: 14, lineHeight: 20, marginTop: 22, marginHorizontal: 4 },
}));
