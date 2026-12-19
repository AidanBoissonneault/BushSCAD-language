import { describe, expect, it } from 'vitest';
import { parse } from '../../src/core/parser.js';
import { parseOk } from '../fixtures/parse.js';

describe('transform argument binding', () => {
  it('skips a named middle axis when filling positional slots', () => {
    expect(
      parseOk('transform(base,translate(y:2,1,3));').statements[0],
    ).toMatchObject({
      operation: {
        kind: 'translate',
        x: { value: 1 },
        y: { value: 2 },
        z: { value: 3 },
      },
    });
  });

  it('keeps the original bindings and reports nested conflicts first', () => {
    const result = parse(
      'transform(object:base,op:rotate(axis:z,45 around x),target:other);',
      'test.bscd',
    );
    expect(result.errors).toMatchObject([
      {
        message: "rotate() got duplicate argument 'around'",
        span: { col: 50, endCol: 51 },
      },
      {
        message: "transform() got duplicate argument 'target'",
        span: { col: 53, endCol: 59 },
      },
    ]);
    expect(result.ast.statements[0]).toMatchObject({
      target: 'base',
      operation: { kind: 'rotate', around: 'z', angle: { value: 45 } },
    });
  });

  it('highlights the entire extra expression after a named factor', () => {
    const result = parse('transform(base,scale(factor:2,3+4));', 'test.bscd');
    expect(result.errors).toMatchObject([
      {
        message: "scale() got duplicate argument 'factor'",
        span: { col: 31, endCol: 34 },
      },
    ]);
    expect(result.ast.statements[0]).toMatchObject({
      operation: { kind: 'scale', factor: { value: 2 } },
    });
  });
});
