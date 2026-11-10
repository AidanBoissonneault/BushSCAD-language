/** Verifies OCCT triangulation cleanup before renderer buffers are created. */

import { describe, expect, it, vi } from 'vitest';
import { extractMesh } from '../../src/mesh/mesh-extraction.js';
import type { OC } from '../../src/bridge/bridge-types.js';

describe('extractMesh', () => {
  it('preserves every OCCT triangle so interaction indices remain aligned', () => {
    const nodes = [
      point(0, 0, 0),
      point(1, 0, 0),
      point(2, 0, 0),
      point(0, 1, 0),
    ];
    const triangles = [triangle(1, 2, 3), triangle(1, 2, 4)];
    const face = {
      Orientation_1: () => 0,
      delete: vi.fn(),
    };
    const oc = {
      TopAbs_ShapeEnum: { TopAbs_FACE: 4, TopAbs_SHAPE: 0 },
      TopAbs_Orientation: { TopAbs_REVERSED: 1 },
      TopExp_Explorer_2: vi.fn(function () {
        return explorerFor([face]);
      }),
      TopoDS: { Face_1: vi.fn((value: unknown) => value) },
      BRepMesh_IncrementalMesh_2: vi.fn(function () {
        return {
          Perform_1: vi.fn(),
          delete: vi.fn(),
        };
      }),
      Message_ProgressRange_1: vi.fn(function () {
        return { delete: vi.fn() };
      }),
      TopLoc_Location_1: vi.fn(function () {
        return { IsIdentity: () => true, delete: vi.fn() };
      }),
      BRep_Tool: {
        Triangulation: vi.fn(() => ({
          IsNull: () => false,
          get: () => ({
            NbNodes: () => nodes.length,
            NbTriangles: () => triangles.length,
            Node: (index: number) => nodes[index - 1],
            Triangle: (index: number) => triangles[index - 1],
          }),
        })),
      },
    } as unknown as OC;

    const mesh = extractMesh(oc, {} as OC);

    expect(Array.from(mesh.indices)).toEqual([0, 1, 2, 0, 1, 3]);
  });
});

/** Makes a disposable triangulation point. */
function point(x: number, y: number, z: number) {
  return { X: () => x, Y: () => y, Z: () => z, delete: vi.fn() };
}

/** Makes an OCCT triangle whose node indices are one based. */
function triangle(a: number, b: number, c: number) {
  return {
    Get: (
      first: { current: number },
      second: { current: number },
      third: { current: number },
    ) => {
      first.current = a;
      second.current = b;
      third.current = c;
    },
    delete: vi.fn(),
  };
}

/** Creates an OCCT face explorer for the supplied sequence. */
function explorerFor(faces: object[]) {
  let index = 0;
  return {
    More: () => index < faces.length,
    Next: () => {
      index += 1;
    },
    Current: () => faces[index],
    delete: vi.fn(),
  };
}
