import type { IRAssert, IRAssertExpr, IRProgram } from '@bushscad/ir';
import { describe, expect, it } from 'vitest';
import { OcctQueryEvaluator } from '../../src/operations/occt-query-evaluator.js';

const span = { file: 'check.bscd', line: 3, col: 1 };

function literal(value: number): IRAssertExpr {
  return { kind: 'literal', value };
}

function query(fn: string, ...args: string[]): IRAssertExpr {
  return { kind: 'query', fn, args };
}

function binary(
  left: IRAssertExpr,
  op: Extract<IRAssertExpr, { kind: 'binary' }>['op'],
  right: IRAssertExpr,
): IRAssertExpr {
  return { kind: 'binary', op, left, right };
}

function assertion(
  left: IRAssertExpr,
  op: IRAssert['op'],
  right: IRAssertExpr,
): IRAssert {
  return {
    kind: 'assert',
    left,
    op,
    right,
    severity: 'error',
    message: null,
    span,
  };
}

function program(...ops: IRAssert[]): IRProgram {
  return { ops, parts: [], baseUnitMm: 1 };
}

describe('deferred validation', () => {
  it('preserves subtraction and division order through deep left and right branches', () => {
    let left = literal(12006);
    let right = literal(3);
    for (let i = 0; i < 12000; i++) {
      left = binary(left, '-', literal(1));
      right = binary(literal(21), '/', right);
    }
    const formulas = program(
      assertion(left, '==', binary(right, '*', literal(2))),
      assertion(right, '!=', literal(3)),
    );
    const results = new OcctQueryEvaluator({}).validateAssertions(
      formulas,
      new Map(),
    );
    expect(results.map((r) => r.passed)).toEqual([true, false]);
  });

  it('keeps known failures, messages and warnings beside unavailable measurements', () => {
    const formulas = program(
      assertion(literal(3), '>=', literal(3)),
      { ...assertion(literal(3), '<', literal(2)), severity: 'warning' },
      { ...assertion(literal(2), '<=', literal(1)), message: 'tight' },
      assertion(binary(literal(1), '/', literal(0)), '<', literal(0)),
      assertion(query('volume', 'missing'), '>', literal(0)),
      assertion(literal(1), '==', literal(0)),
    );
    expect(
      new OcctQueryEvaluator({}).validateAssertions(formulas, new Map()),
    ).toEqual([
      { passed: true, severity: 'error', message: 'Assertion failed', span },
      {
        passed: false,
        severity: 'warning',
        message: 'Assertion warning',
        span,
      },
      { passed: false, severity: 'error', message: 'tight', span },
      { passed: true, severity: 'error', message: 'Assertion failed', span },
      { passed: true, severity: 'error', message: 'Assertion failed', span },
      { passed: false, severity: 'error', message: 'Assertion failed', span },
    ]);
  });

  it('measures both siblings and both sides in order after a native failure', () => {
    const measured: string[] = [];
    const oc = {
      GProp_GProps_1: class {
        Mass() {
          return 2;
        }
        delete() {}
      },
      BRepGProp: {
        VolumeProperties_1(name: string) {
          measured.push(name);
          if (name === 'broken') throw new Error('invalid shape');
        },
        SurfaceProperties_1(name: string) {
          measured.push(name);
        },
      },
    };
    const shapes = new Map(
      ['broken', 'base', 'lid', 'lid.top'].map((name) => [name, name]),
    );
    const formulas = program(
      assertion(
        binary(query('volume', 'broken'), '+', query('face_area', 'base.side')),
        '<',
        query('face_area', 'lid.top'),
      ),
      assertion(query('volume', 'lid'), '>', literal(2)),
    );
    const results = new OcctQueryEvaluator(oc).validateAssertions(
      formulas,
      shapes,
    );
    expect(results.map((r) => r.passed)).toEqual([true, false]);
    expect(measured).toEqual(['broken', 'base', 'lid.top', 'lid']);
  });
});
