import React, { useEffect, useRef, useState } from 'react';

import { explain, onApple } from '@/components/pwa-support.web';
import { ReminderSettingsContext } from '@/components/reminder-lead.web';
import { ReminderDialog, type ReminderChoice } from '@/components/reminder-dialog.web';
import { useI18n, type TranslationKey } from '@/hooks/use-i18n';
import { runsAsIcon } from '@/services/carried-trip.web';
import { webPath } from '@/utils/web-base';
import { FollowContext, useMakeFollowPlan } from './follow-state';
import {
  configuration, confirmed, DEFAULT_LEAD, eligible, finishReminder, hasTime, LEAD, LEADS, reconcile, REMINDER,
  reminderFor, savedLead, savedReminder, startReminder, stopReminder,
  type LeadMinutes, type PushReady, type Reminder,
} from './web-push';

export { FollowDemoProvider, useFollow } from './follow-state';

type Support = PushReady | 'install' | null;

async function support(): Promise<Support> {
  if (__DEV__ || !window.isSecureContext || !navigator.serviceWorker) return null;
  const install = onApple && !runsAsIcon();
  if (install) {
    const version = navigator.userAgent.match(/OS (\d+)_(\d+)/);
    if (version && (+version[1] < 16 || (+version[1] === 16 && +version[2] < 4))) return null;
  } else if (!window.PushManager || !window.Notification || !Notification.requestPermission
    || !window.ServiceWorkerRegistration?.prototype.showNotification) return null;
  const key = await configuration();
  if (!key) return null;
  if (install) return 'install';
  const registration = await navigator.serviceWorker.ready;
  if (registration.scope !== new URL(webPath('/'), location.origin).href || !registration.pushManager?.subscribe) return null;
  return { manager: registration.pushManager, key };
}

/** One shared operation for every bell, including the Timetable and the followed bus strip. */
export function FollowProvider({ children }: { children: React.ReactNode }) {
  const { resolvedLanguage } = useI18n();
  const makePlan = useMakeFollowPlan();
  const [available, setAvailable] = useState<Support | 'offline'>(null);
  const [saved, setSaved] = useState<ReturnType<typeof savedReminder>>({});
  // Offline, keep the rider's existing bell so they know cancellation still needs a connection.
  const active = available && available !== 'install' ? saved.active : undefined;
  const supported = !!available && available !== 'offline';
  const [lead, setLead] = useState<LeadMinutes>(DEFAULT_LEAD);
  const [choice, setChoice] = useState<ReminderChoice | null>(null);
  const [error, setError] = useState<TranslationKey | null>(null);
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);

  useEffect(() => {
    const until = Math.min(...[saved.active, saved.last, saved.pending].map(entry => entry?.expiresAt ?? Infinity));
    if (!Number.isFinite(until)) return;
    const expiry = setTimeout(() => setSaved(savedReminder()), Math.max(0, until - Date.now()));
    return () => clearTimeout(expiry);
  }, [saved]);

  function updateLead(minutes: LeadMinutes) {
    try {
      localStorage.setItem(LEAD, String(minutes));
      setLead(minutes);
    } catch {
      setError('pushError');
    }
  }

  useEffect(() => {
    let generation = 0;
    async function refresh() {
      if (document.hidden || writing.current) return;
      const mine = ++generation;
      const next = !navigator.onLine ? 'offline' : await support().catch(() => 'offline' as const);
      if (generation !== mine) return;
      setLead(savedLead());
      setAvailable(next);
      setSaved(savedReminder());
      if (!next || next === 'install' || next === 'offline' || writing.current) return;
      await reconcile().catch(() => {});
      if (generation === mine) setSaved(savedReminder());
    }
    const changed = (event: StorageEvent) => {
      if (!event.key || event.key === LEAD) setLead(savedLead());
      if (!event.key || event.key === REMINDER) setSaved(savedReminder());
    };
    const finished = (event: MessageEvent) => {
      if (event.origin !== location.origin || event.data?.type !== 'gzaap-reminder-finished' || typeof event.data.id !== 'string') return;
      finishReminder(event.data.id);
      setSaved(savedReminder());
    };
    void refresh();
    navigator.serviceWorker?.addEventListener('message', finished);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', refresh);
    window.addEventListener('offline', refresh);
    window.addEventListener('storage', changed);
    return () => {
      generation++;
      navigator.serviceWorker?.removeEventListener('message', finished);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('online', refresh);
      window.removeEventListener('offline', refresh);
      window.removeEventListener('storage', changed);
    };
  }, []);

  async function change(action: Reminder | string) {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    try {
      if (typeof action === 'string') await stopReminder(action);
      else if (available && typeof available !== 'string') setError(await startReminder(available, action));
      else setError('pushError');
    } catch {
      // Confirm ambiguous network failures without retrying a mutation.
      const restored = await reconcile().catch(() => undefined);
      if (typeof action === 'string') {
        if (restored === undefined || restored?.id === action) setError('pushStopError');
      } else if (!restored || restored.bus.key !== action.bus.key) {
        setError(window.Notification?.permission === 'denied' ? 'pushDenied' : 'pushError');
      }
    } finally {
      setSaved(savedReminder());
      setChoice(null);
      setBusy(false);
      writing.current = false;
    }
  }

  return (
    <FollowContext.Provider value={{
      supported, followed: active?.bus ?? null, silent: false, busy, eligible,
      follow(dep, trip) {
        if (!supported || writing.current) return;
        if (available === 'install') return explain(trip, true);
        if (!eligible(dep)) return setError('pushExpired');
        if (Notification.permission === 'denied') return setError('pushDenied');
        const reminder = reminderFor(makePlan(dep, trip), resolvedLanguage, lead);
        const options = LEADS.filter(minutes => hasTime(reminder.plan, minutes));
        const longest = options.at(-1);
        if (!longest) return setError('pushExpired');
        const temporary = lead > longest;
        const first = !confirmed();
        if (!first && !temporary && !active && !saved.pending) return void change(reminder);
        if (temporary) reminder.plan.leadMinutes = longest;
        setChoice({ reminder, options, temporary, first });
      },
      stop() { if (active) void change(active.id); },
    }}>
      <ReminderSettingsContext.Provider value={available && available !== 'install'
        ? { lead, update: updateLead, active: !!active } : null}>
        {children}
      </ReminderSettingsContext.Provider>
      {(choice || error) && <ReminderDialog choice={choice} error={error} replacing={!!active || !!saved.pending} busy={busy}
        confirm={minutes => {
          if (!choice) return;
          if (!choice.temporary && minutes !== lead) updateLead(minutes);
          const { reminder } = choice;
          void change({ ...reminder, plan: { ...reminder.plan, leadMinutes: minutes } });
        }} close={() => { setChoice(null); setError(null); }} />}
    </FollowContext.Provider>
  );
}
