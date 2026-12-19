import type { IRConstraintState, IRPrimitive } from '../shared/ir.js';
import type { WrapMode } from '../ast/sketchPrimitives.js';
import type { EvaluatedWrapOptions, WrapPoint } from '../geometry/wrapTypes.js';

export type SketchPreviewBounds = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  width: number;
  height: number;
};

export type SketchPreviewDetailKind =
  | 'dimension'
  | 'segment'
  | 'status'
  | 'text';

export type SketchPreviewDetail = {
  kind: SketchPreviewDetailKind;
  label: string;
  value: string;
};

export type SketchPreviewWrap = {
  points: WrapPoint[];
  mode: WrapMode;
  options: EvaluatedWrapOptions;
  source?: {
    pointsExpr?: string;
    options?: Record<string, string>;
  };
};

/** Source navigation needs one-based positions to match compiler diagnostics. */
export type SketchPreviewSourceRange = {
  startLine: number;
  startCol: number;
  endLine: number;
  endCol: number;
};

/** Retain the authored text so edits can preserve expression spelling. */
export type SketchPreviewSourceText = {
  text: string;
  range: SketchPreviewSourceRange;
};

export type SketchPreviewSourcePoint = {
  x: SketchPreviewSourceText;
  y: SketchPreviewSourceText;
};

/** Endpoint edits need both coordinates and their source expressions. */
export type SketchPreviewSourceEndpoint = {
  kind: 'coordinates';
  point: SketchPreviewSourcePoint;
};

export type SketchPreviewSourceSegment = {
  name?: string;
  kind: 'line' | 'arc' | 'close';
  declaration: SketchPreviewSourceText;
  from?: SketchPreviewSourceEndpoint;
  to?: SketchPreviewSourceEndpoint;
  radius?: SketchPreviewSourceText;
};

export type SketchPreviewSourceAnnotation = {
  name?: string;
  kind: string;
  target: string;
  property?: string;
  ref?: string;
  axis?: 'x' | 'y';
  declaration: SketchPreviewSourceText;
  value?: SketchPreviewSourceText;
  label?: SketchPreviewSourcePoint;
  /** Source expression for relative automatic label spacing. */
  offset?: SketchPreviewSourceText;
};

export type SketchPreviewSourceLabel =
  | {
      kind: 'closed-body' | 'ignored-closed-body';
      name?: string;
      declaration: SketchPreviewSourceText;
      point: SketchPreviewSourcePoint;
    }
  | {
      kind: 'body-expression' | 'ignored-body-expression';
      name?: string;
      declaration: SketchPreviewSourceText;
      expression: SketchPreviewSourceText;
    };

export type SketchPreviewSourcePlacement =
  | {
      kind: 'sketchAt';
      x: SketchPreviewSourceText;
      y: SketchPreviewSourceText;
    }
  | {
      kind: 'face';
      mode: 'from' | 'on';
      face: SketchPreviewSourceText;
      angle?: SketchPreviewSourceText;
    };

/** AST-backed text retained so untouched expressions survive visual edits. */
export type SketchPreviewSourceMetadata = {
  declaration: SketchPreviewSourceText;
  primitiveKind: string;
  fields: Record<string, SketchPreviewSourceText>;
  points: Record<string, SketchPreviewSourcePoint>;
  segments: SketchPreviewSourceSegment[];
  placementOrigin?: SketchPreviewSourcePoint;
  placements: SketchPreviewSourcePlacement[];
  constraints: SketchPreviewSourceAnnotation[];
  dimensions: SketchPreviewSourceAnnotation[];
  labels: SketchPreviewSourceLabel[];
};

/** Visual editing must be disabled when it cannot preserve the source structure. */
export type SketchPreviewEditability =
  | { kind: 'lossless' }
  | { kind: 'conversion-required'; losses: string[] }
  | { kind: 'read-only'; reasons: string[] };

export type SketchPreviewModel = {
  name: string;
  line: number;
  col: number;
  filePath: string;
  componentPath: string[];
  kind: IRPrimitive['kind'];
  primitive: IRPrimitive;
  bounds: SketchPreviewBounds;
  details: SketchPreviewDetail[];
  isClosed?: boolean;
  instanceCount?: number;
  constraintState?: IRConstraintState;
  wrap?: SketchPreviewWrap;
  editableRange?: SketchPreviewSourceRange;
  source?: SketchPreviewSourceMetadata;
  editability?: SketchPreviewEditability;
};
