import type { ASTSourceSpan } from './sourceSpan.js';
import type { Expr } from './expressions.js';
import type {
  ConstraintDecl,
  SketchDimensionDecl,
} from './sketchAnnotations.js';
import type {
  PathBodyExpressionDecl,
  PathClosedBodyDecl,
  PathIgnoredBodyExpressionDecl,
  PathIgnoredClosedBodyDecl,
} from './pathBodyExpressions.js';
import type { SketchOriginOption } from './sketchPrimitiveOptions.js';
import type {
  CirclePrimitive,
  EllipsePrimitive,
  RectPrimitive,
  RoundRectPrimitive,
} from './sketchCompactPrimitives.js';

export type {
  RectSide,
  RectSideNames,
  SketchOrigin,
  SketchPlacement,
} from './sketchPrimitiveOptions.js';
export type {
  CirclePrimitive,
  EllipsePrimitive,
  RectPrimitive,
  RoundRectPrimitive,
} from './sketchCompactPrimitives.js';

export type SketchPrimitive =
  | RectPrimitive
  | CirclePrimitive
  | RoundRectPrimitive
  | TrianglePrimitive
  | PolygonPrimitive
  | PathSketchPrimitive
  | WrapSketchPrimitive
  | WordPrimitive
  | EllipsePrimitive
  | SplineSketchPrimitive
  | InsetPrimitive
  | SketchConstructionPrimitive
  | SketchOffsetPrimitive
  | SketchFilletPrimitive
  | UnsupportedSketchPrimitive
  | SketchRefPrimitive
  | SketchBooleanPrimitive
  | SketchAliasPrimitive
  | SketchAtPrimitive;

export type SplineSketchPrimitive = SketchOriginOption & {
  kind: 'splineSketch';
  points: [Expr, Expr][];
  span: ASTSourceSpan;
};

export type TrianglePrimitive = SketchOriginOption & {
  kind: 'triangle';
  base: Expr;
  height: Expr;
  span: ASTSourceSpan;
};

export type PolygonPrimitive = SketchOriginOption & {
  kind: 'polygon';
  points: [Expr, Expr][];
  plant?: boolean;
  span: ASTSourceSpan;
};

export type PathSketchPrimitive = SketchOriginOption & {
  kind: 'pathSketch';
  placementOrigin?: [Expr, Expr];
  items: PathItem[];
  closedBodies: PathClosedBodyDecl[];
  ignoredClosedBodies: PathIgnoredClosedBodyDecl[];
  bodyExpressions: PathBodyExpressionDecl[];
  ignoredBodyExpressions: PathIgnoredBodyExpressionDecl[];
  constraints: ConstraintDecl[];
  dimensions: SketchDimensionDecl[];
  span: ASTSourceSpan;
};

export type PathSegmentItem = {
  kind: 'segment';
  name?: string;
  plant?: boolean;
  construction?: boolean;
  segment: PathSegment;
  span: ASTSourceSpan;
};

export type PathEmbeddedPrimitive =
  RectPrimitive | CirclePrimitive | EllipsePrimitive | PathEmbeddedAtPrimitive;

export type PathEmbeddedAtPrimitive = {
  kind: 'sketchAt';
  primitive: PathEmbeddedPrimitive;
  x: Expr;
  y: Expr;
  span: ASTSourceSpan;
};

export type PathPrimitiveItem = {
  kind: 'primitive';
  construction?: boolean;
  primitive: PathEmbeddedPrimitive;
  span: ASTSourceSpan;
};

export type PathItem = PathSegmentItem | PathPrimitiveItem;

export type PathSegment = PathLineSegment | PathArcSegment | PathCloseSegment;

export type PathLineSegment = {
  kind: 'line';
  form: 'explicit' | 'inferred';
  start?: [Expr, Expr];
  end: [Expr, Expr];
  span: ASTSourceSpan;
};

export type PathArcSegment = {
  kind: 'arc';
  form: 'explicit' | 'inferred';
  start?: [Expr, Expr];
  end: [Expr, Expr];
  /** Omitted radius creates the default semicircle between the endpoints. */
  radius?: Expr;
  direction: 'cw' | 'ccw';
  span: ASTSourceSpan;
};

export type PathCloseSegment = {
  kind: 'close';
  span: ASTSourceSpan;
};

export type WrapMode = 'ordered' | 'convex' | 'concave' | 'smooth';

export type WrapSketchPrimitive = SketchOriginOption & {
  kind: 'wrapSketch';
  points: Expr;
  mode: WrapMode;
  options: { name: string; value: Expr }[];
  span: ASTSourceSpan;
};

export type WordPrimitive = SketchOriginOption & {
  kind: 'word';
  text: Expr;
  size: Expr;
  font?: Expr;
  align?: 'center' | 'left' | 'right';
  span: ASTSourceSpan;
};

export type InsetPrimitive = SketchOriginOption & {
  kind: 'inset';
  base: 'rect';
  all?: Expr;
  x?: Expr;
  y?: Expr;
  top?: Expr;
  bottom?: Expr;
  sides?: Expr;
  span: ASTSourceSpan;
};

export type SketchConstructionPrimitive = {
  kind: 'sketchConstruction';
  primitive: SketchPrimitive;
  span: ASTSourceSpan;
};

export type SketchOffsetPrimitive = {
  kind: 'sketchOffset';
  primitive: SketchPrimitive;
  distance: Expr;
  span: ASTSourceSpan;
};

export type SketchFilletPrimitive = {
  kind: 'sketchFillet';
  primitive: SketchPrimitive;
  radius: Expr;
  span: ASTSourceSpan;
};

export type UnsupportedSketchPrimitive = {
  kind: 'unsupportedSketch';
  operation: 'project' | 'trim' | 'extend';
  span: ASTSourceSpan;
};

export type SketchRefPrimitive = {
  kind: 'sketchRef';
  name: string;
  span: ASTSourceSpan;
};

export type SketchBooleanPrimitive = {
  kind: 'sketchBoolean';
  op: 'add' | 'subtract';
  left: SketchPrimitive;
  right: SketchPrimitive;
  span: ASTSourceSpan;
};

/** Gives one nested sketch expression a stable selectable component path. */
export type SketchAliasPrimitive = {
  kind: 'sketchAlias';
  name: string;
  nameSpan: ASTSourceSpan;
  primitive: SketchPrimitive;
  span: ASTSourceSpan;
};

export type SketchAtPrimitive = {
  kind: 'sketchAt';
  primitive: SketchPrimitive;
  x: Expr;
  y: Expr;
  span: ASTSourceSpan;
};
