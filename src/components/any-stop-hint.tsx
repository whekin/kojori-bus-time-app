import React, { useEffect, useEffectEvent, useState } from 'react';
import { View } from 'react-native';

import { HintBubble } from '@/components/hint-bubble';
import { useHint, useTold } from '@/hooks/use-hints';
import { useScreenSize } from '@/hooks/use-layout';
import { useOnboardingText } from '@/hooks/use-onboarding-text';

const WIDTH = 276;
const EDGE = 12;
/** From the foot of a small sign to the note over it. */
const UP = 42;
/** The map has come to rest when it is where it was this long ago. */
const REST_MS = 220;
const READ_MS = 9_000;
/** Room above for the note, which grows upwards. */
const ROOM = 220;

type Spot = { x: number; y: number };

/** Once the rider looks around the map: that the stops on it can be tapped, said over one of them. */
export function AnyStopHint({ wanted, spot }: { wanted: boolean; spot: () => Spot | null }) {
  const say = useOnboardingText();
  const { width } = useScreenSize();
  const look = useEffectEvent(spot);
  // It is offered only while there is a sign to say it over, on a map that stands still.
  const [at, setAt] = useState<Spot | null>(null);
  const [shown, close] = useHint('stop', wanted && at != null, 0);
  const told = useTold('stop');
  const watching = wanted && (shown || !told);
  useEffect(() => {
    if (!watching) return;
    let last: Spot | null = null;
    const timer = setInterval(() => {
      const now = look();
      const still = now != null && last != null && Math.abs(now.x - last.x) < 1 && Math.abs(now.y - last.y) < 1;
      setAt(known => still ? (known && Math.abs(known.x - now.x) < 1 && Math.abs(known.y - now.y) < 1 ? known : now) : now ? known : null);
      last = now;
    }, REST_MS);
    return () => clearInterval(timer);
  }, [watching]);
  const finish = useEffectEvent(close);
  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => finish(), READ_MS);
    return () => clearTimeout(timer);
  }, [shown]);
  if (!shown || !at) return null;
  const left = Math.min(Math.max(at.x - WIDTH / 2, EDGE), width - WIDTH - EDGE);
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left, width: WIDTH, top: at.y - UP - ROOM, height: ROOM, justifyContent: 'flex-end' }}>
      <HintBubble testID="hint-stop" text={say('tapAnyStop')} tip="down" tipAt={{ left: Math.min(Math.max(at.x - left - 8, 18), WIDTH - 34) }} onClose={close} />
    </View>
  );
}
