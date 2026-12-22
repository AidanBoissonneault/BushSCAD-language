import { describe, expect, it } from 'vitest';
import type { CompileError } from '@bushscad/ir';
import { stringifyCliResult } from '../../src/dto/json.js';
import { deepAssertion } from '../fixtures/deep-assertion.js';

describe('stringifyCliResult', () => {
  it('preserves the wire bytes of deep formulas, shared leaves and sparse arrays', () => {
    const terms = 12_000;
    const { left } = deepAssertion(terms);
    const values = [0, undefined, false, Infinity, '\n"\\'];
    values.length++;
    const metadata = {
      omitted: undefined,
      values,
      projected: { toJSON: (key: string) => ({ key }) },
      label: 'quote"',
    };
    const actual = stringifyCliResult({ ok: true, left, metadata });
    const leaf = JSON.stringify(deepAssertion(0).left);
    const expected =
      '{"ok":true,"left":' +
      '{"kind":"binary","op":"+","left":'.repeat(terms) +
      leaf +
      ',"right":{"kind":"literal","value":1}}'.repeat(terms) +
      ',"metadata":' +
      JSON.stringify(metadata) +
      '}';
    expect(actual).toBe(expected);
  });

  it('still rejects non-JSON input', () => {
    const circular: { ok: true; self?: object } = { ok: true };
    circular.self = circular;
    expect(() => stringifyCliResult(circular)).toThrow(TypeError);
    expect(() => stringifyCliResult({ ok: true, number: 1n })).toThrow(
      TypeError,
    );
  });

  it('serializes Error-backed compile error messages', () => {
    const error = new Error('Unknown object for rotate') as Error &
      CompileError;
    error.span = { file: 'model.bscd', line: 40, col: 5 };

    expect(
      JSON.parse(
        stringifyCliResult({
          ok: false,
          errors: [error],
        }),
      ),
    ).toMatchObject({
      ok: false,
      errors: [
        {
          message: 'Unknown object for rotate',
          span: { file: 'model.bscd', line: 40, col: 5 },
        },
      ],
    });
  });
});
