import React, { createContext, useContext, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollView } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  scrollTo,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { scrollAlong } from '@/components/scroll-along';
import { useReducedMotion } from '@/hooks/use-reduced-motion';

const EASING = Easing.out(Easing.cubic);
/** As long as the sheet and the start screen's pictures take. */
const OPENING = { duration: 240, easing: EASING };
const CLOSING = { duration: 190, easing: EASING };
/** Until something has been laid out nobody knows its height, and it takes the room it needs. */
const UNKNOWN = -1;

type Timing = typeof OPENING;
type Box = React.ComponentRef<typeof View>;

function boxOf(node: Box) {
  return (node as unknown as { getBoundingClientRect(): { top: number; bottom: number; height: number } }).getBoundingClientRect();
}

type Scroller = {
  /** The rider tapped this row: what moves now moves around it. */
  hold: (row: Box, open: boolean) => void;
  /** Something in the list begins to grow by this much, or to shrink. */
  grow: (what: Box, by: number, timing: Timing) => void;
};

const ScrollerContext = createContext<Scroller | null>(null);

/** Around a list whose things open and close, with what `useScrollAlong` gives. */
export const ScrollAlong = ScrollerContext.Provider;

/**
 * Scrolls a list along with what opens and closes in it, in the same movement, see scrollAlong(). All that begins in
 * one render counts as one movement.
 */
export function useScrollAlong({ covered, still = false }: {
  /** How much of the list's lower end lies under the tab bar. */
  covered: number;
  /** The list cannot be scrolled now. */
  still?: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const list = useAnimatedRef<ScrollView>();
  const goal = useSharedValue<number | null>(null);
  const at = useRef({ scrolled: 0, content: 0 });
  const held = useRef<{ row: Box; open: boolean } | null>(null);
  const growing = useRef<{ what: Box; by: number; timing: Timing }[]>([]);
  useAnimatedReaction(() => goal.get(), (y, before) => {
    if (y != null && y !== before) scrollTo(list, 0, y, false);
  });

  function settle() {
    const movements = growing.current;
    growing.current = [];
    const { row, open } = held.current ?? {};
    if (!open) held.current = null;
    if (!row || !list.current || still) return;
    const view = boxOf(list.current as unknown as Box);
    const { top, bottom } = boxOf(row);
    let [above, own, all] = [0, 0, 0];
    for (const { what, by } of movements) {
      const box = boxOf(what);
      all += by;
      if (box.top < top) above += by;
      else if (box.bottom <= bottom + 1) own += by;
    }
    const { scrolled, content } = at.current;
    const y = scrollAlong({ scrolled, most: content + all - view.height, seen: view.height - covered, top: top - view.top, bottom: bottom - view.top, above, own });
    cancelAnimation(goal);
    if (Math.abs(y - scrolled) < 1) return goal.set(null);
    goal.set(scrolled);
    goal.set(reduceMotion ? y : withTiming(y, movements[0]!.timing));
  }

  const scroller: Scroller = {
    hold(row, open) {
      // The one that closes for another must not take its place.
      if (open || !held.current || held.current.row === row) held.current = { row, open };
    },
    grow(what, by, timing) {
      if (!growing.current.length) queueMicrotask(settle);
      growing.current.push({ what, by, timing });
    },
  };
  return {
    list,
    scroller,
    onScroll({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) { at.current.scrolled = nativeEvent.contentOffset.y; },
    onContentSizeChange(_width: number, height: number) { at.current.content = height; },
    /** A finger on the list has the last word. */
    onScrollBeginDrag() { cancelAnimation(goal); },
  };
}

/**
 * One number from 0 to 1 for something that opens and closes: its room, its surface and what it says all go by it, so
 * they move as one, and a second tap turns it around from where it is.
 */
export function useUnfold(open: boolean, { from = open, together = false, around, onHeight, onFolded }: {
  /** How it is when it first appears, if it is to open or close at once. */
  from?: boolean;
  /** Closes in time with something that opens at the same moment. */
  together?: boolean;
  /** The tapped row it belongs to, which stays where it is while the list moves. */
  around?: React.RefObject<Box | null>;
  /** Told at the start of a movement, how high it will be at the end. */
  onHeight?: (height: number) => void;
  onFolded?: () => void;
} = {}) {
  const reduceMotion = useReducedMotion();
  const scroller = useContext(ScrollerContext);
  const outer = useRef<Box>(null);
  const inner = useRef<Box>(null);
  const [present, setPresent] = useState(from);
  if (open && !present) setPresent(true);
  const progress = useSharedValue(from ? 1 : 0);
  const height = useSharedValue(UNKNOWN);
  const known = useRef({ open: from, height: UNKNOWN });
  // What is there from the start stands in the flow until its room has a height of its own. After that it lies in the
  // room: in the flow, a room half open would press it together instead of cutting it off.
  const [inFlow, setInFlow] = useState(from);

  function fix(full: number) {
    if (!inFlow) return height.set(full);
    height.set(withTiming(full, { duration: 0 }, () => scheduleOnRN(setInFlow, false)));
  }
  function folded() {
    if (known.current.open) return;
    setPresent(false);
    onFolded?.();
  }
  const turn = useEffectEvent(() => {
    if (known.current.open === open || !outer.current || !inner.current) return;
    const full = boxOf(inner.current).height;
    known.current = { open, height: full };
    fix(full);
    onHeight?.(open ? full : 0);
    const timing = open || together ? OPENING : CLOSING;
    if (around?.current) scroller?.hold(around.current, open);
    scroller?.grow(outer.current, (open ? full : 0) - boxOf(outer.current).height, timing);
    if (reduceMotion) {
      progress.set(open ? 1 : 0);
      if (!open) folded();
      return;
    }
    progress.set(withTiming(open ? 1 : 0, timing, finished => {
      if (finished && !open) scheduleOnRN(folded);
    }));
  });
  useLayoutEffect(() => turn(), [open]);

  /** What it says has become longer or shorter. */
  function resized({ nativeEvent: { layout } }: LayoutChangeEvent) {
    const { open: isOpen, height: before } = known.current;
    // On the web everything on a hidden tab is 0 high.
    if (!isOpen || !layout.height || Math.abs(layout.height - before) < 1) return;
    known.current.height = layout.height;
    onHeight?.(layout.height);
    if (before === UNKNOWN || reduceMotion) return fix(layout.height);
    if (outer.current) scroller?.grow(outer.current, layout.height - before, OPENING);
    height.set(withTiming(layout.height, OPENING));
  }

  return { open, present, inFlow, progress, height, outer, inner, resized };
}

type UnfoldProps = {
  unfolding: ReturnType<typeof useUnfold>;
  /** The space its parent leaves before each child: it opens along with the rest. */
  gap?: number;
  /** What it stands on, as high as the room is at every moment. */
  back?: React.ReactNode;
  children: React.ReactNode;
};

/** The room of something that opens and closes, gone while it is closed. */
export function Unfold(props: UnfoldProps) {
  return props.unfolding.present ? <Room {...props} /> : null;
}

function Room({ unfolding, gap = 0, back, children }: UnfoldProps) {
  const { open, inFlow, progress, height, outer, inner, resized } = unfolding;
  const room = useAnimatedStyle(() => {
    const [shown, full] = [progress.get(), height.get()];
    return { height: shown === 1 && full === UNKNOWN ? 'auto' : shown * Math.max(full, 0) };
  });
  // It comes after the room for it, and goes before.
  const words = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0.2, 1], [0, 1], 'clamp'),
    transform: [{ translateY: (progress.get() - 1) * 6 }],
  }));
  return (
    <Animated.View
      ref={outer}
      style={[styles.room, { marginTop: -gap }, room]}
      pointerEvents={open ? 'auto' : 'none'}
      accessibilityElementsHidden={!open}
      importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}>
      {back}
      <View ref={inner} onLayout={resized} style={[!inFlow && styles.inRoom, { paddingTop: gap }]}>
        <Animated.View style={words}>{children}</Animated.View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  room: { overflow: 'hidden' },
  inRoom: { position: 'absolute', top: 0, left: 0, right: 0 },
});
