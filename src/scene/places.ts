import type { ResolvedLanguage } from '@/i18n/languages';

import { toScene, type ScenePoint } from './projection';

/** `area` names a town or a part of the city, `sight` one thing to look at. */
type PlaceKind = 'area' | 'sight';
export type NamedPlace = ScenePoint & {
  id: string;
  kind: PlaceKind;
  /** Shown while a metre is between this many dp. */
  from: number;
  to: number;
  rank: number;
  names: Record<ResolvedLanguage, string>;
};

type Row = [id: string, kind: PlaceKind, lat: number, lon: number, from: number, to: number, en: string, ka: string, ru: string];

// Names as OpenStreetMap has them, shortened where a sign would be.
const EVERYWHERE = 9;
const ROWS: Row[] = [
  ['tbilisi', 'area', 41.7062, 44.7905, 0, 0.075, 'Tbilisi', 'თბილისი', 'Тбилиси'],
  ['kojori', 'area', 41.6583, 44.7004, 0, 0.3, 'Kojori', 'კოჯორი', 'Коджори'],
  ['kiketi', 'area', 41.6556, 44.6525, 0, 0.3, 'Kiketi', 'კიკეთი', 'Кикети'],
  ['tabakhmela', 'area', 41.6494, 44.7582, 0.05, 0.3, 'Tabakhmela', 'ტაბახმელა', 'Табахмела'],
  ['shindisi', 'area', 41.6657, 44.7659, 0.05, 0.3, 'Shindisi', 'შინდისი', 'Шиндиси'],
  ['tsavkisi', 'area', 41.6673, 44.7463, 0.05, 0.3, 'Tsavkisi', 'წავკისი', 'Цавкиси'],
  ['okrokana', 'area', 41.6874, 44.7706, 0.05, 0.3, 'Okrokana', 'ოქროყანა', 'Окрокана'],
  ['tskneti', 'area', 41.6939, 44.6937, 0.03, 0.3, 'Tskneti', 'წყნეთი', 'Цхнети'],
  ['vake', 'area', 41.7093, 44.7637, 0.05, 0.3, 'Vake', 'ვაკე', 'Ваке'],
  ['saburtalo', 'area', 41.7247, 44.7517, 0.05, 0.3, 'Saburtalo', 'საბურთალო', 'Сабуртало'],
  ['vera', 'area', 41.7058, 44.7828, 0.08, 0.3, 'Vera', 'ვერა', 'Вера'],
  ['sololaki', 'area', 41.6921, 44.7942, 0.08, 0.4, 'Sololaki', 'სოლოლაკი', 'Сололаки'],
  ['mtatsminda-park', 'sight', 41.6943, 44.7832, 0.1, EVERYWHERE, 'Mtatsminda Park', 'მთაწმინდის პარკი', 'Парк Мтацминда'],
  ['liberty', 'sight', 41.6926, 44.8015, 0.1, EVERYWHERE, 'Liberty Square', 'თავისუფლების მოედანი', 'Площадь Свободы'],
  ['justice', 'sight', 41.6981, 44.8066, 0.14, EVERYWHERE, 'Public Service Hall', 'იუსტიციის სახლი', 'Дом Юстиции'],
  ['narikala', 'sight', 41.687, 44.8087, 0.14, EVERYWHERE, 'Narikala', 'ნარიყალა', 'Нарикала'],
  ['mother', 'sight', 41.6872, 44.8042, 0.2, EVERYWHERE, 'Mother of Kartli', 'ქართლის დედა', 'Мать Картли'],
  ['peace', 'sight', 41.6921, 44.8086, 0.2, EVERYWHERE, 'Bridge of Peace', 'მშვიდობის ხიდი', 'Мост Мира'],
  ['sameba', 'sight', 41.6966, 44.8165, 0.14, EVERYWHERE, 'Holy Trinity Cathedral', 'სამების ტაძარი', 'Цминда Самеба'],
  ['turtle-lake', 'sight', 41.7, 44.7545, 0.08, EVERYWHERE, 'Turtle Lake', 'კუს ტბა', 'Черепашье озеро'],
  ['lost-hut', 'sight', 41.6867, 44.7387, 0.14, EVERYWHERE, 'Lost Hut', 'დაკარგული ქოხი', 'Lost Hut'],
  ['udzo', 'sight', 41.6726, 44.7001, 0.1, EVERYWHERE, 'Udzo Monastery', 'უძოს მონასტერი', 'Монастырь Удзо'],
  ['azeula', 'sight', 41.6393, 44.6921, 0.07, EVERYWHERE, 'Azeula Fortress', 'აზეულას ციხე', 'Крепость Азеула'],
  ['bioli', 'sight', 41.6655, 44.7189, 0.14, EVERYWHERE, 'Bioli', 'ბიოლი', 'Биоли'],
  ['kiketi-farm', 'sight', 41.6424, 44.6437, 0.1, EVERYWHERE, 'Kiketi Farm', 'Kiketi Farm', 'Kiketi Farm'],
];

/** Names on the illustrated map, most useful first. */
export const PLACES: NamedPlace[] = ROWS.flatMap(([id, kind, lat, lon, from, to, en, ka, ru], index) => {
  const at = toScene(lat, lon);
  return at ? [{ id, kind, ...at, from, to, rank: index + 1, names: { en, ka, ru } }] : [];
});
