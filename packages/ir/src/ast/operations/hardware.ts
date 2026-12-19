import type { ASTSourceSpan } from '../sourceSpan.js';
import type { Expr, RepeatableSpatialRef } from '../expressions.js';
import type { ThroughTarget } from './inputs.js';

export type HardwareSpecKind =
  | 'clearance'
  | 'tap'
  | 'counterbore'
  | 'countersink'
  | 'heatset_insert'
  | 'pilot';

/** Keep the authored size and specification together for catalog lookup diagnostics. */
export type HardwareSpecRef = {
  size: string;
  specKind: HardwareSpecKind;
  span: ASTSourceSpan;
};

export type HoleOp = {
  kind: 'hole';
  spec: HardwareSpecRef;
  through: ThroughTarget;
  depth: Expr | null;
  from: RepeatableSpatialRef | null;
  span: ASTSourceSpan;
};

export type HeatsetInsertOp = {
  kind: 'heatset_insert';
  size: string;
  depth: Expr | null;
  from: RepeatableSpatialRef | null;
  span: ASTSourceSpan;
};
