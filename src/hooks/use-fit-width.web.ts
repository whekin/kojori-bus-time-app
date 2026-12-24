import { useEffect, useLayoutEffect, useRef, type ComponentRef, type RefObject } from 'react';
import type { Text } from 'react-native';

/**
 * Browsers know no `adjustsFontSizeToFit` and cut a long line instead. `zoom` takes the
 * whole line down, icons in it too; `minimum` is how far.
 */
function fit(line: HTMLElement, minimum: number) {
  line.style.zoom = '1';
  const { clientWidth, scrollWidth } = line;
  // Both are whole pixels, so one more keeps the last letter in.
  if (scrollWidth > clientWidth) line.style.zoom = String(Math.max(minimum, clientWidth / (scrollWidth + 1)));
}

export function useFitWidth(enabled: boolean, minimum: number): RefObject<ComponentRef<typeof Text> | null> | undefined {
  const ref = useRef<ComponentRef<typeof Text>>(null);
  // The words may have changed with any render.
  useLayoutEffect(() => {
    const line = ref.current as unknown as HTMLElement | null;
    if (!line) return;
    if (enabled) fit(line, minimum);
    else line.style.zoom = '';
  });
  useEffect(() => {
    const line = ref.current as unknown as HTMLElement | null;
    if (!enabled || !line?.parentElement) return;
    const refit = () => fit(line, minimum);
    const room = new ResizeObserver(refit);
    room.observe(line.parentElement);
    // The app's own face is wider or narrower than the one shown before it loads.
    document.fonts.addEventListener('loadingdone', refit);
    return () => {
      room.disconnect();
      document.fonts.removeEventListener('loadingdone', refit);
    };
  }, [enabled, minimum]);
  return ref;
}
