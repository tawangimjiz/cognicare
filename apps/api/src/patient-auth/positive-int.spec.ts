import { positiveInt } from './positive-int';

describe('positiveInt', () => {
  it('accepts positive integers', () => {
    expect(positiveInt('7', 10)).toBe(7);
  });

  it.each([undefined, '', 'abc', '0', '-5', '2.5', 'Infinity'])('falls back for %p', (raw) => {
    expect(positiveInt(raw, 10)).toBe(10);
  });
});
