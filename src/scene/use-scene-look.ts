import { useResolvedAppThemeMode } from '@/hooks/use-app-colors';
import { useSettings } from '@/hooks/use-settings';

import { PROP_IMAGES } from './props.generated';
import { sceneLookFor } from './scene-look';
import { isWinter } from './season';
import { NO_SNOW, type SceneLook } from './tiles';

/** Whether the illustrated map is in winter: the rider's choice, or the time of year. */
export function useWinterMap() {
  return isWinter(useSettings().settings.winterMap, new Date());
}

/** How the illustrated map looks now. */
export function useSceneLook() {
  const mode = useResolvedAppThemeMode();
  return sceneLookFor(mode, useWinterMap());
}

/** How high the snow starts on the winter map. */
export function useSnowLine() {
  return useSettings().settings.snowLine;
}

/** What the map looks like in fact: with no snow anywhere, its winter is a summer. */
export function useWornLook(look: SceneLook): SceneLook {
  const dry = useSnowLine() === NO_SNOW;
  return !dry ? look : look === 'winter' ? 'day' : look === 'winternight' ? 'evening' : look;
}

/** The sprites of something that moves or stands on the map. With no snow anywhere, none lies on the roofs of buses. */
export function usePropImage(look: SceneLook, sheet: string) {
  const worn = useWornLook(look);
  return PROP_IMAGES[`${worn}-${sheet}`] ?? PROP_IMAGES[`day-${sheet}`];
}
