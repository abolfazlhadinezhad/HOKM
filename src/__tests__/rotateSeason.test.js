const { parseDurationDays } = require('../../scripts/rotateSeason');

describe('season:rotate command', () => {
  test('defaults to a 90-day season', () => {
    expect(parseDurationDays([])).toBe(90);
  });

  test('accepts an explicit positive duration', () => {
    expect(parseDurationDays(['--duration-days', '30'])).toBe(30);
  });

  test('rejects invalid durations', () => {
    expect(() => parseDurationDays(['--duration-days', '0'])).toThrow();
    expect(() => parseDurationDays(['--duration-days', 'not-a-number'])).toThrow();
  });
});
