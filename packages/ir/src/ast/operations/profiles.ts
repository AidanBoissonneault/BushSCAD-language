import type { ASTSourceSpan } from '../sourceSpan.js';
import type { Expr, FaceRef, RepeatableSpatialRef } from '../expressions.js';
import type { PathInput, SketchInput, ThroughTarget } from './inputs.js';

export type ExtrudeOp = {
  kind: 'extrude';
  sketch: SketchInput;
  depth: Expr;
  from: RepeatableSpatialRef | null;
  symmetric: boolean;
  wrap: boolean;
  span: ASTSourceSpan;
};

export type CutOp = {
  kind: 'cut';
  sketch: SketchInput;
  through: ThroughTarget;
  depth: Expr | null;
  from: RepeatableSpatialRef | null;
  wrap: boolean;
  span: ASTSourceSpan;
};

export type RevolveAxisRef = 'x' | 'y' | 'z' | FaceRef;

export type RevolveOp = {
  kind: 'revolve';
  sketch: SketchInput;
  angle: Expr;
  around: RevolveAxisRef;
  radius?: Expr;
  span: ASTSourceSpan;
};

export type RadialCurveKind =
  | 'natural'
  | 'linear'
  | 'ease'
  | 'ease-in'
  | 'ease-out'
  | 'ease-in-out'
  | 'step-start'
  | 'step-end';

export type RadialCurve =
  | { kind: RadialCurveKind; span: ASTSourceSpan }
  | {
      kind: 'cubic-bezier';
      x1: Expr;
      y1: Expr;
      x2: Expr;
      y2: Expr;
      span: ASTSourceSpan;
    };

export type RadialDirection = 'ccw' | 'cw';

export type RadialExtent =
  | { kind: 'angle-length'; angle: Expr; length: Expr }
  | { kind: 'between'; a: RepeatableSpatialRef; b: RepeatableSpatialRef }
  | {
      kind: 'placement-bridge';
      from: RepeatableSpatialRef;
      to: RepeatableSpatialRef;
      along: string | null;
    };

export type RadialSections = { kind: 'auto' } | { kind: 'expr'; value: Expr };

/** Radial cuts and extrusions must accept the same placement and curve parameters. */
type RadialOperationFields = {
  sketch: SketchInput;
  axis: RevolveAxisRef | null;
  extent: RadialExtent;
  curve: RadialCurve;
  direction: RadialDirection;
  start: Expr | null;
  twist: Expr | null;
  taper: Expr | null;
  radius: Expr | null;
  sections: RadialSections;
  from: RepeatableSpatialRef | null;
  span: ASTSourceSpan;
};

export type RadialExtrudeOp = RadialOperationFields & {
  kind: 'radial_extrude';
};

export type RadialCutOp = RadialOperationFields & {
  kind: 'radial_cut';
};

export type LoftOp = {
  kind: 'loft';
  sketches: SketchInput[];
  height: Expr;
  guide: SketchInput | null;
  guideWorkplane?: 'XY' | 'XZ' | 'YZ';
  span: ASTSourceSpan;
};

export type SweepOrientation = 'default' | 'fixed' | 'binormal';

export type SweepOp = {
  kind: 'sweep';
  sketch: SketchInput;
  path: PathInput;
  orientation: SweepOrientation;
  span: ASTSourceSpan;
};

export type SweepCutOp = {
  kind: 'sweep_cut';
  sketch: SketchInput;
  path: PathInput;
  through: ThroughTarget;
  depth: Expr | null;
  from: RepeatableSpatialRef | null;
  orientation: SweepOrientation;
  span: ASTSourceSpan;
};
