// @ts-expect-error Bun provides the test module at runtime.
import { describe, expect, it } from 'bun:test';

import { formatDate } from './dates';

const sunday = new Date(Date.UTC(2026, 11, 13, 4, 7));

describe('formatDate in Georgian', () => {
  it('writes the month and year as CLDR does', () => {
    expect(formatDate(sunday, 'ka', { month: 'long', year: 'numeric', timeZone: 'UTC' })).toBe('დეკემბერი, 2026');
  });

  it('writes weekday, day and short month', () => {
    expect(formatDate(sunday, 'ka', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })).toBe('კვი, 13 დეკ.');
    expect(formatDate(sunday, 'ka', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })).toBe(
      'კვირა, 13 დეკემბერი, 2026',
    );
  });

  it('adds the time on a 24-hour clock', () => {
    expect(formatDate(sunday, 'ka', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })).toBe(
      '13 დეკ., 04:07',
    );
  });

  it('names a weekday alone, Monday first in the calendar header', () => {
    expect(formatDate(new Date(Date.UTC(2026, 0, 5)), 'ka', { weekday: 'short', timeZone: 'UTC' })).toBe('ორშ');
  });

  it('leaves other languages to Intl', () => {
    expect(formatDate(sunday, 'en', { month: 'long', year: 'numeric', timeZone: 'UTC' })).toBe('December 2026');
  });
});
