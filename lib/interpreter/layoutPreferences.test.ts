import { describe, expect, it } from 'vitest';

import { clampNumber, parseStoredNumber } from './layoutPreferences';

describe('interpreter layout preferences', () => {
  it('clamps values inside an inclusive range', () => {
    expect(clampNumber(120, 280, 560)).toBe(280);
    expect(clampNumber(360, 280, 560)).toBe(360);
    expect(clampNumber(900, 280, 560)).toBe(560);
  });

  it('falls back when stored values are missing or invalid', () => {
    expect(parseStoredNumber(null, 360, 280, 560)).toBe(360);
    expect(parseStoredNumber('wide', 360, 280, 560)).toBe(360);
    expect(parseStoredNumber('Infinity', 360, 280, 560)).toBe(360);
  });

  it('parses and clamps numeric stored values', () => {
    expect(parseStoredNumber('300', 360, 280, 560)).toBe(300);
    expect(parseStoredNumber('200', 360, 280, 560)).toBe(280);
    expect(parseStoredNumber('800', 360, 280, 560)).toBe(560);
  });
});
