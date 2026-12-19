import type { ASTSourceSpan } from './sourceSpan.js';
import type { Expr } from './expressions.js';
import type {
  CompactSketchDimensionDecl,
  CompactSketchParameter,
} from './sketchAnnotations.js';
import type {
  RectSide,
  RectSideNames,
  SketchOriginOption,
} from './sketchPrimitiveOptions.js';

type CompactDimensionFields = {
  compactDimensions?: CompactSketchDimensionDecl[];
  dimensionPlaceholders?: Partial<
    Record<CompactSketchParameter, ASTSourceSpan>
  >;
};

export type RectPrimitive = SketchOriginOption &
  CompactDimensionFields & {
    kind: 'rect';
    width: Expr;
    height: Expr;
    cornerRadius?: Expr;
    sideNames?: RectSideNames;
    plant?: RectSide;
    span: ASTSourceSpan;
  };

export type CirclePrimitive = SketchOriginOption &
  CompactDimensionFields & {
    kind: 'circle';
    diameter: Expr;
    span: ASTSourceSpan;
  };

export type EllipsePrimitive = SketchOriginOption &
  CompactDimensionFields & {
    kind: 'ellipse';
    width: Expr;
    height: Expr;
    span: ASTSourceSpan;
  };

export type RoundRectPrimitive = SketchOriginOption &
  CompactDimensionFields & {
    kind: 'roundrect';
    width: Expr;
    height: Expr;
    radius: Expr;
    span: ASTSourceSpan;
  };
