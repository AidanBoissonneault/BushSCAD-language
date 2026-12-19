import type { Expr, RepeatableSpatialRef } from './expressions.js';

export type SketchOrigin = 'center' | 'corner';

/** Canonical rectangle edges that may receive source-level aliases. */
export type RectSide = 'bottom' | 'right' | 'top' | 'left';

export type RectSideNames = Partial<Record<RectSide, string>>;

export type SketchOriginOption = {
  origin?: SketchOrigin;
  placement?: SketchPlacement;
};

export type SketchPlacement = {
  mode: 'from' | 'on';
  face: RepeatableSpatialRef;
  angle?: Expr;
};
