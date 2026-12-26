// @ts-expect-error Bun provides the test module at runtime.
import { expect, it } from 'bun:test';

import { qrCode } from './qr';

const draw = (rows: boolean[][]) => rows.map(row => row.map(dark => dark ? '#' : '.').join('')).join('\n');

// Codes of this encoder were read back by Apple's Vision, which the iPhone camera uses: versions 4, 6, 8 and 10.
it('draws the corners, the edges and the same squares as when it was checked', () => {
  const rows = qrCode('https://gzaap.whekin.dev/app/#trip=815.R97505*0:01')!;
  expect(rows).toHaveLength(33);
  for (const [x, y] of [[0, 0], [26, 0], [0, 26]] as const) {
    expect(draw(rows.slice(y, y + 7).map(row => row.slice(x, x + 7)))).toBe('#######\n#.....#\n#.###.#\n#.###.#\n#.###.#\n#.....#\n#######');
  }
  const seen = [...draw(rows)].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 0);
  expect(seen).toBe(1387618101);
});

it('has no code for a text that would be too dense to scan', () => {
  expect(qrCode('x'.repeat(213))).toHaveLength(57);
  expect(qrCode('x'.repeat(214))).toBeNull();
});
