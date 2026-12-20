import type { IRFillet, IRSketch, IRExtrude } from '@bushscad/ir';
import { describe, expect, it } from 'vitest';
import { buildInteractionProvenance } from '../../src/metadata/eval-interaction-provenance.js';
import { evalOk } from '../core/test-support.js';

const SOURCE = `
base_unit = mm;
part first {
  sketch profile = rect(20, 10);
  obj body = extrude(profile, 4);
  fillet(@body.[top, bottom].edges, 0.5);
}
part second {
  sketch profile = circle(5);
  obj body = extrude(profile, 4);
}
`;

const IRREGULAR_SPACING_SOURCE = `part   chassis {
  sketch    profile = rect(20, 10);
  obj      body = extrude(profile, 4);
}`;

const OFFSET_POINT_SOURCE = `
base_unit = mm;
part point_reference {
  sketch profile = rect(20, 10);
  obj body = extrude(profile, 4);
  obj pin = cylinder(2, d: 1, @body.top.center(x: 3));
}
`;

describe('evaluated interaction provenance', () => {
  it('distinguishes identical local names by owner and links selector effects', () => {
    const snapshot = evalOk(SOURCE).program.interaction;
    expect(snapshot).toBeDefined();
    const bodies = snapshot!.entities.filter(
      (entity) => entity.kind === 'object' && entity.name === 'body',
    );
    expect(bodies).toHaveLength(2);
    expect(new Set(bodies.map((entity) => entity.id)).size).toBe(2);
    expect(new Set(bodies.map((entity) => entity.ownerId)).size).toBe(2);
    expect(bodies.map((entity) => entity.declarationSpan.col)).toEqual([3, 3]);
    expect(
      snapshot!.effects.find((effect) => effect.kind === 'extrude')?.span.col,
    ).toBeGreaterThan(3);

    const edge = snapshot!.entities.find(
      (entity) => entity.kind === 'edge' && entity.name === 'body.top.edges',
    );
    expect(edge?.ownerId).toBe(bodies[0]?.id);
    expect(edge?.selectorKind).toBe('face-edges');
    expect(
      snapshot!.references.some((reference) =>
        reference.targetIds.includes(edge!.id),
      ),
    ).toBe(true);
    expect(snapshot!.references).toHaveLength(1);
    expect(snapshot!.references[0]?.targetIds).toHaveLength(2);
    expect(bodies[0]?.effectIds.length).toBeGreaterThan(1);
  });

  it('finds a global part until a local output shadows it, even after changing parts', () => {
    const file = 'parts.bscd';
    const span = { file, line: 1, col: 1, endLine: 1, endCol: 20 };
    const { entities, effects } = buildInteractionProvenance(file, [
      { kind: 'part', name: 'base', color: null, span },
      { kind: 'part', name: 'holder', color: null, span },
      {
        kind: 'fuse',
        targets: ['base'],
        span: { ...span, line: 2, endLine: 2 },
      },
      { kind: 'part', name: 'base', color: null, span },
      {
        kind: 'fuse',
        targets: ['base'],
        span: { ...span, line: 3, endLine: 3 },
      },
      { kind: 'part', name: 'holder', color: null, span },
      {
        kind: 'fuse',
        targets: ['base'],
        span: { ...span, line: 4, endLine: 4 },
      },
    ]);
    const [base, holder, localHolder, localBase] = entities;
    expect(entities).toHaveLength(4);
    expect(localHolder.ownerId).toBe(holder.id);
    expect(localBase.ownerId).toBe(base.id);
    expect(effects.map((effect) => effect.inputEntityIds)).toEqual([
      [base.id],
      [base.id],
      [localHolder.id],
    ]);
    expect(effects.map((effect) => effect.outputEntityIds)).toEqual([
      [localHolder.id],
      [localBase.id],
      [localHolder.id],
    ]);
  });

  it('recompiles unchanged source with identical IDs and ordering', () => {
    const first = evalOk(SOURCE).program.interaction;
    const second = evalOk(SOURCE).program.interaction;
    expect(second?.entities.map((entity) => entity.id)).toEqual(
      first?.entities.map((entity) => entity.id),
    );
    expect(second?.effects.map((effect) => effect.id)).toEqual(
      first?.effects.map((effect) => effect.id),
    );
  });

  it('retains exact authored name spans independently of statement spacing', () => {
    const entities = evalOk(IRREGULAR_SPACING_SOURCE).program.interaction!
      .entities;
    expect(
      entities
        .filter((entity) =>
          ['chassis', 'profile', 'body'].includes(entity.name),
        )
        .map((entity) => ({ name: entity.name, linkSpan: entity.linkSpan })),
    ).toEqual([
      {
        name: 'chassis',
        linkSpan: {
          file: 'test.bscd',
          line: 1,
          col: 8,
          endLine: 1,
          endCol: 15,
        },
      },
      {
        name: 'profile',
        linkSpan: {
          file: 'test.bscd',
          line: 2,
          col: 13,
          endLine: 2,
          endCol: 20,
        },
      },
      {
        name: 'body',
        linkSpan: {
          file: 'test.bscd',
          line: 3,
          col: 12,
          endLine: 3,
          endCol: 16,
        },
      },
    ]);
  });

  it('preserves called face centers as point interaction entities', () => {
    const snapshot = evalOk(OFFSET_POINT_SOURCE).program.interaction!;
    const point = snapshot.entities.find(
      (entity) =>
        entity.kind === 'point' && entity.name.includes('body.top.center'),
    );

    expect(point).toBeDefined();
    expect(point?.placement).toMatchObject({
      faceRef: 'body.top.center',
      offsetX: 3,
    });
    expect(
      snapshot.references.some((reference) =>
        reference.targetIds.includes(point!.id),
      ),
    ).toBe(true);
  });

  it('keeps exact bare, called, side, corner, and repeated placements', () => {
    const snapshot = evalOk(`
part reference_points {
  sketch profile = rect(20, 10);
  obj body = extrude(profile, 4);
  obj bare_top = cylinder(1, d: 1, @body.top);
  obj called_top = cylinder(1, d: 1, @body.top());
  obj left_point = cylinder(1, d: 1, @body.left.center);
  obj corner_point = cylinder(1, d: 1, @body.top.front_left());
  for x in [3, 7] {
    obj repeated = cylinder(1, d: 1, @body.top(x: x, y: 2));
  }
}
`).program.interaction!;
    const placements = snapshot.entities
      .map((entity) => entity.placement)
      .filter((placement) => placement?.faceRef.startsWith('body.'));

    expect(placements.map((placement) => placement?.faceRef)).toEqual(
      expect.arrayContaining([
        'body.top',
        'body.left.center',
        'body.top.corner.front_left',
      ]),
    );
    expect(
      placements
        .filter((placement) => placement?.offsetY === 2)
        .map((placement) => placement?.offsetX),
    ).toEqual([3, 7]);
  });

  it('keeps unique selector and segment targets in first placement order', () => {
    const snapshot = evalOk(`
part plate {
  sketch s = rect(20, 10);
  obj body = extrude(s, 4);
  for x in [7, 3, 7] {
    obj pin = cylinder(1, d: 1, @body.top.center(x: x));
  }
}
`).program.interaction!;
    const points = snapshot.entities.filter(
      (entity) => entity.kind === 'point',
    );
    expect(points.map((point) => point.placement?.offsetX)).toEqual([7, 3]);
    const ids = points.map((point) => point.id);
    const reference = snapshot.references[0]!;
    expect(reference.targetIds).toEqual(ids);
    expect(reference.segments.length).toBeGreaterThan(0);
    for (const segment of reference.segments)
      expect(segment.targetIds).toEqual(ids);
  });

  it('extends the first matching source segment and preserves duplicate entries', () => {
    function fillet(file: string, id: string, columns: number[]): IRFillet {
      const span = { file, line: 2, col: 2, endLine: 2, endCol: 22 };
      return {
        kind: 'fillet',
        target: 'body.top.edges',
        radius: 1,
        span,
        selection: {
          id,
          label: 'body.top.edges',
          ownerEntity: 'body',
          selectorKind: 'face-edges',
          topologyKind: 'edge',
          source: {
            selectorSpan: span,
            segmentSpans: columns.map((col) => ({
              span: { ...span, col, endCol: col + 3 },
            })),
          },
        },
      };
    }
    const file = 'src/model.bscd';
    const { references, entities } = buildInteractionProvenance(file, [
      fillet(file, 'first', [3, 3, 8]),
      fillet('src\\model.bscd', 'second', [8, 3, 15, 15]),
      fillet(file, 'third', [15]),
    ]);
    const ids = entities
      .filter((entity) => entity.kind === 'edge')
      .map((entity) => entity.id);
    expect(ids).toHaveLength(3);
    expect(references).toHaveLength(1);
    expect(references[0].targetIds).toEqual(ids);
    expect(
      references[0].segments.map(({ span, targetIds }) => [
        span.col,
        ...targetIds,
      ]),
    ).toEqual([
      [3, ids[0], ids[1]],
      [3, ids[0]],
      [8, ids[0], ids[1]],
      [15, ids[1], ids[2]],
    ]);
  });

  it('groups reusable sketch geometry and records every distinct consumption', () => {
    const snapshot = evalOk(`
part plate {
  sketch base_profile = rect(30, 20);
  obj body = extrude(base_profile, 4);
  sketch hole = circle(4);
  obj top_hole = cut(hole, 2, @body.top.center);
  obj bottom_hole = cut(hole, 2, @body.bottom.center);
}
`).program.interaction!;
    const definition = snapshot.sketchDefinitions?.find(
      (candidate) => candidate.name === 'hole',
    );
    const instances = snapshot.sketchInstances?.filter(
      (candidate) => candidate.definitionId === definition?.id,
    );

    expect(definition?.primitive).toEqual({ kind: 'circle', diameter: 4 });
    expect(definition?.revision).toBe(1);
    expect(instances).toHaveLength(3);
    expect(instances?.map((instance) => instance.placement?.faceRef)).toEqual([
      'body.top.center',
      'body.bottom.center',
      undefined,
    ]);
    expect(new Set(instances?.map((instance) => instance.id)).size).toBe(3);
  });

  it('retains the first zero-offset consumer and fills only unplaced loft bases', () => {
    const snapshot = evalOk(`sketch a = circle(2);
sketch b = circle(4);
obj c = loft(a, b, height: 10);
obj d = extrude(a, 3);`).program.interaction!;
    const instances = snapshot.sketchInstances!;
    const [base, top] = snapshot.sketchDefinitions!;
    expect(
      instances.map((instance) => [
        instance.definitionId,
        instance.sourceSpan.line,
        instance.localOffsetZ,
      ]),
    ).toEqual([
      [base.id, 3, 0],
      [top.id, 3, 10],
      [top.id, 2, undefined],
    ]);
    expect(instances[2]).not.toHaveProperty('localOffsetZ');
  });

  it('keeps same-named cut results distinct from their source sketches', () => {
    const snapshot = evalOk(`
part plate {
  sketch base = rect(30, 20);
  obj base = extrude(base, 4);
  sketch hole = circle(4);
  obj hole = cut(hole, 2, @base.top.center);
}
`).program.interaction!;
    const holes = snapshot.entities.filter((entity) => entity.name === 'hole');
    const cut = snapshot.effects.find((effect) => effect.kind === 'cut');

    expect(holes.map((entity) => entity.kind)).toEqual(['sketch', 'object']);
    expect(cut?.inputEntityIds).toContain(holes[0]?.id);
    expect(cut?.outputEntityIds).toEqual([holes[1]?.id]);
  });

  it('keeps per-part sketch links after solids reuse the same local name', () => {
    const snapshot = evalOk(`
part first {
  sketch profile = circle(3);
  obj profile = extrude(profile, 4);
}
part second {
  sketch profile = rect(5, 6);
  obj profile = extrude(profile, 7);
}
`).program.interaction!;
    const sketches = snapshot.entities.filter(
      (entity) => entity.kind === 'sketch',
    );
    expect(sketches).toHaveLength(2);
    expect(
      snapshot.sketchInstances!.map((instance) => [
        instance.partEntityId,
        instance.entityIds,
      ]),
    ).toEqual(sketches.map((sketch) => [sketch.ownerId, [sketch.id]]));
  });

  it('keeps repeated fuse targets in the effect path and links each object once', () => {
    const snapshot = evalOk(`
part p {
  obj first = cube(1);
  obj other = cube(2);
  fuse(first, other, first);
}
`).program.interaction!;
    const fuse = snapshot.effects.find((effect) => effect.kind === 'fuse')!;
    const objects = snapshot.entities.filter(
      (entity) => entity.kind === 'object',
    );
    const ids = objects.map((entity) => entity.id);
    expect(decodeURIComponent(fuse.id.split('|').at(-1)!)).toBe(
      'first,other,first,other,first',
    );
    expect(fuse.inputEntityIds).toEqual(ids);
    expect(fuse.outputEntityIds).toEqual(ids);
    for (const object of objects) {
      expect(object.effectIds.filter((id) => id === fuse.id)).toEqual([
        fuse.id,
      ]);
    }
  });

  it('keeps loop-unrolled declarations under one logical sketch definition', () => {
    const snapshot = evalOk(`
part plate {
  sketch base = rect(30, 20);
  obj base = extrude(base, 4);
  for i in range(2) within base.top.width {
    sketch repeated = circle(3);
    obj hole = cut(repeated, 2, @base.top(i, 1));
  }
}
`).program.interaction!;
    const repeated = snapshot.sketchDefinitions?.filter(
      (definition) => definition.sourceSpan.line === 6,
    );

    expect(repeated).toHaveLength(1);
    expect(repeated?.[0]?.entityIds.length).toBeGreaterThanOrEqual(1);
    expect(
      snapshot.sketchInstances?.filter(
        (instance) => instance.definitionId === repeated?.[0]?.id,
      ).length,
    ).toBeGreaterThanOrEqual(2);
  });

  it('keeps the links visible at each sketch declaration even for delayed consumers', () => {
    const file = 'model.bscd';
    const span = { file, line: 1, col: 2, endLine: 1, endCol: 23 };
    const sketch = (name: string): IRSketch => ({
      kind: 'sketch',
      name,
      span,
      primitive: { kind: 'circle', diameter: 5 },
      placement: null,
    });
    const consume = (name: string, offsetX: number): IRExtrude => ({
      kind: 'extrude',
      objName: name + '_body',
      sketchName: name,
      depth: 4,
      from: { faceRef: 'base.top', offsetX },
      symmetric: false,
      wrap: false,
      span,
    });
    const result = buildInteractionProvenance(file, [
      sketch('a'),
      sketch('b'),
      sketch('c'),
      sketch('d'),
      consume('b', 2),
      consume('a', 1),
      consume('c', 3),
      consume('b', 4),
    ]);
    const ids = result.entities
      .filter((entity) => entity.kind === 'sketch')
      .map((entity) => entity.id);
    expect(ids).toHaveLength(4);
    expect(result.sketchDefinitions).toHaveLength(1);
    expect(result.sketchDefinitions![0].entityIds).toEqual(ids);
    expect(
      result.sketchInstances!.map((instance) => instance.entityIds),
    ).toEqual([
      ids.slice(0, 2),
      ids.slice(0, 1),
      ids.slice(0, 3),
      ids.slice(0, 2),
      ids.slice(0, 1),
    ]);
  });

  it('gives generated objects authored array instance paths', () => {
    const snapshot = evalOk(`
part plate {
  sketch base = rect(30, 20);
  obj body = extrude(base, 4);
  obj pockets = cut(circle(3), 2, @body.[top, bottom]);
}
`).program.interaction!;
    const generated = snapshot.entities.filter(
      (entity) => entity.kind === 'generated-instance',
    );

    expect(generated.map((entity) => entity.instancePath)).toEqual([
      'pockets[0]',
      'pockets[1]',
    ]);
  });

  it('links one authored function call to every loop-unrolled object instance', () => {
    const snapshot = evalOk(`
fn pedestal(width) {
  sketch profile = rect(width, 6);
  obj body = extrude(profile, 4);
}
part plate {
  sketch base = rect(40, 30);
  obj base = extrude(base, 3);
  for x in [8, 24] {
    place(pedestal(6), @base.top(x: x, y: 12));
  }
}
`).program.interaction!;
    const invocations = snapshot.invocations?.filter(
      (invocation) => invocation.name === 'pedestal',
    );

    expect(invocations).toHaveLength(2);
    expect(new Set(invocations?.map((item) => item.id)).size).toBe(2);
    expect(new Set(invocations?.map((item) => item.linkSpan.col))).toEqual(
      new Set([11]),
    );
    expect(new Set(invocations?.flatMap((item) => item.entityIds)).size).toBe(
      2,
    );
  });
});
