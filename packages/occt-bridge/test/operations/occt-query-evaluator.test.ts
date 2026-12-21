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
    let released = 0;
    const oc = {
      GProp_GProps_1: class {
        Mass() {
          return 2;
        }
        delete() {
          released++;
        }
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
    expect(released).toBe(4);
    expect(measured).toEqual(['broken', 'base', 'lid.top', 'lid']);
  });
});

describe('native query lifetimes', () => {
  it('shares successful scalar reads through aliases and starts over on the next build', () => {
    const shared = {};
    const shapes = new Map([
      ['base', shared],
      ['alias', shared],
    ]);
    let volume = 0;
    const calls: string[] = [];
    const oc = {
      GProp_GProps_1: class {
        value = 0;
        Mass() {
          return this.value;
        }
        delete() {}
      },
      BRepGProp: {
        VolumeProperties_1(_shape: unknown, props: { value: number }) {
          calls.push('volume');
          if (calls.length === 1) throw new Error('retry');
          props.value = volume;
        },
        SurfaceProperties_1(_shape: unknown, props: { value: number }) {
          calls.push('area');
          props.value = 2;
        },
      },
    };
    const checks = program(
      assertion(query('volume', 'base'), '>', literal(1)),
      assertion(query('volume', 'alias'), '>', literal(1)),
      assertion(query('volume', 'base.top'), '>', literal(1)),
      assertion(query('face_area', 'alias'), '!=', literal(2)),
    );
    const evaluator = new OcctQueryEvaluator(oc);
    expect(
      evaluator.validateAssertions(checks, shapes).map((r) => r.passed),
    ).toEqual([true, false, false, false]);
    volume = 5;
    expect(
      evaluator.validateAssertions(checks, shapes).map((r) => r.passed),
    ).toEqual([true, true, true, false]);
    expect(calls).toEqual(['volume', 'volume', 'area', 'volume', 'area']);
  });

  it('releases every distance workspace, including failed and incomplete solves', () => {
    const released: string[] = [];
    const oc = {
      Extrema_ExtFlag: {},
      Extrema_ExtAlgo: {},
      BRepExtrema_DistShapeShape_2: class {
        constructor(private first: string) {}
        IsDone() {
          return this.first !== 'unfinished';
        }
        Value() {
          if (this.first === 'broken') throw new Error('no value');
          return 3;
        }
        delete() {
          released.push(this.first);
        }
      },
    };
    const shapes = new Map(
      ['unfinished', 'broken', 'base', 'lid'].map((name) => [name, name]),
    );
    const formulas = program(
      assertion(query('distance', 'unfinished', 'lid'), '<', literal(0)),
      assertion(query('clearance', 'broken', 'lid'), '<', literal(0)),
      assertion(query('distance', 'base', 'lid'), '<', literal(0)),
      assertion(query('clearance', 'base', 'lid'), '<', literal(0)),
      assertion(query('distance', 'lid', 'base'), '<', literal(0)),
      assertion(query('distance', 'unfinished', 'lid'), '<', literal(0)),
      assertion(query('distance', 'base.top', 'lid'), '<', literal(0)),
    );
    const results = new OcctQueryEvaluator(oc).validateAssertions(
      formulas,
      shapes,
    );
    expect(results.map((r) => r.passed)).toEqual([
      true,
      true,
      false,
      false,
      false,
      true,
      true,
    ]);
    expect(released).toEqual([
      'unfinished',
      'broken',
      'base',
      'lid',
      'unfinished',
    ]);
  });

  it('keeps the smallest separated pair and releases faces even after partial traversal', () => {
    const released: number[] = [];
    const distances = [0, 0.0001, 3, null, 5, 4, 0, 0.0001, 3, 2, 5, 4];
    let scans = 0,
      solves = 0;
    const oc = {
      TopAbs_ShapeEnum: {},
      Extrema_ExtFlag: {},
      Extrema_ExtAlgo: {},
      TopExp_Explorer_2: class {
        private index = 0;
        constructor(private shape: string) {}
        More() {
          return this.index < 4;
        }
        Current() {
          const id = this.index;
          return { delete: () => released.push(id) };
        }
        Next() {
          this.index++;
          if (this.shape === 'broken') throw new Error('invalid face');
        }
        delete() {
          scans++;
        }
      },
      BRepExtrema_DistShapeShape_2: class {
        IsDone() {
          return true;
        }
        Value() {
          const distance = distances[solves];
          if (distance === null) throw new Error('unavailable');
          return distance;
        }
        delete() {
          solves++;
        }
      },
    };
    const shapes = new Map([
      ['base', 'base'],
      ['broken', 'broken'],
    ]);
    const formulas = program(
      assertion(query('wall_thickness', 'base'), '!=', literal(3)),
      assertion(query('wall_thickness', 'base'), '!=', literal(2)),
      assertion(query('wall_thickness', 'base'), '!=', literal(2)),
      assertion(query('wall_thickness', 'broken'), '<', literal(0)),
    );
    const results = new OcctQueryEvaluator(oc).validateAssertions(
      formulas,
      shapes,
    );
    expect(results.map((r) => r.passed)).toEqual([false, false, false, true]);
    expect(released).toEqual([0, 1, 2, 3, 0, 1, 2, 3, 0]);
    expect(scans).toBe(3);
    expect(solves).toBe(12);
  });
});
