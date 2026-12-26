import type { ResolvedLanguage } from '@/i18n/languages';

import { toScene, type ScenePoint } from './projection';

/** `area` names a town or a part of the city, `sight` one thing to look at. */
type PlaceKind = 'area' | 'sight';
export type NamedPlace = ScenePoint & {
  id: string;
  kind: PlaceKind;
  lat: number;
  lon: number;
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
  ['gldani', 'area', 41.8018, 44.8221, 0.02, 0.3, 'Gldani', 'გლდანი', 'Глдани'],
  ['varketili', 'area', 41.7001, 44.873, 0.02, 0.3, 'Varketili', 'ვარკეთილი', 'Варкетили'],
  ['didi-dighomi', 'area', 41.7884, 44.7528, 0.02, 0.3, 'Didi Dighomi', 'დიდი დიღომი', 'Диди Дигоми'],
  ['lilo', 'area', 41.709, 44.9838, 0.02, 0.3, 'Lilo', 'ლილო', 'Лило'],
  ['mtskheta', 'area', 41.8463, 44.7196, 0.02, 0.3, 'Mtskheta', 'მცხეთა', 'Мцхета'],
  ['samgori', 'area', 41.683, 44.8547, 0.05, 0.3, 'Samgori', 'სამგორი', 'Самгори'],
  ['isani', 'area', 41.6881, 44.8369, 0.05, 0.3, 'Isani', 'ისანი', 'Исани'],
  ['didube', 'area', 41.7388, 44.7818, 0.05, 0.3, 'Didube', 'დიდუბე', 'Дидубе'],
  ['nadzaladevi', 'area', 41.7311, 44.809, 0.05, 0.3, 'Nadzaladevi', 'ნაძალადევი', 'Надзаладеви'],
  ['avlabari', 'area', 41.6933, 44.8179, 0.05, 0.3, 'Avlabari', 'ავლაბარი', 'Авлабари'],
  ['dighomi-massive', 'area', 41.7627, 44.7749, 0.05, 0.3, 'Dighomi Massive', 'დიღმის მასივი', 'Дигомский массив'],
  ['mukhiani', 'area', 41.7867, 44.8408, 0.05, 0.3, 'Mukhiani', 'მუხიანი', 'Мухиани'],
  ['temka', 'area', 41.7583, 44.8525, 0.05, 0.3, 'Temka', 'თემქა', 'Темка'],
  ['vazisubani', 'area', 41.704, 44.8494, 0.05, 0.3, 'Vazisubani', 'ვაზისუბანი', 'Вазисубани'],
  ['ponichala', 'area', 41.6407, 44.9078, 0.04, 0.3, 'Ponichala', 'ფონიჭალა', 'Поничала'],
  ['orkhevi', 'area', 41.694, 44.9249, 0.04, 0.3, 'Orkhevi', 'ორხევი', 'Орхеви'],
  ['avchala', 'area', 41.8171, 44.7912, 0.04, 0.3, 'Avchala', 'ავჭალა', 'Авчала'],
  ['nutsubidze', 'area', 41.7307, 44.7256, 0.05, 0.3, 'Nutsubidze Plateau', 'ნუცუბიძის პლატო', 'Плато Нуцубидзе'],
  ['vashlijvari', 'area', 41.7554, 44.7664, 0.05, 0.3, 'Vashlijvari', 'ვაშლიჯვარი', 'Вашлиджвари'],
  ['dighomi', 'area', 41.7839, 44.7306, 0.05, 0.3, 'Dighomi', 'დიღომი', 'Дигоми'],
  ['sanzona', 'area', 41.766, 44.7926, 0.05, 0.3, 'Sanzona', 'სანზონა', 'Санзона'],
  ['chughureti', 'area', 41.7109, 44.8007, 0.05, 0.3, 'Chughureti', 'ჩუღურეთი', 'Чугурети'],
  ['ortachala', 'area', 41.6803, 44.8262, 0.05, 0.3, 'Ortachala', 'ორთაჭალა', 'Ортачала'],
  ['krtsanisi', 'area', 41.6731, 44.8172, 0.05, 0.3, 'Krtsanisi', 'კრწანისი', 'Крцаниси'],
  ['bagebi', 'area', 41.7082, 44.7311, 0.05, 0.3, 'Bagebi', 'ბაგები', 'Багеби'],
  ['zahesi', 'area', 41.8278, 44.7627, 0.05, 0.3, 'Zahesi', 'ზაჰესი', 'Загэс'],
  ['betania', 'area', 41.6783, 44.6347, 0.05, 0.3, 'Betania', 'ბეთანია', 'Бетания'],
  ['tabakhmela', 'area', 41.6494, 44.7582, 0.05, 0.3, 'Tabakhmela', 'ტაბახმელა', 'Табахмела'],
  ['shindisi', 'area', 41.6657, 44.7659, 0.05, 0.3, 'Shindisi', 'შინდისი', 'Шиндиси'],
  ['tsavkisi', 'area', 41.6673, 44.7463, 0.05, 0.3, 'Tsavkisi', 'წავკისი', 'Цавкиси'],
  ['okrokana', 'area', 41.6874, 44.7706, 0.05, 0.3, 'Okrokana', 'ოქროყანა', 'Окрокана'],
  ['tskneti', 'area', 41.6939, 44.6937, 0.02, 0.3, 'Tskneti', 'წყნეთი', 'Цхнети'],
  ['vake', 'area', 41.7093, 44.7637, 0.02, 0.3, 'Vake', 'ვაკე', 'Ваке'],
  ['saburtalo', 'area', 41.7247, 44.7517, 0.02, 0.3, 'Saburtalo', 'საბურთალო', 'Сабуртало'],
  ['vera', 'area', 41.7058, 44.7828, 0.08, 0.3, 'Vera', 'ვერა', 'Вера'],
  ['sololaki', 'area', 41.6921, 44.7942, 0.08, 0.4, 'Sololaki', 'სოლოლაკი', 'Сололаки'],
  ['mtatsminda-park', 'sight', 41.6943, 44.7832, 0.1, EVERYWHERE, 'Mtatsminda Park', 'მთაწმინდის პარკი', 'Парк Мтацминда'],
  ['tv-tower', 'sight', 41.6954, 44.78496, 0.35, EVERYWHERE, 'TV Tower', 'ანძა', 'Телебашня'],
  ['funicular', 'sight', 41.6945, 44.78656, 0.35, EVERYWHERE, 'Funicular', 'ფუნიკულიორი', 'Фуникулёр'],
  ['flower-market', 'sight', 41.6967, 44.80307, 0.25, EVERYWHERE, 'Flower Market', 'ყვავილების ბაზარი', 'Цветочный рынок'],
  ['fountain', 'sight', 41.6629, 44.70665, 0.25, EVERYWHERE, 'Fountain Square', 'შადრევნის მოედანი', 'Площадь с фонтаном'],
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
  ['tbilisi-sea', 'sight', 41.743, 44.8545, 0.02, EVERYWHERE, 'Tbilisi Sea', 'თბილისის ზღვა', 'Тбилисское море'],
  ['airport', 'sight', 41.6729, 44.9578, 0.02, EVERYWHERE, 'Tbilisi Airport', 'თბილისის აეროპორტი', 'Аэропорт Тбилиси'],
  ['lisi', 'sight', 41.7433, 44.7343, 0.05, EVERYWHERE, 'Lisi Lake', 'ლისის ტბა', 'Озеро Лиси'],
  ['chronicle', 'sight', 41.7698, 44.809, 0.07, EVERYWHERE, 'Chronicle of Georgia', 'საქართველოს მატიანე', 'Летопись Грузии'],
  ['jvari', 'sight', 41.8376, 44.7336, 0.05, EVERYWHERE, 'Jvari Monastery', 'ჯვრის მონასტერი', 'Монастырь Джвари'],
  ['svetitskhoveli', 'sight', 41.8415, 44.7209, 0.1, EVERYWHERE, 'Svetitskhoveli', 'სვეტიცხოველი', 'Светицховели'],
  ['station', 'sight', 41.7206, 44.7996, 0.1, EVERYWHERE, 'Central Station', 'ცენტრალური სადგური', 'Центральный вокзал'],
  ['dinamo', 'sight', 41.7219, 44.7897, 0.1, EVERYWHERE, 'Dinamo Arena', 'დინამო არენა', 'Динамо Арена'],
  ['vake-park', 'sight', 41.7086, 44.749, 0.1, EVERYWHERE, 'Vake Park', 'ვაკის პარკი', 'Парк Ваке'],
  ['zoo', 'sight', 41.7122, 44.7781, 0.14, EVERYWHERE, 'Zoo', 'ზოოპარკი', 'Зоопарк'],
  ['opera', 'sight', 41.7005, 44.7963, 0.14, EVERYWHERE, 'Opera', 'ოპერა', 'Опера'],
  ['parliament', 'sight', 41.6961, 44.798, 0.14, EVERYWHERE, 'Parliament', 'პარლამენტი', 'Парламент'],
  ['botanical-garden', 'sight', 41.6845, 44.8035, 0.1, EVERYWHERE, 'Botanical Garden', 'ბოტანიკური ბაღი', 'Ботанический сад'],
  ['expo', 'sight', 41.7402, 44.7783, 0.14, EVERYWHERE, 'Expo Georgia', 'ექსპოჯორჯია', 'Экспо Джорджия'],
  ['tbilisi-mall', 'sight', 41.8158, 44.7724, 0.1, EVERYWHERE, 'Tbilisi Mall', 'თბილისი მოლი', 'Тбилиси Молл'],
  ['east-point', 'sight', 41.6888, 44.8972, 0.1, EVERYWHERE, 'East Point', 'ისთ ფოინთი', 'Ист Поинт'],
  ['kumisi-lake', 'sight', 41.586, 44.8409, 0.05, EVERYWHERE, 'Kumisi Lake', 'კუმისის ტბა', 'Озеро Кумиси'],
];

/** Names on the illustrated map, most useful first. */
export const PLACES: NamedPlace[] = ROWS.flatMap(([id, kind, lat, lon, from, to, en, ka, ru], index) => {
  const at = toScene(lat, lon);
  return at ? [{ id, kind, lat, lon, ...at, from, to, rank: index + 1, names: { en, ka, ru } }] : [];
});
