import React from 'react';
import type { View } from 'react-native';

import { HintBubble } from '@/components/hint-bubble';
import { Unfold, useUnfold } from '@/components/unfold';
import { useHint, useHintStands } from '@/hooks/use-hints';
import { useOnScreen } from '@/hooks/use-on-screen';
import { useOnboardingText } from '@/hooks/use-onboarding-text';

const AFTER_MS = 2_500;

/** Under the first usual time of 380 or 316: what it is, and that TTC's own is one tap away. */
export function UsualTimeHint({ wanted, calm, card, gap }: {
  wanted: boolean;
  /** Nothing below is being read, so it may make the card longer. Once there, it stays whatever happens below. */
  calm: boolean;
  card: React.RefObject<React.ComponentRef<typeof View> | null>;
  gap: number;
}) {
  const say = useOnboardingText();
  const onScreen = useOnScreen();
  const stands = useHintStands('usual');
  const [shown, close] = useHint('usual', wanted && onScreen && (calm || stands), AFTER_MS);
  const unfolding = useUnfold(shown, { around: card });
  return (
    <Unfold unfolding={unfolding} gap={gap}>
      <HintBubble testID="hint-usual" text={say('usualTime')} tip="up" tipAt={{ right: 58 }} onClose={close} moves={false} style={{ marginTop: TIP_ROOM }} />
    </Unfold>
  );
}

/** Its tip reaches up out of it, and what unfolds is cut off at the edge. */
const TIP_ROOM = 5;
