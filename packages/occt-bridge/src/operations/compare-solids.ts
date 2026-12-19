import type { MeshData, SourceSpan } from '@bushscad/ir';
import type { OC } from '../bridge/bridge-types.js';
import {
  applyStableBoolCommon,
  applyStableBoolCut,
  applyStableBoolFuse,
  BOOLEAN_TOLERANCE,
} from './boolean-operations.js';

export type SolidComparison = {
  common: MeshData[];
  added: MeshData[];
  removed: MeshData[];
  volumes: {
    base: number;
    target: number;
    common: number;
    added: number;
    removed: number;
  };
  tolerance: number;
};
export type PreparedComparisonRevision = {
  format: 'occt-comparison-v1';
  shapes: Uint8Array[];
};

/** Partitions two sets of final solid shapes in world coordinates before meshing.
 * Native handles created here are released even when a boolean or validation fails.
 */
export function compareSolids(
  oc: OC,
  base: readonly OC[],
  target: readonly OC[],
  extractMesh: (shape: OC) => Omit<MeshData, 'partName' | 'color'>,
): SolidComparison {
  const owned = new Set<OC>();
  const span: SourceSpan = { file: '(comparison)', line: 1, col: 1 };
  const keep = (shape: OC): OC => {
    owned.add(shape);
    return shape;
  };
  const union = (shapes: readonly OC[]): OC | null => {
    let result: OC | null = null;
    for (const shape of shapes) {
      assertValid(oc, shape);
      const looseFaces = new oc.TopExp_Explorer_2(
        shape,
        oc.TopAbs_ShapeEnum.TopAbs_FACE,
        oc.TopAbs_ShapeEnum.TopAbs_SOLID,
      );
      try {
        if (looseFaces.More())
          throw new Error(
            'Git Difference supports solid models only; open surfaces are unsupported.',
          );
      } finally {
        looseFaces.delete();
      }
      const explorer = new oc.TopExp_Explorer_2(
        shape,
        oc.TopAbs_ShapeEnum.TopAbs_SOLID,
        oc.TopAbs_ShapeEnum.TopAbs_SHAPE,
      );
      try {
        while (explorer.More()) {
          const solid = keep(explorer.Current());
          result = result
            ? keep(
                applyStableBoolFuse(
                  oc,
                  result,
                  solid,
                  span,
                  'Comparison union failed',
                  { useGlue: false },
                ),
              )
            : solid;
          explorer.Next();
        }
      } finally {
        explorer.delete();
      }
    }
    return result;
  };
  try {
    const a = union(base);
    const b = union(target);
    const common = a && b ? keep(applyStableBoolCommon(oc, a, b, span)) : null;
    const added = b ? (a ? keep(applyStableBoolCut(oc, b, a, span)) : b) : null;
    const removed = a
      ? b
        ? keep(applyStableBoolCut(oc, a, b, span))
        : a
      : null;
    const volumes = {
      base: volume(oc, a),
      target: volume(oc, b),
      common: volume(oc, common),
      added: volume(oc, added),
      removed: volume(oc, removed),
    };
    const tolerance = Math.max(
      1e-5,
      Math.max(volumes.base, volumes.target) * 1e-7,
    );
    if (
      Math.abs(volumes.base - volumes.common - volumes.removed) > tolerance ||
      Math.abs(volumes.target - volumes.common - volumes.added) > tolerance
    )
      throw new Error('Comparison volume partition failed validation.');
    const mesh = (
      shape: OC | null,
      name: string,
      color: string,
    ): MeshData[] => {
      if (!shape) return [];
      assertValid(oc, shape);
      if (volume(oc, shape) <= 1e-10) return [];
      return [{ ...extractMesh(shape), partName: name, color }];
    };
    return {
      common: mesh(common, 'common', '#a0a8b4'),
      added: mesh(added, 'added', '#25c96b'),
      removed: mesh(removed, 'removed', '#ec4d56'),
      volumes,
      tolerance: BOOLEAN_TOLERANCE,
    };
  } finally {
    for (const shape of owned) shape.delete();
  }
}

/** Rejects invalid native results rather than presenting a failed operation as unchanged. */
function assertValid(oc: OC, shape: OC): void {
  const analyzer = new oc.BRepCheck_Analyzer(shape, true);
  try {
    if (!analyzer.IsValid_2())
      throw new Error('Invalid solid in geometric comparison.');
  } finally {
    analyzer.delete();
  }
}

/** Measures occupancy using native volume, independent of tessellation. */
function volume(oc: OC, shape: OC | null): number {
  if (!shape) return 0;
  const props = new oc.GProp_GProps_1();
  try {
    oc.BRepGProp.VolumeProperties_1(shape, props, 1e-7, false, false);
    return Math.abs(props.Mass());
  } finally {
    props.delete();
  }
}
