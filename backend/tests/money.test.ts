import { describe, expect, it } from 'vitest';
import { percentOf, rupeesToPaise, sumPaise } from '../src/utils/money';

describe('money utils (integer paise)', () => {
  it('converts rupees to paise without float drift', () => {
    expect(rupeesToPaise(0.1 + 0.2)).toBe(30);
    expect(rupeesToPaise(1299.99)).toBe(129999);
  });
  it('computes basis-point percentages as integers', () => {
    expect(percentOf(100000, 1800)).toBe(18000); // 18% GST of Rs 1000
    expect(percentOf(333, 1000)).toBe(33);
  });
  it('rejects non-integer amounts', () => {
    expect(() => sumPaise([10, 1.5])).toThrow();
  });
});
