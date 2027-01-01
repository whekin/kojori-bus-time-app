// @ts-expect-error Bun provides the test module at runtime.
import { describe, expect, test } from 'bun:test';

import { fitApart, labelStart } from './bar-labels';

describe('what is written at the marks of a bar', () => {
  test('stands in the middle of its mark and stays inside', () => {
    expect(labelStart(150, 60, 300)).toBe(120);
    expect(labelStart(10, 60, 300)).toBe(0);
    expect(labelStart(295, 60, 300)).toBe(240);
  });

  test('both ends of a window have their own label only with air between them', () => {
    expect(fitApart([50, 90], [30, 30], 300)).toBe(true);
    expect(fitApart([50, 87], [30, 30], 300)).toBe(false);
  });

  test('a label pushed in from the edge comes closer to the other one', () => {
    // 40 between the marks would do, were the first label not moved by 10.
    expect(fitApart([5, 45], [30, 30], 300)).toBe(false);
    expect(fitApart([5, 55], [30, 30], 300)).toBe(true);
  });
});
