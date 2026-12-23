import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Heading } from '@/components/heading';
import { alpha, type AppColors } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useI18n } from '@/hooks/use-i18n';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { useSettings } from '@/hooks/use-settings';
import { localizedStopName, renameStop, STOP_NAME_LENGTH } from '@/i18n/stop-names';
import type { StopInfo } from '@/services/ttc';
import { createThemedStyles } from '@/utils/themed-styles';

/** The rider's own name for a stop: "Home" instead of a street nobody remembers. */
export function RenameStop({ stop, onClose }: { stop: Pick<StopInfo, 'id' | 'label'>; onClose: () => void }) {
  const colors = useAppColors();
  const styles = getStyles(colors);
  const reducedMotion = useReducedMotion();
  const { settings, update } = useSettings();
  const { t, resolvedLanguage, officialStopName } = useI18n();
  const own = settings.stopNames[stop.id];
  const usual = localizedStopName(stop, resolvedLanguage);
  const [name, setName] = useState(own ?? '');

  function save(next: string) {
    update({ stopNames: renameStop(settings.stopNames, stop, next, resolvedLanguage) });
    onClose();
  }

  const button = (label: string, onPress: () => void, main = false) => (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      testID={main ? 'rename-stop-save' : undefined}
      style={({ pressed }) => [styles.button, main && styles.main, pressed && styles.pressed]}>
      <Text style={[styles.buttonText, main && styles.mainText]} maxFontSizeMultiplier={1.4}>{label}</Text>
    </Pressable>
  );

  return (
    <Modal visible transparent statusBarTranslucent animationType={reducedMotion ? 'none' : 'fade'} onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'web' ? undefined : 'padding'}>
        <Pressable accessible={false} onPress={onClose} style={styles.backdrop}>
          {/* Swallow taps inside the card so they don't close it. */}
          <Pressable accessible={false} style={styles.card} onPress={() => {}}>
            <Heading accessibilityRole="header" style={styles.title}>{t('stopRenameTitle')}</Heading>
            <TextInput
              value={name}
              onChangeText={setName}
              onSubmitEditing={() => save(name)}
              placeholder={usual}
              placeholderTextColor={colors.textFaint}
              accessibilityLabel={t('stopRenameTitle')}
              autoFocus
              maxLength={STOP_NAME_LENGTH}
              returnKeyType="done"
              testID="rename-stop-input"
              style={styles.input}
            />
            <Text style={styles.note}>
              {t('stopRenameNote', { name: officialStopName(stop), code: stop.id.split(':')[1] ?? stop.id })}
            </Text>
            <View style={styles.buttons}>
              {own ? button(t('stopRenameReset'), () => save('')) : button(t('commonCancel'), onClose)}
              {button(t('stopRenameSave'), () => save(name), true)}
            </View>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const getStyles = createThemedStyles((C: AppColors) => StyleSheet.create({
  fill: { flex: 1 },
  backdrop: { flex: 1, justifyContent: 'center', padding: 20, backgroundColor: alpha(C.bg, 'D9') },
  card: {
    width: '100%', maxWidth: 400, alignSelf: 'center', padding: 20, gap: 12,
    borderRadius: 24, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface,
  },
  title: { color: C.text, fontSize: 19, lineHeight: 26, fontWeight: '800' },
  input: {
    minHeight: 52, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 12,
    backgroundColor: C.surfaceHigh, color: C.text, fontSize: 17, fontWeight: '700', outlineColor: C.primary,
  },
  note: { color: C.textDim, fontSize: 13, lineHeight: 18, fontWeight: '600' },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8, marginTop: 4 },
  button: { minHeight: 44, borderRadius: 22, paddingHorizontal: 18, justifyContent: 'center' },
  main: { backgroundColor: C.primary },
  pressed: { opacity: 0.8 },
  buttonText: { color: C.textDim, fontSize: 15, lineHeight: 21, fontWeight: '800' },
  mainText: { color: C.bg },
}));
