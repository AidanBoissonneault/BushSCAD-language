import { expect, it } from 'vitest';
import type { SketchPrimitive } from '../../src/ast/sketchPrimitives.js';
import {
  compactDimensionPrimitives,
  soleCompactDimensionPrimitive,
} from '../../src/ast/sketchPrimitiveTraversal.js';

it('keeps repeated owners in source order through deep Boolean chains', () => {
  const span = { file: 'test.bscd', line: 1, col: 1, endLine: 1, endCol: 2 };
  const diameter = { kind: 'number', value: 2, span } as const;
  const first = { kind: 'circle', diameter, span } as const;
  const repeated = { ...first };
  let tree: SketchPrimitive = first;
  expect(soleCompactDimensionPrimitive(tree)).toBe(first);
  for (let i = 0; i < 12000; i++) {
    tree = { kind: 'sketchBoolean', op: 'add', left: tree, right: repeated, span };
  }

  const owners = compactDimensionPrimitives(tree);
  expect(owners).toHaveLength(12001);
  expect(owners[0]).toBe(first);
  expect(owners[12000]).toBe(repeated);
  expect(soleCompactDimensionPrimitive(tree)).toBeNull();
});
