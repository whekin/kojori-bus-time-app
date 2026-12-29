import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { InstallSheet } from '@/components/install-sheet';
import type { InstallOffer } from '@/components/pwa-support';
import { Spacing } from '@/constants/theme';
import { useAppColors } from '@/hooks/use-app-colors';
import { useI18n } from '@/hooks/use-i18n';
import { useLayoutClass } from '@/hooks/use-layout';
import { carryInAddress, runsAsIcon } from '@/services/carried-trip.web';
import { useFavorites } from '@/transit/favorites';
import { reverseTrip, type Favorite } from '@/transit/model';
import { writeTrips } from '@/transit/trip-address';
import { webPath } from '@/utils/web-base';

export { ReminderSettings } from './reminder-lead.web';

const DISMISSED_KEY = 'pwa-install-tip-dismissed';

type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<unknown> };

// Chrome and Android fire this once per page load, often before the card
// mounts, so it is caught at module level and handed to whoever asks.
let deferredPrompt: InstallPromptEvent | null = null;
const promptListeners = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredPrompt = event as InstallPromptEvent;
    promptListeners.forEach(listener => listener());
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    promptListeners.forEach(listener => listener());
  });
}

/** On an iPhone or an iPad every browser is Safari, and only the rider can put the icon up. */
export const onApple = typeof navigator !== 'undefined' && (/iPhone|iPad|iPod/.test(navigator.userAgent)
  || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1));

/** The trip the steps are shown for, while they are. */
let explained: Favorite | null = null;
let forReminder = false;
const explainListeners = new Set<() => void>();
export function explain(trip: Favorite | null, reminder = false) {
  forReminder = reminder;
  explained = trip;
  explainListeners.forEach(listener => listener());
}

async function askToInstall() {
  const prompt = deferredPrompt;
  if (!prompt) return;
  await prompt.prompt().catch(() => {});
  deferredPrompt = null;
  promptListeners.forEach(listener => listener());
}

const usePrompt = () => useSyncExternalStore(listener => {
  promptListeners.add(listener);
  return () => { promptListeners.delete(listener); };
}, () => deferredPrompt != null, () => false);

export function useInstallOffer(): InstallOffer {
  const asks = usePrompt();
  const phone = useLayoutClass() !== 'expanded';
  const [standalone] = useState(() => typeof window === 'undefined' || runsAsIcon());
  return {
    offered: !standalone && (onApple || (asks && phone)),
    asks,
    start: trip => {
      if (asks) void askToInstall();
      else explain(trip);
    },
  };
}

function readDismissed() {
  try {
    return window.localStorage.getItem(DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function PwaSupport() {
  useEffect(() => {
    if (__DEV__ || !('serviceWorker' in navigator)) return;
    let registration: ServiceWorkerRegistration | undefined;
    void navigator.serviceWorker.register(webPath('/sw.js'), { scope: webPath('/'), updateViaCache: 'none' })
      .then(value => { registration = value; })
      .catch(error => console.warn('Offline app setup failed', error));
    const check = () => {
      if (document.visibilityState === 'visible') void registration?.update().catch(() => {});
    };
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, []);
  const { state } = useFavorites();
  const trip = useSyncExternalStore(listener => {
    explainListeners.add(listener);
    return () => { explainListeners.delete(listener); };
  }, () => explained, () => null);
  const back = trip && reverseTrip(trip, state.favorites);
  const code = trip && writeTrips(back ? [trip, back] : [trip]);
  // The icon keeps a storage of its own, so the trip goes along in the address it starts with.
  useEffect(() => {
    if (code) carryInAddress(code);
  }, [code]);
  return trip ? <InstallSheet reminder={forReminder} onClose={() => explain(null)} /> : null;
}

/**
 * Install tip in Settings: one slim row that stays out of the way. Where the browser offers its own prompt the row
 * carries an Install button, on an iPhone it opens the steps, elsewhere it unfolds a word on how. Hidden once
 * installed or dismissed.
 */
export function PwaInstallCard({ style }: { style?: StyleProp<ViewStyle> }) {
  const colors = useAppColors();
  const { t } = useI18n();
  const [standalone, setStandalone] = useState(true);
  const [dismissed, setDismissed] = useState(true);
  const canPrompt = usePrompt();
  const { selected } = useFavorites();
  const steps = onApple && selected != null && !canPrompt;
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const mode = window.matchMedia('(display-mode: standalone)');
    const update = () => setStandalone(mode.matches ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone));
    update();
    setDismissed(readDismissed());
    mode.addEventListener('change', update);
    return () => mode.removeEventListener('change', update);
  }, []);

  if (standalone || dismissed) return null;

  function dismiss() {
    setDismissed(true);
    try {
      window.localStorage.setItem(DISMISSED_KEY, '1');
    } catch {
      // Private mode: the tip simply comes back next visit.
    }
  }

  return (
    <View style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.border }, style]}>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={canPrompt ? undefined : { expanded }}
          onPress={canPrompt ? () => void askToInstall() : steps ? () => explain(selected) : () => setExpanded(value => !value)}
          style={styles.main}>
          <MaterialCommunityIcons name="cellphone-arrow-down" size={18} color={colors.primary} />
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>
            {t('pwaInstallTitle')}
          </Text>
          {canPrompt ? (
            <View style={[styles.installButton, { backgroundColor: colors.primary }]}>
              <Text style={[styles.installText, { color: colors.bg }]}>{t('pwaInstallAction')}</Text>
            </View>
          ) : (
            <MaterialCommunityIcons
              name={steps ? 'chevron-right' : expanded ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={colors.textDim}
            />
          )}
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('pwaInstallDismiss')}
          onPress={dismiss}
          hitSlop={10}
          style={styles.close}>
          <MaterialCommunityIcons name="close" size={16} color={colors.textFaint} />
        </Pressable>
      </View>
      {expanded && !canPrompt ? (
        <View style={styles.details}>
          <Text style={[styles.body, { color: colors.textDim }]}>{t('pwaInstallInstructions')}</Text>
          <Text style={[styles.note, { color: colors.textFaint }]}>{t('pwaInstallNote')}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 14,
    paddingLeft: Spacing.three,
    paddingRight: Spacing.one,
  },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  main: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  title: { flexShrink: 1, fontSize: 14, lineHeight: 18, fontWeight: '700', paddingVertical: 4 },
  details: { gap: 4, paddingRight: Spacing.two, paddingBottom: Spacing.three },
  body: { fontSize: 13, lineHeight: 19 },
  note: { fontSize: 12, lineHeight: 17 },
  installButton: { marginLeft: 'auto', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999 },
  installText: { fontSize: 12, fontWeight: '800' },
  close: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
});
