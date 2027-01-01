import { readyKojoriTrips } from '@/transit/legacy';

import { demoLanguage } from './session';
import { keep } from './storage';

/** The storage of a rider who has the ready Kojori trips and was told every hint, so that nobody is welcomed, asked or offered anything. */
const { toKojori, toTbilisi } = readyKojoriTrips('toTbilisi');
export const language = demoLanguage(window.location.search, navigator.languages ?? [navigator.language]);
// The theme of the website and of its pictures, without the snow that comes and goes with the season.
keep('@kojori_settings_v2', { language, colorSource: 'hillside', themeMode: 'system', winterMap: 'off', launchBehavior: 'remember', shareUsageCount: false });
keep('@kojori_favorites_v1', { version: 2, favorites: [toKojori, toTbilisi], selectedId: toTbilisi.id });
keep('@gzaap_hints_v1', { told: ['back', 'stop', 'usual', 'widget', 'follow', 'news', 'install'], days: [] });
