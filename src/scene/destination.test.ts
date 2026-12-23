// @ts-expect-error Bun supplies this module at test runtime.
import { expect, test } from 'bun:test';

import { destinationView } from './destination';
import { toScene } from './projection';

const stop = { id: 'there', label: 'There', lat: 41.69, lon: 44.8 };
const loop = [stop, { ...stop, id: 'last', lat: 41.70 }];

test('a loop shows its declared terminus, falling back to the sequence only for older patterns', () => {
  expect(destinationView('there', loop)?.at).toEqual(toScene(41.69, 44.8));
  expect(destinationView(undefined, loop)?.at).toEqual(toScene(41.70, 44.8));
  expect(destinationView('missing', loop)).toBeNull();
});

test('the two Station Square platforms share a view independent of downloaded stops', () => {
  expect(destinationView('1:3072')).toEqual(destinationView('1:3076'));
  expect(destinationView('1:3072')?.at).toBeTruthy();
  expect(destinationView('1:1838')?.at).not.toEqual(destinationView('1:3072')?.at);
});

test('missing coordinates and stops beyond the illustration leave room for a transport icon', () => {
  expect(destinationView(undefined)).toBeNull();
  expect(destinationView('there', [{ ...stop, lat: undefined }])).toBeNull();
  expect(destinationView('there', [{ ...stop, lat: 0 }])).toBeNull();
});
