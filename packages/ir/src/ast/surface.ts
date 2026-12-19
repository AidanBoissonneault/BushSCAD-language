import type { ASTSourceSpan } from './sourceSpan.js';
import type { Expr, RepeatableFaceRef } from './expressions.js';
import type { SurfaceInput } from './operations/inputs.js';

export type SurfaceFillOp = {
  kind: 'fill';
  boundary: RepeatableFaceRef;
  span: ASTSourceSpan;
};

export type SurfaceOffsetOp = {
  kind: 'offset_surface';
  surface: SurfaceInput;
  distance: Expr;
  span: ASTSourceSpan;
};

export type SurfaceOperation = SurfaceFillOp | SurfaceOffsetOp;

export type SurfaceDecl = {
  kind: 'surface';
  name: string;
  nameSpan?: ASTSourceSpan;
  operation: SurfaceOperation;
  span: ASTSourceSpan;
};
