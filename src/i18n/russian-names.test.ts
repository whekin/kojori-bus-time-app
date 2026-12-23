// @ts-expect-error Bun provides the test module at runtime.
import { expect, test } from 'bun:test';

import { russianName } from './russian-names';

test('streets and squares get their word, people the right case', () => {
  expect(russianName('Shota Rustaveli Avenue')).toBe('Проспект Шоты Руставели');
  expect(russianName('Vakhtang Tediashvili Street #12')).toBe('Улица Вахтанга Тедиашвили, 12');
  expect(russianName('Kojori, Elene Akhvlediani Rise')).toBe('Коджори, подъём Елены Ахвледиани');
  expect(russianName('Besarion Kemularia Street')).toBe('Улица Бесариона Кемулария');
  expect(russianName('Freedom Square')).toBe('Площадь Свободы');
});

test('ends of the lines are told the way TTC shortens them', () => {
  expect(russianName('M/S Didube (Lower Exit)')).toBe('Метро «Дидубе», нижний выход');
  expect(russianName('Gldani VII-VIII  M/D')).toBe('Глдани, VII-VIII мкр.');
  expect(russianName('Varketili-3 IV M/D')).toBe('Варкетили-3, IV мкр.');
  expect(russianName('Nugzar Endeladze Square (Vake)')).toBe('Площадь Нугзара Энделадзе (Ваке)');
  expect(russianName('Kojori - Baratashvili St')).toBe('Коджори – Улица Бараташвили');
});

test('a name with an unknown English word stays as it is', () => {
  for (const name of ['Penitentiary Institution', 'Saint George Church', 'Turn to Okrokana', 'Fire Station', 'City Hall', 'ქ. ბარათაშვილი', '']) {
    expect(russianName(name)).toBeNull();
  }
});
