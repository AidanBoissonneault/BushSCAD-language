import {
  buildCompilationGraph,
  compilationGraphToJson,
} from '../../../src/index.js';
import { compile } from '../test-support.js';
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

  it('lowers a 12000-term sketch to the same canonical recipe and graph bytes', () => {
    const n = 12000;
    const source =
      'sketch p=' + Array<string>(n).fill('rect(4,5)').join(' + ') + ';';
    const compiled = compile(source);
    if (!compiled.ok) throw new Error(compiled.errors[0]?.message);
    const { graph, diagnostics } = buildCompilationGraph(compiled.program, {
      entrypoint: 'formula.bscd',
    });
    expect(diagnostics).toEqual([]);
    const recipe = graph.nodes.find((node) => node.kind === 'recipe');
    const rect = '{"height":5,"kind":"rect","width":4}';
    const expected =
      '{"baseUnitMm":1,"kind":"sketch","primitive":' +
      '{"kind":"sketchBoolean","left":'.repeat(n - 1) +
      rect +
      (',"op":"add","right":' + rect + '}').repeat(n - 1) +
      ',"schema":1,"surfaceBound":null,"workplane":"XY"}';
    expect(recipe?.recipeCanonical).toBe(expected);
    expect(recipe?.recipeDigest).toBe(stableDigest(expected));
    expect(compilationGraphToJson(graph)).toContain(JSON.stringify(expected));
  });

  it('distinguishes shared references from cycles below the native stack limit', () => {
    const leaf = { z: 'line\n"\\', a: 1 };
    const values = [leaf, leaf, undefined, NaN];
    const item = { extra: undefined, values, '10': 'ten', '2': 'two' };
    let root: unknown = item;
    for (let i = 0; i < 12000; i++) root = [root];
    expect(stableStringify(root)).toBe(
      '['.repeat(12000) + stableStringify(item) + ']'.repeat(12000),
    );
    const cyclic: unknown[] = [];
    cyclic.push(cyclic);
    expect(() => stableStringify(cyclic)).toThrow(RangeError);
  });
});
