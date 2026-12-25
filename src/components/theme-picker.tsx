import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ThemeMotif } from '@/components/theme-motif';
import { THEME_IDS, THEMES, type AppThemeId } from '@/constants/palettes';
import type { AppColors, AppColorSource } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useI18n } from '@/hooks/use-i18n';
import { createThemedStyles } from '@/utils/themed-styles';

const COLUMNS = 3;
const GAP = 10;
const SAMPLE_HEIGHT = 64;

export const THEME_NAMES = {
  mist: 'themeMist',
  hillside: 'themeHillside',
  river: 'themeRiver',
  pines: 'themePines',
  saperavi: 'themeSaperavi',
  coal: 'themeCoal',
} as const satisfies Record<AppThemeId, string>;

/** The themes, each on a small sample of itself in the light it would have now. */
export function ThemePicker({ selected, onSelect }: { selected: AppColorSource; onSelect: (theme: AppThemeId) => void }) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const { t } = useI18n();
  const [width, setWidth] = useState(0);
  const side = Math.floor((width - GAP * (COLUMNS - 1)) / COLUMNS);
  return (
    <View style={styles.grid} accessibilityRole="radiogroup" onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
      {width ? THEME_IDS.map(theme => {
        const { bg, surface, border, text, primary } = THEMES[theme][colors.mode];
        const chosen = theme === selected;
        return (
          <Pressable
            key={theme}
            accessibilityRole="radio"
            accessibilityLabel={t(THEME_NAMES[theme])}
            aria-checked={chosen}
            onPress={() => onSelect(theme)}
            testID={`theme-${theme}`}
            style={({ pressed }) => [{ width: side }, pressed && styles.pressed]}>
            <View style={[styles.frame, chosen && styles.frameChosen]}>
              <View style={[styles.sample, { backgroundColor: bg }]}>
                <ThemeMotif theme={theme} mode={colors.mode} width={side} height={SAMPLE_HEIGHT} whole />
                <View style={[styles.card, { backgroundColor: surface, borderColor: border }]}>
                  <View style={[styles.words, { backgroundColor: text }]} />
                  <View style={[styles.accent, { backgroundColor: primary }]} />
                </View>
              </View>
            </View>
            <View style={styles.nameRow}>
              {chosen ? <MaterialCommunityIcons name="check" size={14} color={colors.text} /> : null}
              <Text style={[styles.name, chosen && styles.nameChosen]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                {t(THEME_NAMES[theme])}
              </Text>
            </View>
          </Pressable>
        );
      }) : null}
    </View>
  );
}

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP, minHeight: (SAMPLE_HEIGHT + 34) * 2 + GAP },
  pressed: { opacity: 0.7 },
  frame: { padding: 2, borderRadius: 18, borderWidth: 2, borderColor: 'transparent' },
  frameChosen: { borderColor: C.primary },
  sample: { height: SAMPLE_HEIGHT, borderRadius: 14, borderWidth: 1, borderColor: C.border, overflow: 'hidden', justifyContent: 'flex-end' },
  card: {
    height: 26, marginHorizontal: 8, paddingHorizontal: 8, borderTopLeftRadius: 9, borderTopRightRadius: 9, borderWidth: 1, borderBottomWidth: 0,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
  },
  words: { width: '45%', height: 6, borderRadius: 3 },
  accent: { width: 10, height: 10, borderRadius: 5 },
  nameRow: { minHeight: 26, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3 },
  name: { flexShrink: 1, color: C.textDim, fontSize: 13, lineHeight: 18, fontWeight: '700' },
  nameChosen: { color: C.text },
}));
