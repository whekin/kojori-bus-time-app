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

/** The sprites of something that moves or stands on the map. With no snow anywhere, none lies on the roofs of buses. */
export function usePropImage(look: SceneLook, sheet: string) {
  const dry = useSnowLine() === NO_SNOW;
  const worn = !dry ? look : look === 'winter' ? 'day' : look === 'winternight' ? 'evening' : look;
  return PROP_IMAGES[`${worn}-${sheet}`] ?? PROP_IMAGES[`day-${sheet}`];
}
