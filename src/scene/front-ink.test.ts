// @ts-nocheck
import { describe, expect, it, mock } from 'bun:test';

// Of 16 × 16 cells only one has something in it: the fifth from the left in the third row.
const cells = new Uint8Array(32);
cells[(2 * 16 + 4) >> 3] = 1 << ((2 * 16 + 4) & 7);
mock.module('./front-ink.json', () => ({ default: { '5_3_4': Buffer.from(cells).toString('base64') } }));
const { standsBefore } = await import('./front-ink');
const { tileSpan } = await import('./tiles');

const span = tileSpan(5);
const tile = { key: '5_3_4', level: 5, column: 3, row: 4 };
const at = (x, y) => ({ x: (3 + x / 16) * span, y: (4 + y / 16) * span });
const route = (...points) => ({ road: { x: points.map(({ x }) => x), y: points.map(({ y }) => y) }, link: [], stops: [] });

describe('places in front of a line', () => {
  it('finds one that a line passes behind', () => {
    expect(standsBefore(tile, [route(at(0, 2.5), at(16, 2.5))])).toBe(true);
    expect(standsBefore(tile, [{ road: null, link: [at(4.5, 0), at(4.5, 9)], stops: [] }])).toBe(true);
    expect(standsBefore(tile, [{ road: null, link: [], stops: [at(4.5, 2.5)] }])).toBe(true);
  });

  it('leaves out a tile whose line stays clear of it', () => {
    expect(standsBefore(tile, [route(at(0, 10), at(16, 10)), route(at(9, 0), at(9, 16))])).toBe(false);
    expect(standsBefore({ ...tile, key: '5_9_9' }, [route(at(0, 2.5), at(16, 2.5))])).toBe(false);
    expect(standsBefore(tile, [])).toBe(false);
  });
});
