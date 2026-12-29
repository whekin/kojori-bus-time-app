import { useEffect, useEffectEvent } from 'react';
import { useMapFocus } from '@/hooks/use-map-focus';
import { useTabNav } from '@/hooks/use-tab-nav';
import { useFavorites } from '@/transit/favorites';
import { tripStopId, tripStops } from '@/transit/model';
import { savedReminder } from '@/transit/web-push';

// The router can tidy the address before the trips load.
let launch = typeof window === 'undefined' ? null : /^#reminder=([\w-]+)$/.exec(window.location.hash)?.[1];

export function ReminderLink({ onOpen }: { onOpen?: () => void }) {
  const { state, select, setStop } = useFavorites();
  const { lookAt } = useMapFocus();
  const navigate = useTabNav();
  const open = useEffectEvent((id: string) => {
    const { active, last } = savedReminder();
    const bus = [active, last].find(entry => entry?.id === id)?.bus;
    const trip = state.favorites.find(item => item.id === bus?.tripId);
    if (!trip || !bus) return;
    onOpen?.();
    select(trip.id);
    if (tripStops(trip).some(stop => stop.id === bus.stop.id)) {
      setStop(trip.id, bus.stop.id);
      lookAt(trip.id, null);
    } else lookAt(trip.id, bus.stop, tripStopId(trip));
    navigate?.('index');
  });
  useEffect(() => {
    if (launch) {
      open(launch);
      launch = null;
      if (location.hash.startsWith('#reminder=')) history.replaceState(history.state, '', location.pathname + location.search);
    }
    function message(event: MessageEvent) {
      if (event.origin === location.origin && event.data?.type === 'gzaap-reminder' && typeof event.data.id === 'string') {
        open(event.data.id);
      }
    }
    navigator.serviceWorker?.addEventListener('message', message);
    return () => navigator.serviceWorker?.removeEventListener('message', message);
  }, []);
  return null;
}
