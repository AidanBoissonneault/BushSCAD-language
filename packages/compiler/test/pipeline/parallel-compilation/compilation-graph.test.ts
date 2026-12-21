import type {
  CompilationGraph,
  IRAssert,
  IRAssertExpr,
  IROp,
  IRProgram,
} from '@bushscad/ir';
import { describe, expect, it } from 'vitest';
import {
  buildCompilationGraph,
  compilationGraphToDot,
  compilationGraphToJson,
  compilationGraphToTree,
} from '../../../src/index.js';
import { compile } from '../test-support.js';

/** A lowering test should fail on a compiler error before inspecting graph details. */
function build(source: string, entrypoint = 'graph-test.bscd') {
  const compiled = compile(source);
  expect(compiled.ok).toBe(true);
  if (!compiled.ok) throw new Error(compiled.errors[0]?.message);
  const result = buildCompilationGraph(compiled.program, { entrypoint });
  expect(result.diagnostics).toEqual([]);
  return result.graph;
}

/** Select only semantic operations so shared recipe nodes do not double the count. */
function recipeDigestsFor(
  graph: CompilationGraph,
  operationKind: IROp['kind'],
): string[] {
  return graph.nodes
    .filter((node) => node.operationKind === operationKind)
    .map((node) => node.recipeDigest)
    .filter((digest): digest is string => digest !== undefined);
}

describe('parallel compilation graph lowering', () => {
  it('interns identical geometry recipes while retaining semantic instances', () => {
    const graph = build(`
part repeated {
  sketch circle_a = circle(20);
  sketch circle_b = circle(20);
  sketch circle_c = circle(22);
  obj block_a = cube([40, 40, 60]);
  obj block_b = cube([40, 40, 60]);
  obj block_c = cube([41, 40, 60]);
}
`);

    const circleDigests = recipeDigestsFor(graph, 'sketch');
    const cuboidDigests = recipeDigestsFor(graph, 'solidPrimitive');
    expect(new Set(circleDigests)).toHaveLength(2);
    expect(new Set(cuboidDigests)).toHaveLength(2);
    expect(circleDigests[0]).toBe(circleDigests[1]);
    expect(cuboidDigests[0]).toBe(cuboidDigests[1]);

    const sharedRecipes = graph.nodes.filter(
      (node) => node.kind === 'recipe' && node.semanticConsumerIds.length === 2,
    );
    expect(sharedRecipes).toHaveLength(2);
    expect(
      graph.nodes.filter((node) => node.operationKind === 'sketch'),
    ).toHaveLength(3);
    expect(
      graph.nodes.filter(
        (node) =>
          node.kind === 'instance' && node.operationKind === 'solidPrimitive',
      ),
    ).toHaveLength(3);
  });

  it('includes workplane and content-addressed assets in recipe identity', () => {
    const xy = build('sketch profile = circle(20);', 'xy.bscd');
    const yz = build('workplane = YZ; sketch profile = circle(20);', 'yz.bscd');
    expect(recipeDigestsFor(xy, 'sketch')[0]).not.toBe(
      recipeDigestsFor(yz, 'sketch')[0],
    );

    const span = { file: 'assets.bscd', line: 1, col: 1 };
    const program: IRProgram = {
      baseUnitMm: 1,
      parts: [],
      ops: [
        {
          kind: 'importShape',
          name: 'a',
          fsPath: 'a.step',
          format: 'step',
          span,
        },
        {
          kind: 'importShape',
          name: 'b',
          fsPath: 'b.step',
          format: 'step',
          span,
        },
        {
          kind: 'importShape',
          name: 'c',
          fsPath: 'c.step',
          format: 'step',
          span,
        },
      ],
    };
    const assets = buildCompilationGraph(program, {
      entrypoint: span.file,
      assetDigests: {
        'a.step': 'same',
        'b.step': 'same',
        'c.step': 'different',
      },
    });
    expect(assets.ok).toBe(true);
    expect(new Set(recipeDigestsFor(assets.graph, 'importShape'))).toHaveLength(
      2,
    );
  });

  it('uses the latest recipe in the current part and keeps the name fallback for missing inputs', () => {
    const span = { file: 'scopes.bscd', line: 1, col: 1 };
    const sketch = (diameter: number): IROp => ({
      kind: 'sketch',
      name: 'p',
      primitive: { kind: 'circle', diameter },
      placement: null,
      span,
    });
    const solid = (name: string): IROp => ({
      kind: 'extrude',
      objName: name,
      sketchName: 'p',
      depth: 2,
      symmetric: false,
      wrap: false,
      from: null,
      span,
    });
    const result = buildCompilationGraph(
      {
        baseUnitMm: 1,
        parts: ['a', 'aa'],
        ops: [
          { kind: 'part', name: 'a', color: null, span },
          sketch(2),
          solid('first'),
          sketch(4),
          solid('second'),
          { kind: 'part', name: 'aa', color: null, span },
          solid('early'),
          sketch(2),
          solid('late'),
        ],
      },
      { entrypoint: span.file },
    );
    const [first, second, early, late] = recipeDigestsFor(
      result.graph,
      'extrude',
    );
    expect(new Set([first, second, early])).toHaveLength(3);
    expect(late).toBe(first);
    const fallback = result.graph.nodes.find(
      (n) => n.kind === 'recipe' && n.recipeDigest === early,
    );
    expect(JSON.parse(fallback!.recipeCanonical!).sketch).toBe('entity:p');
  });

  it('emits deterministic, immutable, and redacted diagnostics views', () => {
    const source = `
part repeated {
  sketch a = circle(20);
  sketch b = circle(20);
}
`;
    const first = build(source);
    const second = build(source);
    expect(compilationGraphToJson(first)).toBe(compilationGraphToJson(second));
    expect(compilationGraphToTree(first)).toContain('[shared]');
    expect(compilationGraphToDot(first)).toContain('recipe:');
    expect(compilationGraphToDot(first)).not.toContain('"primitive"');
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first.nodes)).toBe(true);
    expect(first.nodes.every(Object.isFrozen)).toBe(true);
  });

  it('records the same explicit placement dependency used by classic execution', () => {
    const graph = build(`
part housing {
  obj body = cube([40, 40, 10]);
}
part cap {
  obj mounted = cube([20, 20, 2], @housing.top.center);
}
`);
    expect(graph.partDependencies).toEqual([
      { partName: 'housing', dependsOn: [] },
      { partName: 'cap', dependsOn: ['housing'] },
    ]);
  });

  it('finds geometry in long deferred formulas without rescanning named inputs', () => {
    const graph = build(
      'obj base = cube(5); assert(wall_thickness(base)' +
        ' + 1'.repeat(12000) +
        ' > 0);',
    );
    expect(
      graph.nodes.find((n) => n.operationKind === 'assert')?.continuation,
    ).toBe(true);
  });

  it('distinguishes anonymous queries from literal-only trees without owners', () => {
    const span = { file: 'formulas.bscd', line: 1, col: 1 };
    const one: IRAssertExpr = { kind: 'literal', value: 1 };
    let expr: IRAssertExpr = { kind: 'query', fn: 'clearance', args: [] };
    for (let i = 0; i < 12000; i++)
      expr = { kind: 'binary', op: '-', left: one, right: expr };
    const common: IRAssert = {
      kind: 'assert',
      left: one,
      op: '==',
      right: one,
      severity: 'error',
      message: null,
      span,
    };
    const result = buildCompilationGraph(
      { parts: [], baseUnitMm: 1, ops: [common, { ...common, right: expr }] },
      { entrypoint: span.file },
    );
    expect(result.diagnostics).toEqual([]);
    expect(
      result.graph.nodes
        .filter((n) => n.operationKind === 'assert')
        .map((n) => n.continuation),
    ).toEqual([false, true]);
  });

  it('marks continuations from concrete geometry needs rather than broad kinds', () => {
    const graph = build(`
part transforms {
  obj first = cuboid([10, 10, 10]);
  obj second = cuboid([10, 10, 10]);
  transform(first, translate(x: 20));
  fuse(first, second);
}
`);
    const concrete = graph.nodes.filter(
      (node) =>
        node.kind === 'operation' &&
        ['transform', 'fuse'].includes(node.operationKind ?? ''),
    );
    expect(
      concrete.map((node) => [node.operationKind, node.continuation]),
    ).toEqual([
      ['transform', false],
      ['fuse', false],
    ]);
  });
});
