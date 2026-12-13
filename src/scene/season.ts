import { NO_SNOW, SNOW_EVERYWHERE, type SnowLine } from './tiles';
import { SNOW_INSIDE, SNOW_LINES } from './tiles.generated';

/** When the map is in winter: around New Year, always or never. */
export type WinterMap = 'auto' | 'on' | 'off';
export const DEFAULT_WINTER_MAP: WinterMap = 'auto';
export const DEFAULT_SNOW_LINE: SnowLine = SNOW_INSIDE;
/** Every place the snow can start, from all of Tbilisi to nowhere. */
export const SNOW_STEPS: readonly SnowLine[] = [SNOW_EVERYWHERE, ...SNOW_LINES, NO_SNOW];

export const isWinterMap = (value: unknown): value is WinterMap => value === 'auto' || value === 'on' || value === 'off';
export const isSnowLine = (value: unknown): value is SnowLine => SNOW_STEPS.includes(value as SnowLine);

/** The map has New Year lights on it, so by itself it is in winter only while the streets have them: 15 December to 31 January. */
export function isWinter(choice: WinterMap, now: Date) {
  if (choice !== 'auto') return choice === 'on';
  const month = now.getMonth();
  return month === 0 || (month === 11 && now.getDate() >= 15);
}
