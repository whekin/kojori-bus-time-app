import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Heading } from '@/components/heading';
import { LeadPicker } from '@/components/reminder-lead.web';
import { useAppColors } from '@/hooks/use-app-colors';
import { useI18n, type TranslationKey } from '@/hooks/use-i18n';
import { useOnboardingText } from '@/hooks/use-onboarding-text';
import { transitTime } from '@/transit/model';
import { DEFAULT_LEAD, type LeadMinutes, type Reminder } from '@/transit/web-push';

export type ReminderChoice = { reminder: Reminder; options: LeadMinutes[]; temporary: boolean; first: boolean };

export function ReminderDialog({ choice, error, replacing, busy, confirm, close }: {
  choice: ReminderChoice | null; error: TranslationKey | null; replacing: boolean; busy: boolean;
  confirm: (minutes: LeadMinutes) => void; close: () => void;
}) {
  const { t, localizedStopName } = useI18n();
  const say = useOnboardingText();
  const colors = useAppColors();
  const [minutes, setMinutes] = useState(choice?.reminder.plan.leadMinutes ?? DEFAULT_LEAD);
  const [details, setDetails] = useState(false);
  const plan = choice?.reminder.plan;
  return (
    <Modal transparent visible onRequestClose={close}>
      <View style={styles.backdrop}>
        <Pressable accessible={false} onPress={close} style={StyleSheet.absoluteFill} />
        <View style={[styles.card, { backgroundColor: colors.bg }]} accessibilityViewIsModal testID="reminder-dialog">
          <ScrollView contentContainerStyle={styles.content}>
            <Heading accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
              {error ? t('pushTitle') : t(replacing ? 'pushReplace' : 'pushWhen', { minutes })}
            </Heading>
            {error ? <Text accessibilityRole="alert" style={[styles.body, { color: colors.text }]}>{t(error)}</Text> : choice && plan && (
              <>
                <Text numberOfLines={2} style={[styles.trip, { color: colors.text }]}>
                  {[plan.route, transitTime(plan.liveAt ?? plan.from), localizedStopName(choice.reminder.bus.stop)].join(' · ')}
                </Text>
                {replacing && <Text style={[styles.body, { color: colors.textDim }]}>{t('pushLead', { minutes })}</Text>}
                {(!replacing || choice.temporary) && choice.options.length > 1 &&
                  <LeadPicker value={minutes} onChange={setMinutes} options={choice.options} disabled={busy} />}
                {choice.temporary && <Text style={[styles.body, { color: colors.textDim }]}>{t('pushThisOnly')}</Text>}
                {choice.first && !replacing && (
                  <View>
                    <Text style={[styles.body, { color: colors.textDim }]}>{t('pushEstimate')}</Text>
                    <Pressable accessibilityRole="button" testID="reminder-data" accessibilityState={{ expanded: details }}
                      onPress={() => setDetails(!details)} style={styles.link}>
                      <Text style={[styles.body, { color: colors.primary, fontWeight: '700' }]}>{t('pushPrivacy')}</Text>
                    </Pressable>
                    {details && <Text style={[styles.body, { color: colors.textDim }]}>{t('pushData')}</Text>}
                  </View>
                )}
              </>
            )}
            <View style={styles.actions}>
              <Pressable accessibilityRole="button" testID="close-reminder" onPress={close} style={styles.button}>
                <Text style={[styles.action, { color: colors.primary }]}>{error || busy ? say('gotIt') : t('commonCancel')}</Text>
              </Pressable>
              {!error && (
                <Pressable accessibilityRole="button" testID="confirm-reminder" disabled={busy} onPress={() => confirm(minutes)}
                  style={[styles.button, { backgroundColor: colors.primary, opacity: busy ? 0.6 : 1 }]}>
                  <Text style={[styles.action, { color: colors.bg }]}>{busy ? t('pushSaving') : t(replacing ? 'pushChange' : 'pushAllow')}</Text>
                </Pressable>
              )}
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(10, 18, 24, 0.42)', padding: 18 },
  card: { width: '100%', maxWidth: 420, maxHeight: '90%', borderRadius: 24 },
  content: { padding: 20, gap: 10 },
  title: { fontSize: 21, fontWeight: '800', lineHeight: 27 },
  trip: { fontSize: 16, lineHeight: 21, fontWeight: '700' },
  body: { fontSize: 14, lineHeight: 20, fontWeight: '500' },
  link: { minHeight: 36, justifyContent: 'center', alignSelf: 'flex-start' },
  actions: { flexDirection: 'row', gap: 6 },
  button: { flex: 1, minHeight: 46, borderRadius: 24, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  action: { fontSize: 16, fontWeight: '800', textAlign: 'center' },
});
