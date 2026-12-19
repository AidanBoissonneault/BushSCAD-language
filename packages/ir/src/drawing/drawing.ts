import type { SourceSpan, CompileError } from '../shared/ir.js';
import type { ViewFace } from '../ast/drawing.js';

export type DrawingViewIR = {
  objName: string;
  face: ViewFace;
  scale: number; // resolved, defaults to 1
};

/** Face measurements must retain both names until geometry is available. */
export type DrawingDimensionIR =
  | { kind: 'obj_extent'; objName: string; axis: 'width' | 'height' | 'depth' }
  | {
      kind: 'point_to_face';
      fromObjName: string;
      fromFace: string;
      toObjName: string;
      toFace: string;
    };

export type DrawingOutputIR = {
  name: string;
  view: DrawingViewIR;
  dimensions: DrawingDimensionIR[];
  exportDxfPath: string | null;
  exportSvgPath: string | null;
  span: SourceSpan;
};

export type DrawingProgram = {
  drawings: DrawingOutputIR[];
};

export type DrawingResult = {
  name: string;
  dxfContent: string | null;
  svgContent: string | null;
  exportDxfPath: string | null;
  exportSvgPath: string | null;
  errors: CompileError[];
};
