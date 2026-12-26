/**
 * Stops and directions TTC names only in Georgian and English, said in Russian. The words TTC repeats have a
 * translation, the names between them are spelled by sound. A name with an English word nobody listed here
 * stays as TTC wrote it: "Чурч" would help no one.
 */

import { metroIn } from './tidy-names';

/** What a name can end with, and what Russian starts it with. */
const KINDS: Record<string, string> = {
  street: 'улица', st: 'улица', str: 'улица', avenue: 'проспект', ave: 'проспект', square: 'площадь', sq: 'площадь',
  rise: 'подъём', highway: 'шоссе', lane: 'переулок', bridge: 'мост', park: 'парк', cemetery: 'кладбище', hill: 'холм',
  settlement: 'посёлок', setl: 'посёлок', stlmt: 'посёлок', vill: 'село', village: 'село', district: 'район',
  market: 'рынок', stadium: 'стадион', center: 'центр', centre: 'центр', hospital: 'больница', turn: 'поворот',
  school: 'школа', church: 'церковь', garden: 'сад', monastery: 'монастырь', theatre: 'театр', block: 'квартал',
};

/** Whole names. TTC's own spelling varies, so both ways are here where it does. */
const NAMES: Record<string, string> = {
  'freedom square': 'площадь Свободы', 'liberty square': 'площадь Свободы',
  'station square': 'Вокзальная площадь', 'station square 1': 'Вокзальная площадь, 1',
  'station square 2': 'Вокзальная площадь, 2', 'square station 2': 'Вокзальная площадь, 2',
  'state university': 'Госуниверситет', 'state university h/b': 'Госуниверситет, высотный корпус',
  'tbilisi state university h/b': 'Госуниверситет, высотный корпус',
  'tbilisi state university': 'Тбилисский госуниверситет', 'agrarian university': 'Аграрный университет',
  'technical university': 'Технический университет', university: 'Университет', airport: 'Аэропорт',
  'airport settlement': 'посёлок Аэропорт', 'turtle lake': 'Черепашье озеро', 'tbilisi sea': 'Тбилисское море',
  'mtatsminda park': 'парк Мтацминда', 'kakheti highway': 'Кахетинское шоссе', 'last rise': 'Последний подъём',
  'railway station': 'Железнодорожный вокзал', 'bus station': 'Автовокзал', kindergarten: 'Детский сад',
  'tbilisi mall': 'Тбилиси Молл', 'lilo mall': 'Лило Молл', 'east point': 'Ист Поинт', 'tbilisi sea plaza': 'Тбилиси Си Плаза',
  'saint barbare district': 'район Святой Барбаре', 'saint barbare ubani': 'район Святой Барбаре',
  'ljubljana st': 'улица Любляны', 'ljubljana street': 'улица Любляны', 'politkovskaya st': 'улица Политковской',
  '300 aragveli': '300 арагвинцев', 'tamar mepe street': 'улица Царицы Тамары', 'queen tamar avenue': 'проспект Царицы Тамары',
};

/** First names whose Russian form differs from the sound, or does not simply get "а" at the end. */
const OF_WHOM: Record<string, string> = {
  akaki: 'Акакия', aleksandre: 'Александра', alexandre: 'Александра', ana: 'Анны', andria: 'Андрии', davit: 'Давида',
  dimitri: 'Дмитрия', ekaterine: 'Екатерины', elene: 'Елены', giorgi: 'Георгия', iakob: 'Якоба', ilia: 'Ильи', irakli: 'Ираклия',
  iona: 'Ионы', ivane: 'Иванэ',
  ketevan: 'Кетеван', luka: 'Луки', mikheil: 'Михаила', petre: 'Петра', pavle: 'Павла', shalva: 'Шалвы', shota: 'Шоты',
  tamar: 'Тамары', tsatsa: 'Цацы', zakaria: 'Закарии',
};

/** English words that would pass for Georgian ones by their letters. */
const ENGLISH = new Set([
  ...Object.keys(KINDS), 'station', 'saint', 'lake', 'sea', 'plaza', 'to', 'of', 'the', 'garage', 'house', 'store', 'line',
  'side', 'gate', 'police', 'institute', 'zone', 'base', 'entrance', 'warehouse', 'hotel', 'museum', 'pharmacy',
]);

const SOUNDS: [string, string][] = [
  ['tch', 'ч'], ['sh', 'ш'], ['ch', 'ч'], ['ts', 'ц'], ['dz', 'дз'], ['zh', 'ж'], ['kh', 'х'], ['gh', 'г'], ['ph', 'п'],
  ['a', 'а'], ['b', 'б'], ['g', 'г'], ['d', 'д'], ['e', 'е'], ['v', 'в'], ['z', 'з'], ['t', 'т'], ['i', 'и'], ['k', 'к'],
  ['l', 'л'], ['m', 'м'], ['n', 'н'], ['o', 'о'], ['p', 'п'], ['r', 'р'], ['s', 'с'], ['u', 'у'], ['q', 'к'],
  ['j', 'дж'], ['h', 'х'],
];

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** A Georgian word by its sound. Null for one that is not Georgian: those have other letters, or two alike in a row. */
function sound(word: string) {
  let rest = word.toLowerCase();
  let spelled = '';
  if (ENGLISH.has(rest) || /(.)\1/.test(rest)) return null;
  while (rest) {
    const found = SOUNDS.find(([latin]) => rest.startsWith(latin));
    if (!found) return null;
    // "Э" is only heard, and written, at the start of a word.
    spelled += found[0] === 'e' && !spelled ? 'э' : found[1];
    rest = rest.slice(found[0].length);
  }
  return capital(spelled.replace(/иа$/, 'ия'));
}

/** The words of a name one by one. Georgian names of places and families end in a vowel, English words mostly do not. */
function spell(words: string[], ofWhom: boolean): string | null {
  const spelled = words.map((word, index) => {
    if (/^([IVX]+|\d+)$/.test(word)) return word;
    const last = index === words.length - 1;
    if (last && !/[aeiou\d]$/i.test(word)) return null;
    if (ofWhom && !last && index === 0) {
      const name = OF_WHOM[word.toLowerCase()];
      if (name) return name;
      const heard = sound(word);
      return heard && /[aeiou]$/i.test(word) ? heard : heard && `${heard}а`;
    }
    const heard = word.split('-').map(part => /^\d+$/.test(part) ? part : sound(part));
    return heard.includes(null) ? null : heard.join('-');
  });
  return !spelled.length || spelled.includes(null) ? null : spelled.join(' ');
}

function place(text: string): string | null {
  const name = text.trim().replace(/\s+/g, ' ');
  const known = NAMES[name.toLowerCase()];
  if (known) return known;

  const station = metroIn(name);
  if (station && !station.before) {
    const named = place(station.station);
    const exit = station.after.match(/^ ?\((lower|upper)(?: exit)?\)$/i);
    if (station.after && !exit) return null;
    return named && `метро «${capital(named)}»${exit ? `, ${exit[1].toLowerCase() === 'lower' ? 'нижний' : 'верхний'} выход` : ''}`;
  }

  const numbered = name.match(/^(.+?),? #\s?(\d+)\s?([a-z]?)$/i);
  if (numbered) {
    const [, before, number, letter] = numbered;
    const named = place(before);
    return named && `${named}, ${number}${letter && (sound(letter)?.toLowerCase() ?? letter)}`;
  }
  const noted = name.match(/^(.+?) ?\((lower|upper)(?: exit)?\)$/i);
  if (noted) {
    const named = place(noted[1]);
    return named && `${named}, ${noted[2].toLowerCase() === 'lower' ? 'нижний' : 'верхний'} выход`;
  }
  const near = name.match(/^(.+?) ?\(([^()]+)\)$/);
  if (near) {
    const [named, where] = [place(near[1]), place(near[2])];
    return named && where && `${named} (${capital(where)})`;
  }
  const block = name.match(/^(?:Block|BL)[- ](\d+)$/i);
  if (block) return `корпус ${block[1]}`;
  const metro = name.match(/^(.+) metro(?: station)?$/i);
  if (metro) {
    const named = place(metro[1]);
    return named && `метро «${capital(named)}»`;
  }
  const quarter = name.match(/^(.+?) (?:M\/D[- ]?(\d+|[IVX]+(?:[-,][IVX]+)*)|([IVX]+(?:-[IVX]+)*) M\/D)$/);
  if (quarter) {
    const named = place(quarter[1]);
    return named && `${named}, ${quarter[2] ?? quarter[3]} мкр.`;
  }

  const words = name.replace(/\./g, '').split(' ');
  const [first, last] = [words[0].toLowerCase(), words[words.length - 1].toLowerCase()];
  if (first === 'village' && words.length > 1) {
    const named = spell(words.slice(1), false);
    return named && `село ${named}`;
  }
  if (KINDS[last] && words.length > 1) {
    const named = spell(words.slice(0, -1), true);
    return named && `${KINDS[last]} ${named}`;
  }
  return spell(words, false);
}

/** The name in Russian, or null when it is better left alone. */
export function russianName(label: string) {
  const ways = label.replace(/\s*✈/, '').split(/\s+-\s+/).map(way => {
    const parts = way.split(/,\s+(?!#)/).map(place);
    return parts.includes(null) ? null : capital(parts.join(', '));
  });
  return ways.includes(null) ? null : ways.join(' – ');
}
