import { describe, expect, it } from 'vitest';
import { evalBinaryValue } from '../../src/expressions/eval-binary.js';
import {
  evalErrorMessages,
  evalErrors,
  evalOps,
} from '../core/test-support.js';

describe('expression equality and truthiness', () => {
  it('uses strict equality without empty-value coercion', () => {
    expect(evalBinaryValue('==', [], '', 0)).toBe(false);
    expect(evalBinaryValue('!=', [], '', 0)).toBe(true);
    expect(evalBinaryValue('==', 0, false, 0)).toBe(false);
    expect(evalBinaryValue('==', '1', 1, 0)).toBe(false);
    expect(evalBinaryValue('==', '', false, 0)).toBe(false);
    expect(evalBinaryValue('==', Number.NaN, Number.NaN, 0)).toBe(false);
  });

  it('compares lists by identity instead of structure', () => {
    const values = [1];

    expect(evalBinaryValue('==', [], [], 0)).toBe(false);
    expect(evalBinaryValue('==', [1], [1], 0)).toBe(false);
    expect(evalBinaryValue('==', values, values, 0)).toBe(true);
  });

  it('treats every list as truthy and returns booleans from logical operators', () => {
    expect(evalBinaryValue('&&', [], true, 0)).toBe(true);
    expect(evalBinaryValue('||', [], false, 0)).toBe(true);
    expect(evalBinaryValue('&&', '', true, 0)).toBe(false);
    expect(evalBinaryValue('||', 0, false, 0)).toBe(false);
    expect(evalBinaryValue('&&', Number.NaN, true, 0)).toBe(false);
  });

  it('rejects non-numeric operands for arithmetic, ordering, and negation', () => {
    expect(evalErrorMessages("var sum = '2' + 3;")).toContain(
      "Operator '+' requires numeric operands",
    );
    expect(evalErrorMessages("var ordered = '12' < '3';")).toContain(
      "Operator '<' requires numeric operands",
    );
    expect(evalErrorMessages("var negative = -'5';")).toContain(
      "Unary '-' requires a numeric operand",
    );
  });

  it('rejects non-finite numeric results in geometry dimensions', () => {
    expect(
      evalErrorMessages(
        'base_unit = mm; part p { sketch hole = circle(1 % 0); obj hole = extrude(hole, 1); }',
      ),
    ).toContain('Expected a finite number, got number');
  });
  it('keeps long left-associated formulas grouped through an emitted dimension', () => {
    const terms = Array<string>(12000).fill('1').join(' - ');
    const [op] = evalOps(
      `var result = 24000 - ${terms}; sketch p = circle(result);`,
    );
    expect(op).toMatchObject({
      kind: 'sketch',
      primitive: { kind: 'circle', diameter: 12000 },
    });
  });

  it('retains grouping when a right branch is nested below a long chain', () => {
    const right = '10 - (8 - (6 - 4))';
    const terms = Array<string>(250).fill('1').join(' + ');
    const [op] = evalOps(`sketch p = circle(20 - (${right}) + ${terms});`);
    expect(op).toMatchObject({
      kind: 'sketch',
      primitive: { kind: 'circle', diameter: 266 },
    });
  });

  it('reports both logical operands eagerly while evaluating just the chosen ternary branch', () => {
    const errors = evalErrors(
      "var result = false && ('x' + 2);var empty = true || ('bad' < 4);var good = true ? 3 : ('x' * 2);",
    );
    expect(
      errors.map(({ message, span }) => [message, span.col, span.endCol]),
    ).toEqual([
      ["Operator '+' requires numeric operands", 23, 32],
      ["Operator '<' requires numeric operands", 53, 64],
    ]);
  });

  it('distinguishes left and right grouping and retains runtime division by zero', () => {
    const [op] = evalOps(
      'var width = 72 / (9 / 3); sketch p = rect(width, 72 / 9 / 2 + 1 / 0);',
    );
    expect(op).toMatchObject({
      kind: 'sketch',
      primitive: { kind: 'rect', width: 24, height: 4 },
    });
  });
});
