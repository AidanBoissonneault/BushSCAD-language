import type { IRPrimitive } from '@bushscad/ir';
import { describe, expect, it } from 'vitest';
import { clonePrimitive } from '../../src/geometry/eval-primitive-clone.js';
import { evalOps } from '../core/test-support.js';

describe('copies of evaluated sketches', () => {
  it('copies each occurrence of a shared operand without changing the source', () => {
    const profile: IRPrimitive = {
      kind: 'profile',
      placementOrigin: [1, 2],
      segments: [{ kind: 'line', name: 'run', from: [0, 0], to: [1, 1] }],
    };
    const branch: IRPrimitive = {
      kind: 'sketchAlias',
      name: 'outline',
      primitive: profile,
    };
    const root: IRPrimitive = {
      kind: 'sketchBoolean',
      op: 'subtract',
      left: branch,
      right: branch,
    };
    const copy = clonePrimitive(root);
    expect(copy).toEqual(root);
    if (
      copy.kind !== 'sketchBoolean' ||
      copy.left.kind !== 'sketchAlias' ||
      copy.right.kind !== 'sketchAlias' ||
      copy.left.primitive.kind !== 'profile'
    ) {
      throw new Error('Expected the copied Boolean profile');
    }
    const left = copy.left.primitive;
    expect(copy.left).not.toBe(copy.right);
    expect(left).not.toBe(copy.right.primitive);
    expect(left.placementOrigin).not.toBe(profile.placementOrigin);
    expect(left.segments[0]).not.toBe(profile.segments[0]);
    left.segments[0].name = 'other';
    expect(copy.right.primitive).toEqual(profile);
    expect(profile.segments[0].name).toBe('run');
  });

  it('keeps deeply nested references and construction leaves independent', () => {
    const terms = Array<string>(12000).fill('rect(3, 2)');
    const ops = evalOps(`sketch source_shape = ${terms.join(' + ')};
sketch copied = source_shape;
sketch guides = construction(source_shape);`);
    const leaves = ops.map((op) => {
      if (op.kind !== 'sketch') throw new Error('Expected a sketch');
      let node = op.primitive;
      let count = 1;
      while (node.kind === 'sketchBoolean') {
        node = node.left;
        count++;
      }
      expect(count).toBe(terms.length);
      return node;
    });
    expect(leaves[0]).toEqual({ kind: 'rect', width: 3, height: 2 });
    expect(leaves[1]).not.toBe(leaves[0]);
    expect(leaves[1]).toEqual(leaves[0]);
    expect(leaves[2]).toEqual({ kind: 'profile', segments: [] });
  });

  it('marks only construction segments inside an alias and placement', () => {
    const [original, construction] = evalOps(`
sketch linework = path(line((0, 0), (10, 0))) as axis_line;
sketch guides = construction(linework at (1, 2));`);
    expect(original).not.toHaveProperty(
      'primitive.primitive.segments.0.construction',
      true,
    );
    expect(construction).toMatchObject({
      primitive: {
        kind: 'sketchAt',
        x: 1,
        y: 2,
        primitive: {
          kind: 'sketchAlias',
          name: 'axis_line',
          primitive: { kind: 'profile', segments: [{ construction: true }] },
        },
      },
    });
  });
});
