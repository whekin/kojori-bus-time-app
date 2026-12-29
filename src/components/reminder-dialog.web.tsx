import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Heading } from '@/components/heading';
import { useAppColors } from '@/hooks/use-app-colors';
import { useI18n, type TranslationKey } from '@/hooks/use-i18n';
import { useOnboardingText } from '@/hooks/use-onboarding-text';
import { transitTime } from '@/transit/model';
import type { Reminder } from '@/transit/web-push';

export function ReminderDialog({ choice, error, replacing, busy, confirm, close }: {
  choice: Reminder | null; error: TranslationKey | null; replacing: boolean; busy: boolean;
  confirm: () => void; close: () => void;
}) {
  const { t, localizedStopName } = useI18n();
  const say = useOnboardingText();
  const colors = useAppColors();
  return (
    <Modal transparent visible onRequestClose={close}>
      <View style={styles.backdrop}>
        <Pressable accessible={false} onPress={close} style={StyleSheet.absoluteFill} />
        <View style={[styles.card, { backgroundColor: colors.bg }]} accessibilityViewIsModal testID="reminder-dialog">
          <ScrollView contentContainerStyle={styles.content}>
            <Heading accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
              {choice ? [choice.plan.route, transitTime(choice.plan.liveAt ?? choice.plan.from), localizedStopName(choice.bus.stop)].join(' · ') : t('pushTitle')}
            </Heading>
            {error ? <Text accessibilityRole="alert" style={[styles.body, { color: colors.text }]}>{t(error)}</Text> : (
              <>
                <Text style={[styles.body, { color: colors.text }]}>{t('pushWhen')}</Text>
                <Text style={[styles.body, { color: colors.textDim }]}>{t('pushData')}</Text>
                {replacing && <Text style={[styles.body, { color: colors.text }]}>{t('pushReplace')}</Text>}
                <Pressable accessibilityRole="button" testID="confirm-reminder" disabled={busy} onPress={confirm}
                  style={[styles.button, { backgroundColor: colors.primary, opacity: busy ? 0.6 : 1 }]}>
                  <Text style={[styles.action, { color: colors.bg }]}>{busy ? t('pushSaving') : t('pushAllow')}</Text>
                </Pressable>
              </>
            )}
            <Pressable accessibilityRole="button" testID="close-reminder" onPress={close} style={styles.button}>
              <Text style={[styles.action, { color: colors.primary }]}>{error || busy ? say('gotIt') : t('commonCancel')}</Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(10, 18, 24, 0.42)', padding: 18 },
  card: { width: '100%', maxWidth: 450, maxHeight: '90%', borderRadius: 24 },
  content: { padding: 20, paddingBottom: 12, gap: 12 },
  title: { fontSize: 21, fontWeight: '800', lineHeight: 28 },
  body: { fontSize: 15, lineHeight: 21, fontWeight: '500' },
  button: { minHeight: 46, borderRadius: 24, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  action: { fontSize: 16, fontWeight: '800', textAlign: 'center' },
});
