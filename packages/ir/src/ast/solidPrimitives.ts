import type { Expr, RepeatableSpatialRef } from './expressions.js';
import type { ASTSourceSpan } from './sourceSpan.js';

export type SolidPrimitiveName =
  | 'cube'
  | 'cuboid'
  | 'sphere'
  | 'ellipsoid'
  | 'geodesicSphere'
  | 'cylinder'
  | 'cylinderElliptic'
  | 'cone'
  | 'frustum'
  | 'roundedCuboid'
  | 'roundedCylinder'
  | 'torus'
  | 'polyhedron';

export type SolidPrimitiveArg = {
  name: string | null;
  value: Expr;
  span: ASTSourceSpan;
};

export type SolidPrimitiveOp = {
  kind: 'solidPrimitive';
  primitive: SolidPrimitiveName;
  args: SolidPrimitiveArg[];
  placement: RepeatableSpatialRef | null;
  span: ASTSourceSpan;
};
