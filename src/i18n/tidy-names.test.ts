// @ts-expect-error Bun provides the test module at runtime.
import { expect, test } from 'bun:test';

import { placeName } from './stop-names';

test('a metro station is called the same however TTC writes it', () => {
  for (const name of ['M/S "Isani"', 'M/S Isani', '"Isani" M/S', 'Isani M/S', 'Metro Station Isani']) {
    expect(placeName(name, 'en')).toBe('Isani Metro');
    expect(placeName(name, 'ru')).toBe('Метро «Исани»');
  }
  expect(placeName('M/S Station Square 1', 'en')).toBe('Station Square Metro 1');
  expect(placeName('M/S Techinacal University', 'en')).toBe('Technical University Metro');
  expect(placeName('M/S Didube (Upper Exit)', 'en')).toBe('Didube Metro (Upper Exit)');
  expect(placeName('M/S Didube (Upper Exit)', 'ru')).toBe('Метро «Дидубе», верхний выход');
  expect(placeName('მ/ს "რუსთაველი"', 'ka')).toBe('მეტრო რუსთაველი');
  expect(placeName('მ/ს დიდუბე (ზედა)', 'ka')).toBe('მეტრო დიდუბე (ზედა)');
});

test('both ends of a line are tidied', () => {
  expect(placeName('Iberi St - M/S Sarajishvili', 'en')).toBe('Iberi St – Sarajishvili Metro');
  expect(placeName('M/S Rustaveli - Mtatsminda Park', 'ru')).toBe('Метро «Руставели» – Парк Мтацминда');
});

test('other names stay as they are', () => {
  for (const name of ['Residential Complex "Shatili"', 'Kvareli Street (Metromsheni)', 'Kojori, Vazha-Pshavela St #56']) {
    expect(placeName(name, 'en')).toBe(name);
  }
  expect(placeName('Airport ✈', 'en')).toBe('Airport');
  expect(placeName('State University H/B', 'en')).toBe('State University');
});
