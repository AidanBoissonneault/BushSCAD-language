import type { IRPrimitive } from '@bushscad/ir';
import { describe, expect, it } from 'vitest';
import { recordSketchComponentMembers } from '../../src/sketch/eval-sketch-component-members.js';

describe('selectable sketch component paths', () => {
  it('retains scope order across nested aliases, placements and repeated labels', () => {
    const members = new Set(['earlier.top', 'outer.inner.right']);
    recordSketchComponentMembers(
      {
        kind: 'sketchAlias',
        name: 'outer',
        primitive: {
          kind: 'sketchBoolean',
          op: 'subtract',
          left: {
            kind: 'sketchAt',
            x: 2,
            y: 3,
            primitive: {
              kind: 'sketchAlias',
              name: 'inner',
              primitive: {
                kind: 'rect',
                width: 6,
                height: 2,
                sideNames: { right: 'rail', top: 'lip' },
              },
            },
          },
          right: {
            kind: 'profile',
            segments: [
              { kind: 'line', name: 'edge', from: [0, 1], to: [0, 0] },
              { kind: 'line', name: 'edge', from: [0, 0], to: [1, 0] },
            ],
          },
        },
      },
      members,
    );
    expect([...members]).toEqual([
      'earlier.top',
      'outer.inner.right',
      'outer.inner.bottom',
      'outer.inner.top',
      'outer.inner.left',
      'outer.inner.rail',
      'outer.inner.lip',
      'outer.edge',
    ]);
  });

  it('visits deep left branches without leaking an alias to its siblings', () => {
    const rect: IRPrimitive = { kind: 'rect', width: 1, height: 2 };
    let primitive: IRPrimitive = {
      kind: 'sketchAlias',
      name: 'root',
      primitive: rect,
    };
    for (let index = 0; index < 12000; index++) {
      primitive = {
        kind: 'sketchBoolean',
        op: 'add',
        left: primitive,
        right: rect,
      };
    }
    const members = new Set<string>();
    recordSketchComponentMembers(primitive, members);
    expect([...members]).toEqual([
      'root.bottom',
      'root.right',
      'root.top',
      'root.left',
    ]);
  });
});
