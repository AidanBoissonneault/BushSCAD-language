import type {
  IRFaceLabel,
  MaterialAppearance,
  SourceSpan,
} from '../shared/ir.js';

export type IRSurfaceFill = {
  kind: 'surface';
  name: string;
  boundary: IRFaceLabel;
  selection?: import('../references/resolved-selection.js').ResolvedSelection;
  material?: MaterialAppearance | null;
  span: SourceSpan;
};

export type IRSurfaceOffset = {
  kind: 'surfaceOffset';
  name: string;
  source: string;
  distance: number;
  material?: MaterialAppearance | null;
  span: SourceSpan;
};

/** Thickening introduces a solid, so its object name must stay distinct from the input surface. */
export type IRSurfaceThicken = {
  kind: 'surfaceThicken';
  objName: string;
  surfaceName: string;
  thickness: number;
  material?: MaterialAppearance | null;
  span: SourceSpan;
};

export type IRSurfaceOp = IRSurfaceFill | IRSurfaceOffset | IRSurfaceThicken;
