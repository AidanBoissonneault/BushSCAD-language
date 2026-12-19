import type { Expr } from '@bushscad/ir';
import { describe, expect, it } from 'vitest';
import {
  autoDistribution,
  autoFixedTermsIn,
} from '../../src/core/eval-auto-fixed-terms.js';

const span = { file: 'slots.bscd', line: 1, col: 1, endLine: 1, endCol: 5 };
const first: Expr = { kind: 'auto', span };
const second: Expr = { kind: 'auto', span };
const offset: Expr = { kind: 'number', value: 3, span };
const binary = (left: Expr, op: '+' | '-', right: Expr): Expr => ({
  kind: 'binary',
  left,
  op,
  right,
  span,
});

describe('auto offsets', () => {
  it('keeps outer offsets first and charges a shared term once per parent face', () => {
    const expression = binary(
      binary(binary(first, '+', offset), '+', second),
      '-',
      offset,
    );
    const [a, b] = autoFixedTermsIn(expression);
    expect(a?.node).toBe(first);
    expect(b?.node).toBe(second);
    expect(a?.fixed.map((term) => term.sign)).toEqual([-1, 1]);
    expect(b?.fixed).toHaveLength(1);
    expect(a?.fixed[0]).toBe(b?.fixed[0]);
    const { count, terms } = autoDistribution(expression);
    expect(count).toBe(2);
    expect([...terms].map((term) => term.sign)).toEqual([-1, 1]);
  });

  it('accepts an offset before addition but excludes the minuend before subtraction', () => {
    expect(autoFixedTermsIn(binary(offset, '+', first))[0]?.fixed).toEqual([
      { expr: offset, sign: 1 },
    ]);
    expect(autoFixedTermsIn(binary(offset, '-', first))[0]?.fixed).toEqual([]);
  });
});
