import type { ASTSourceSpan } from '../sourceSpan.js';
import type { Expr, RepeatableSpatialRef } from '../expressions.js';
import type { SolidPrimitiveOp } from '../solidPrimitives.js';
import type { HeatsetInsertOp, HoleOp } from './hardware.js';
import type { SurfaceInput } from './inputs.js';
import type {
  CutOp,
  ExtrudeOp,
  LoftOp,
  RadialCutOp,
  RadialExtrudeOp,
  RevolveOp,
  SweepCutOp,
  SweepOp,
} from './profiles.js';

/** The discriminant lets downstream stages check that they handle every object form. */
export type ObjectOperation =
  | ExtrudeOp
  | CutOp
  | SolidCutOp
  | RevolveOp
  | RadialExtrudeOp
  | RadialCutOp
  | LoftOp
  | HoleOp
  | HeatsetInsertOp
  | SweepOp
  | SweepCutOp
  | ThickenOp
  | SolidPrimitiveOp;

export type ObjectInput =
  | { kind: 'namedObject'; name: string; span: ASTSourceSpan }
  | { kind: 'inlineObject'; operation: ObjectOperation; span: ASTSourceSpan };

export type SolidCutTool =
  | { kind: 'object'; object: ObjectInput; span: ASTSourceSpan }
  | {
      kind: 'operation';
      operation: ExtrudeOp | RevolveOp | LoftOp | SweepOp | ThickenOp;
      span: ASTSourceSpan;
    };

export type SolidCutOp = {
  kind: 'solid_cut';
  tool: SolidCutTool;
  from: RepeatableSpatialRef;
  span: ASTSourceSpan;
};

export type ThickenOp = {
  kind: 'thicken';
  surface: SurfaceInput;
  thickness: Expr;
  span: ASTSourceSpan;
};
