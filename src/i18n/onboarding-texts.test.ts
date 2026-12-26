// @ts-nocheck
import { expect, test } from 'bun:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { onboardingText, onboardingTexts } from './onboarding-texts';

const places = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort().join();

test('every text is there in all three languages with the same places to fill', () => {
  for (const [key, all] of Object.entries(onboardingTexts)) {
    expect({ key, count: all.filter(text => text.trim()).length }).toEqual({ key, count: 3 });
    expect({ key, places: all.map(places) }).toEqual({ key, places: Array(3).fill(places(all[0])) });
  }
  expect(onboardingText('lineCount', 'en', { n: 1 })).toBe('1 line');
  expect(onboardingText('lineCount', 'ru', { n: 1 })).toBe('Маршрутов: 1');
});

test('every text is used', () => {
  const read = (dir: string): string => readdirSync(dir).map(entry => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return read(path);
    return /\.tsx?$/.test(path) && !/onboarding-texts/.test(path) ? readFileSync(path, 'utf8') : '';
  }).join('\n');
  const source = read('src');
  expect(Object.keys(onboardingTexts).filter(key => !source.includes(`'${key}'`))).toEqual([]);
});
