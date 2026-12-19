import type { ASTSourceSpan } from './sourceSpan.js';
import type {
  Expr,
  FaceRef,
  PosRef,
  RepeatableSpatialRef,
} from './expressions.js';
export type { CallStatement } from './control-flow.js';

export type PlaceStatement = {
  kind: 'place';
  component: string;
  nameSpan?: ASTSourceSpan;
  args: Expr[];
  namedArgs: { name: string; value: Expr }[];
  target: RepeatableSpatialRef | null;
  sourceAnchor: RepeatableSpatialRef | null;
  rotate: PlacementRotation | null;
  as: string | null;
  span: ASTSourceSpan;
};

export type PlacementRotation =
  | {
      kind: 'default';
      angle: Expr;
      span: ASTSourceSpan;
    }
  | {
      kind: 'axes';
      x: Expr | null;
      y: Expr | null;
      z: Expr | null;
      span: ASTSourceSpan;
    };

export type RotateAxisRef = 'x' | 'y' | 'z' | FaceRef;

export type RotateStatement = {
  kind: 'rotate';
  target: string;
  angle: Expr;
  around: RotateAxisRef;
  span: ASTSourceSpan;
};

export type AnchorDecl = {
  kind: 'anchor';
  name: string;
  point: FaceRef | PosRef;
  span: ASTSourceSpan;
};

export type PlaneDecl = {
  kind: 'plane';
  name: string;
  offset: Expr;
  from: FaceRef | PosRef;
  span: ASTSourceSpan;
};

export type MetadataTarget =
  | { kind: 'part' }
  | { kind: 'object'; name: string };

export type MetadataAssignment = {
  kind: 'metadata';
  target: MetadataTarget;
  property: 'color' | 'material';
  value: Expr;
  span: ASTSourceSpan;
};

export type PatternLinearStmt = {
  kind: 'patternLinear';
  target: string;
  countX: Expr;
  countY: Expr | null;
  spacingX: Expr;
  spacingY: Expr | null;
  span: ASTSourceSpan;
};

export type PatternRadialStmt = {
  kind: 'patternRadial';
  target: string;
  count: Expr;
  around: FaceRef;
  span: ASTSourceSpan;
};

export type MirrorPlane =
  | { kind: 'world'; axis: 'X' | 'Y' | 'Z' }
  | { kind: 'named'; name: string }
  | { kind: 'faceRef'; ref: FaceRef };

export type MirrorStmt = {
  kind: 'mirror';
  target: string;
  across: MirrorPlane;
  span: ASTSourceSpan;
};

export type TransformOp =
  | { kind: 'translate'; x: Expr | null; y: Expr | null; z: Expr | null }
  | { kind: 'rotate'; angle: Expr; around: RotateAxisRef }
  | { kind: 'scale'; factor: Expr };

export type TransformStmt = {
  kind: 'transform';
  target: string;
  operation: TransformOp;
  span: ASTSourceSpan;
};
