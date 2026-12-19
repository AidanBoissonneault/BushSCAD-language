import type { ASTSourceSpan } from './sourceSpan.js';

export type ViewFace = 'top' | 'bottom' | 'front' | 'back' | 'left' | 'right';

export type DrawingViewDecl = {
  objName: string;
  face: ViewFace;
  scale: number | null;
  span: ASTSourceSpan;
};

export type DimensionRef =
  | { kind: 'obj_extent'; objName: string; axis: 'width' | 'height' | 'depth' }
  | {
      kind: 'point_to_face';
      fromObjName: string;
      fromFace: string;
      toObjName: string;
      toFace: string;
    };

export type DimensionDecl = {
  kind: 'dimension';
  ref: DimensionRef;
  span: ASTSourceSpan;
};

export type DrawingDecl = {
  kind: 'drawing';
  name: string;
  view: DrawingViewDecl;
  dimensions: DimensionDecl[];
  exportDxfPath: string | null;
  exportSvgPath: string | null;
  span: ASTSourceSpan;
};
