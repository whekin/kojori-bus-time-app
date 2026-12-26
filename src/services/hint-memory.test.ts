// @ts-expect-error Bun provides the test module at runtime.
import { expect, it, mock } from 'bun:test';

mock.module('@react-native-async-storage/async-storage', () => ({ default: { getItem: async () => null, setItem: async () => {} } }));
const { isRegular, openedOn, readHintMemory, toldOnce } = await import('@/services/hint-memory');

it('tells each thing once', () => {
  const memory = toldOnce(readHintMemory(null), 'back');
  expect(memory.told).toEqual(['back']);
  expect(toldOnce(memory, 'back')).toBe(memory);
});

it('counts days of use, not openings', () => {
  let memory = readHintMemory(null);
  for (const day of ['2026-12-26', '2026-12-26', '2026-12-27']) memory = openedOn(memory, day);
  expect(isRegular(memory)).toBe(false);
  memory = openedOn(memory, '2027-01-09');
  expect(isRegular(memory)).toBe(true);
  expect(openedOn(memory, '2027-01-10')).toBe(memory);
});

it('reads broken storage as nothing told yet', () => {
  expect(readHintMemory('{oops')).toEqual({ told: [], days: [] });
  expect(readHintMemory('{"told":[1,"stop"],"days":"x"}')).toEqual({ told: ['stop'], days: [] });
});
