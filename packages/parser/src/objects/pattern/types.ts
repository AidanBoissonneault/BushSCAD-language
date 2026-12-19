import type { Expr, FaceRef } from '@bushscad/ir';

export type PatternCallArgs = {
  target: string | null;
  mode: 'linear' | 'radial' | null;
  /** Scalar spacing reserves both labels even though spacingY stays null. */
  spacing: boolean;
  countX: Expr | null;
  countY: Expr | null;
  spacingX: Expr | null;
  spacingY: Expr | null;
  count: Expr | null;
  around: FaceRef | null;
};
