import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { LARGEST, MapMessage } from '@/components/map-message';
import { useInstallOffer } from '@/components/pwa-support';
import { useAppColors } from '@/hooks/use-app-colors';
import { followAsks, useFollowable } from '@/hooks/use-followable';
import { clearNotice, useHint, useNotice, useRegular } from '@/hooks/use-hints';
import { useI18n } from '@/hooks/use-i18n';
import { useOnboardingText } from '@/hooks/use-onboarding-text';
import { useTransitCopy } from '@/transit/copy';
import type { Favorite } from '@/transit/model';
import KojoriWidget from '../../modules/kojori-widget';

/** What stands over the bottom of the map in place of its buttons: news about the trip, or one offer. */
export type Slot = { kind: 'saved' | 'also' | 'back' | 'widget' | 'install' | 'follow'; undo?: () => void; follow?: () => void; close: () => void };

/** A phone that can put the widget up by itself and does not have it yet. */
function widgetIsMissing() {
  try {
    return KojoriWidget != null && KojoriWidget.canPinWidget() && !KojoriWidget.hasWidgetInstalled();
  } catch {
    return false;
  }
}

const WIDGET_AFTER_MS = 6_000;
/** Right after "Saved": the reason to install is on the screen. */
const INSTALL_AFTER_MS = 300;
/** Long after the way back, which matters more to somebody with a new trip. */
const FOLLOW_AFTER_MS = 20_000;

/** How tall an offer can get in the longest language. In less room it would cover the trip's name. */
export const offerHeight = (fontScale: number) => fontScale > LARGEST ? 200 : 150;

/** `seen` while the rider looks at the bottom of the map. With no room for an offer it waits; news come anyway. */
export function useMapSlot(seen: boolean, roomy: boolean): Slot | null {
  const offers = seen && roomy;
  const notice = useNotice();
  const regular = useRegular();
  const [canPin] = useState(widgetIsMissing);
  const install = useInstallOffer();
  const [widget, closeWidget] = useHint('widget', offers && regular && canPin, WIDGET_AFTER_MS);
  const [installing, closeInstall] = useHint('install', offers && install.offered, INSTALL_AFTER_MS);
  const followable = useFollowable();
  const [following, closeFollow] = useHint('follow', offers && followable != null, FOLLOW_AFTER_MS);
  if (notice) return { kind: notice.kind, undo: 'undo' in notice ? notice.undo : undefined, close: clearNotice };
  if (installing) return { kind: 'install', close: closeInstall };
  if (following && followable) return { kind: 'follow', follow: followable.follow, close: closeFollow };
  return widget ? { kind: 'widget', close: closeWidget } : null;
}

export function MapSlot({ slot, trip, roomy, onHeight }: { slot: Slot; trip: Favorite; roomy: boolean; onHeight: (height: number) => void }) {
  const colors = useAppColors();
  const say = useOnboardingText();
  const copy = useTransitCopy();
  const { t } = useI18n();
  const install = useInstallOffer();
  const { kind, undo, close } = slot;
  const icon = (name: React.ComponentProps<typeof MaterialCommunityIcons>['name']) => <MaterialCommunityIcons name={name} size={22} color={colors.live} />;
  switch (kind) {
    case 'saved':
    case 'also':
      return (
        <MapMessage
          testID={`slot-${kind}`} onHeight={onHeight} picture={icon('check-circle')} title={say(kind === 'saved' ? 'saved' : 'alsoAdded')}
          action={{
            label: copy('undo'),
            onPress() {
              close();
              undo?.();
            },
          }}
        />
      );
    case 'back':
      return <MapMessage testID="slot-back" onHeight={onHeight} picture={icon('check-circle')} title={say('backAdded')} note={roomy ? say('turnsAround') : undefined} onClose={close} />;
    case 'widget':
      return (
        <MapMessage
          testID="slot-widget" onHeight={onHeight} picture={<LittleWidget />} title={say('widgetTitle')} note={say('widgetNote')} onClose={close}
          action={{
            label: say('add'),
            onPress() {
              close();
              KojoriWidget?.requestPinWidget('2x3');
            },
          }}
        />
      );
    case 'follow':
      return (
        <MapMessage
          testID="slot-follow" onHeight={onHeight} picture={<MaterialCommunityIcons name="bell-outline" size={22} color={colors.text} />}
          title={t('followBus')} note={followAsks() ? `${say('followStays')} ${say('followAsks')}` : say('followStays')} onClose={close}
          action={{
            label: say('follow'),
            onPress() {
              close();
              slot.follow?.();
            },
          }}
        />
      );
    case 'install':
      return (
        <MapMessage
          testID="slot-install" onHeight={onHeight} picture={icon('cellphone-arrow-down')} title={say('keepTrip')} note={say('putHome')} onClose={close}
          action={{
            label: install.asks ? t('pwaInstallAction') : say('showHow'),
            onPress() {
              close();
              install.start(trip);
            },
          }}
        />
      );
  }
}

/** The widget as it stands on the home screen, the size of a thumb. */
function LittleWidget() {
  const colors = useAppColors();
  const line = (width: number | '60%', height: number, color: string) => <View style={{ width, height, borderRadius: height / 2, backgroundColor: color }} />;
  return (
    <View style={[styles.widget, { backgroundColor: colors.surfaceHigh }]} importantForAccessibility="no-hide-descendants">
      {line(20, 5, colors.text)}
      <View style={[styles.next, { backgroundColor: colors.surface }]}>{line(11, 7, colors.route380)}{line(14, 5, colors.text)}</View>
      {line(28, 4, colors.textFaint)}
    </View>
  );
}

const styles = StyleSheet.create({
  widget: { width: 46, height: 46, borderRadius: 12, padding: 6, justifyContent: 'space-between' },
  next: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 3, height: 15, borderRadius: 6 },
});
