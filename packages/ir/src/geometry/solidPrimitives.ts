import type {
  IRPlacement,
  IRParamSpans,
  MaterialAppearance,
  SourceSpan,
} from '../shared/ir.js';

/** Keep the accepted names in sync as new shapes acquire their own parameter sets. */
export type IRSolidPrimitiveName = IRSolidPrimitiveShape['primitive'];

export type IRSolidPrimitiveShape =
  | {
      primitive: 'cuboid' | 'roundedCuboid';
      size: [number, number, number];
      radius?: number;
      segments: number;
    }
  | {
      primitive: 'sphere' | 'geodesicSphere';
      radius: number;
      segments: number;
    }
  | {
      primitive: 'ellipsoid';
      radius: [number, number, number];
      segments: number;
    }
  | {
      primitive: 'cylinder' | 'roundedCylinder';
      height: number;
      radius: number;
      segments: number;
      radiusTop?: number;
      radiusBottom?: number;
      roundingRadius?: number;
    }
  | {
      primitive: 'cylinderElliptic';
      height: number;
      startRadius: [number, number];
      endRadius: [number, number];
      segments: number;
    }
  | {
      primitive: 'cone' | 'frustum';
      height: number;
      radiusTop: number;
      radiusBottom: number;
      segments: number;
    }
  | {
      primitive: 'torus';
      majorRadius: number;
      minorRadius: number;
      majorSegments: number;
      minorSegments: number;
    }
  | {
      primitive: 'polyhedron';
      points: [number, number, number][];
      faces: number[][];
    };

export type IRSolidPrimitive = {
  kind: 'solidPrimitive';
  objName: string;
  shape: IRSolidPrimitiveShape;
  placement: IRPlacement | null;
  material?: MaterialAppearance | null;
  paramSpans?: IRParamSpans;
  span: SourceSpan;
};
