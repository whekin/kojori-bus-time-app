import type { ResolvedLanguage } from '@/i18n/languages';
import type { StopInfo } from '@/services/ttc';

import { russianName } from './russian-names';
import { LANDMARK_NAMES, OFFICIAL_NAMES } from './stop-name-table';
import { tidyEnglish, tidyGeorgian } from './tidy-names';

/** The rider's own names by stop id, from Settings. */
export type OwnStopNames = Readonly<Record<string, string>>;

const byId = (table: typeof OFFICIAL_NAMES) => new Map(table.flatMap(names => names.ids.map(id => [id, names] as const)));
const OFFICIAL = byId(OFFICIAL_NAMES);
const LANDMARKS = byId(LANDMARK_NAMES);

type StopOrId = Pick<StopInfo, 'id' | 'label'> | string;

const idOf = (stop: StopOrId) => typeof stop === 'string' ? stop : stop.id;

/** What TTC calls a place, said in the language as far as that is known. */
export function placeName(label: string, language: ResolvedLanguage) {
  if (language === 'ru') return russianName(label) ?? tidyEnglish(label);
  return language === 'ka' ? tidyGeorgian(label) : tidyEnglish(label);
}

/** The name on TTC's signs and in its apps. */
export function officialStopName(stop: StopOrId, language: ResolvedLanguage, fallback?: string) {
  const id = idOf(stop);
  const label = typeof stop === 'string' ? fallback : stop.label;
  return OFFICIAL.get(id)?.[language]
    ?? (label ? placeName(label, language) : `Stop #${id.split(':')[1] ?? id}`);
}

/** The name to show: the rider's own, then the landmark there, then TTC's. */
export function localizedStopName(stop: StopOrId, language: ResolvedLanguage, fallback?: string, own?: OwnStopNames) {
  const id = idOf(stop);
  return own?.[id] ?? LANDMARKS.get(id)?.[language] ?? officialStopName(stop, language, fallback);
}

export function localizedStopNames(language: ResolvedLanguage, source: Record<string, string> = {}, own: OwnStopNames = {}) {
  const ids = new Set([...OFFICIAL.keys(), ...Object.keys(source), ...Object.keys(own)]);
  return Object.fromEntries([...ids].map(id => [id, localizedStopName(id, language, source[id], own)]));
}

export const STOP_NAME_LENGTH = 40;

/** Own names with one set, or taken back when it is blank or what the app calls the stop anyway. */
export function renameStop(own: OwnStopNames, stop: StopOrId, name: string, language: ResolvedLanguage): OwnStopNames {
  const id = idOf(stop);
  const { [id]: _previous, ...others } = own;
  const next = name.trim().replace(/\s+/g, ' ').slice(0, STOP_NAME_LENGTH);
  return !next || next === localizedStopName(stop, language) ? others : { ...others, [id]: next };
}

/** Own names as they came from storage, without anything that is not one. */
export function readOwnStopNames(value: unknown): OwnStopNames {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] =>
    typeof entry[1] === 'string' && entry[1].trim() !== ''));
}
