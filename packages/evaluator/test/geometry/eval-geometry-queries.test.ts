import type { ASTSourceSpan, Expr, IRAssert } from '@bushscad/ir';
import { describe, expect, it, vi } from 'vitest';
import type { EvalCtx } from '../../src/core/eval-types.js';
import {
  buildIRAssert,
  evalGeometryQuery,
  tryEvalAssertCondition,
} from '../../src/geometry/eval-geometry-queries.js';

const span: ASTSourceSpan = {
  file: 'test.bscd',
  line: 1,
  col: 1,
  endLine: 1,
  endCol: 1,
};

/** Use different source and emitted names to detect missed reference resolution. */
function testCtx(): EvalCtx {
  return {
    names: new Map([['cube', 'cube_1']]),
    values: new Map([['limit', 10]]),
    tags: new Map(),
    partsSnapshot: new Map(),
    faceMetrics: new Map([
      [
        'cube_1.top',
        {
          width: 4,
          height: 5,
          area: 20,
          normal: 'z',
          center: { faceRef: 'cube_1.top.center' },
        },
      ],
    ]),
    solidMetrics: new Map([['cube_1', { width: 2, height: 3, depth: 4 }]]),
    errors: [],
    fitDecls: new Map(),
  } as unknown as EvalCtx;
}

describe('geometry query evaluation', () => {
  it('evaluates face area and solid volume from compile-time metrics', () => {
    const ctx = testCtx();

    expect(evalGeometryQuery('face_area', [faceRef('cube', 'top')], ctx)).toBe(
      20,
    );
    expect(evalGeometryQuery('volume', [identifier('cube')], ctx)).toBe(24);
  });

  it('leaves OCCT-only queries deferred', () => {
    const ctx = testCtx();

    expect(evalGeometryQuery('distance', [identifier('cube')], ctx)).toBeNull();
    expect(
      tryEvalAssertCondition(
        binary(call('distance', [identifier('cube')]), '>', number(1)),
        ctx,
      ),
    ).toBeNull();
  });

  it('evaluates deterministic assert expressions', () => {
    const ctx = testCtx();

    expect(
      tryEvalAssertCondition(
        binary(call('volume', [identifier('cube')]), '>', identifier('limit')),
        ctx,
      ),
    ).toBe(true);
  });

  it('evaluates a deeply grouped right branch and defers the whole chain for an unknown measurement', () => {
    const ctx = testCtx();
    let total: Expr = identifier('limit');
    for (let index = 0; index < 12000; index++) {
      total = binary(number(1), '+', total);
    }
    expect(
      tryEvalAssertCondition(binary(total, '==', number(12010)), ctx),
    ).toBe(true);
    ctx.values.delete('limit');
    expect(
      tryEvalAssertCondition(binary(total, '==', number(12010)), ctx),
    ).toBeNull();
  });

  it('keeps preflight units, zero division and unknown truthiness separate from runtime recovery', () => {
    const ctx = testCtx();
    const unit: Expr = { kind: 'unit', unit: 'cm', value: number(2), span };
    expect(tryEvalAssertCondition(binary(unit, '==', number(2)), ctx)).toBe(
      true,
    );
    expect(
      tryEvalAssertCondition(binary(number(1), '/', number(0)), ctx),
    ).toBeNull();
    expect(
      tryEvalAssertCondition(
        binary(number(0), '&&', identifier('missing')),
        ctx,
      ),
    ).toBeNull();
    expect(
      tryEvalAssertCondition(
        { kind: 'unary', op: '!', operand: identifier('missing'), span },
        ctx,
      ),
    ).toBeNull();
    ctx.values.set('flag', false);
    expect(
      tryEvalAssertCondition(binary(number(5), '+', identifier('flag')), ctx),
    ).toBeNull();
    expect(
      tryEvalAssertCondition(binary(number(0), '==', identifier('flag')), ctx),
    ).toBe(false);
  });

  it('keeps units and grouping in deeply nested deferred arithmetic', () => {
    const ctx = testCtx();
    let total: Expr = call('volume', [identifier('cube')]);
    const step: Expr = {
      kind: 'unit',
      value: identifier('limit'),
      unit: 'cm',
      span,
    };
    for (let i = 0; i < 12000; i++) total = binary(step, '-', total);
    const result = buildIRAssert(
      {
        kind: 'assert',
        condition: binary(number(0), '<', total),
        message: null,
        severity: 'error',
        span,
      },
      ctx,
    );
    let expr = result?.right;
    let depth = 0;
    while (
      expr?.kind === 'binary' &&
      expr.op === '-' &&
      expr.left.kind === 'literal' &&
      expr.left.value === 10
    ) {
      expr = expr.right;
      depth++;
    }
    expect(depth).toBe(12000);
    expect(expr).toEqual({ kind: 'query', fn: 'volume', args: ['cube_1'] });
  });

  it('skips unsupported operators and still resolves later operands and arguments in order', () => {
    const ctx = testCtx();
    const lookups = vi.spyOn(ctx.names, 'get');
    const skipped = binary(
      call('volume', [identifier('hidden')]),
      '%',
      number(2),
    );
    const invalid = call('clearance', [number(1), identifier('cube')]);
    const result = buildIRAssert(
      {
        kind: 'assert',
        condition: binary(
          binary(skipped, '+', invalid),
          '>',
          call('volume', [identifier('lid')]),
        ),
        message: null,
        severity: 'error',
        span,
      },
      ctx,
    );
    expect(result).toBeNull();
    expect(lookups.mock.calls).toEqual([['cube'], ['lid']]);
  });

  it('builds deferred IR assert query expressions', () => {
    const ctx = testCtx();
    const result = buildIRAssert(
      {
        kind: 'assert',
        condition: binary(
          call('clearance', [identifier('cube'), faceRef('cube', 'top')]),
          '>=',
          number(0.2),
        ),
        severity: 'warning',
        message: 'too close',
        span,
      },
      ctx,
    );

    expect(result).toMatchObject({
      kind: 'assert',
      op: '>=',
      severity: 'warning',
      message: 'too close',
    } satisfies Partial<IRAssert>);
    expect(result?.left).toEqual({
      kind: 'query',
      fn: 'clearance',
      args: ['cube_1', 'cube_1.top'],
    });
    expect(result?.right).toEqual({ kind: 'literal', value: 0.2 });
  });
});

function number(value: number): Expr {
  return { kind: 'number', value, span };
}

function identifier(name: string): Expr {
  return { kind: 'identifier', name, span };
}

function call(name: string, args: Expr[]): Expr {
  return { kind: 'call', name, args, namedArgs: [], span };
}

function binary(
  left: Expr,
  op: Extract<Expr, { kind: 'binary' }>['op'],
  right: Expr,
): Expr {
  return { kind: 'binary', left, op, right, span };
}

function faceRef(root: string, face: string): Expr {
  return {
    kind: 'faceRef',
    chain: [
      { kind: 'name', value: root, span },
      { kind: 'name', value: face, span },
    ],
    span,
  };
}
