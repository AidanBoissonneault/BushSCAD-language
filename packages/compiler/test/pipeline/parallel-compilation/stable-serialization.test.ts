import { describe, expect, it } from 'vitest';
import {
  stableDigest,
  stableStringify,
} from '../../../src/pipeline/parallel-compilation/stable-serialization.js';

describe('canonical graph JSON', () => {
  it('orders nested records independently of insertion order and keeps arrays in source order', () => {
    const left = {
      z: [{ b: 1, a: 2 }, false, true],
      a: { second: '\u2603', first: 'line\n"slash\\' },
    };
    const right = {
      a: { first: 'line\n"slash\\', second: '\u2603' },
      z: [{ a: 2, b: 1 }, false, true],
    };
    for (const indent of [0, 2])
      expect(stableStringify(left, indent)).toBe(
        JSON.stringify(right, null, indent),
      );
    expect(stableDigest(left)).toBe(stableDigest(right));
    expect(left.z).toEqual([{ b: 1, a: 2 }, false, true]);
  });

  it('keeps numeric keys in JSON order and treats prototype names as data', () => {
    const record = JSON.parse(
      '{"10":true,"2":false,"constructor":"own","__proto__":{"b":2,"a":1}}',
    );
    const text = stableStringify(record);
    expect(text).toBe(
      '{"2":false,"10":true,"__proto__":{"a":1,"b":2},"constructor":"own"}',
    );
    expect(Object.getPrototypeOf(record)).toBe(Object.prototype);
  });

  it('uses native escaping and null placeholders for sparse or unavailable array values', () => {
    const values: unknown[] = Array(2);
    values.push(undefined, NaN, Infinity, -0, 'hello\n"\\');
    expect(stableStringify({ missing: undefined, values })).toBe(
      JSON.stringify({ values }),
    );
  });
});
