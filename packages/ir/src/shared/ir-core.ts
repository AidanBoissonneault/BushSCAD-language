import type { IRPrimitive } from '../sketch/sketchIr.js';

export type SourceSpan = {
  file: string;
  line: number;
  col: number;
  endLine?: number;
  endCol?: number;
};

export type CompileError = {
  message: string;
  span: SourceSpan;
};

export type Workplane = 'XY' | 'XZ' | 'YZ';

export type MaterialTexture =
  | 'printed-plastic'
  | 'fdm-layer'
  | 'matte'
  | 'satin'
  | 'gloss'
  | 'silk'
  | 'translucent'
  | 'clear'
  | 'rubber'
  | 'powder'
  | 'fiber'
  | 'wood'
  | 'metal'
  | 'marble'
  | 'glitter'
  | 'glow';

export type MaterialAppearance = {
  id: string;
  name: string;
  color: string;
  texture: MaterialTexture;
  roughness: number;
  metalness: number;
  opacity?: number;
  reflectivity?: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  transmission?: number;
  ior?: number;
  thickness?: number;
  envMapIntensity?: number;
};

export type MaterialAssignment = {
  target: string;
  material: MaterialAppearance;
};

export type MaterialContext = {
  assignments: MaterialAssignment[];
  catalog: MaterialAppearance[];
};

// Face references remain symbolic in IR — the OCCT bridge resolves them against
// the face label map it maintains as it processes each op.
// Format: "objName.faceName[.subRef]"  e.g. "base.top.edges", "pocket.side.front"
export type IRFaceLabel = string;

export type IRFontRef =
  | string
  | {
      kind: 'fontAsset';
      name: string;
      sourcePath: string;
      fsPath: string;
    };

export type IRFontAsset = {
  name: string;
  sourcePath: string;
  fsPath: string;
  data: Uint8Array;
};

export type IRShapeAsset = {
  name: string;
  sourcePath: string;
  fsPath: string;
  format: 'step' | 'stl';
  data: Uint8Array;
};

export type CompileAssets = {
  fonts: IRFontAsset[];
  shapes: IRShapeAsset[];
};

// Placement descriptor — anchor resolved to a named face + concrete numeric offsets.
// The faceRef string is looked up by the OCCT bridge in its label map.
export type IRPlacement = {
  faceRef: IRFaceLabel; // e.g. "base.top.center", "base.top.corner.front_left"
  workplane?: Workplane; // frame for built-in @origin placements
  selection?: import('../references/resolved-selection.js').ResolvedSelection;
  anchorRef?: IRFaceLabel; // component anchor snapped to faceRef, e.g. "bracket_0.bottom.center"
  anchor?: {
    ref: IRFaceLabel;
    localPoint: [number, number, number];
    localNormal: [number, number, number];
  };
  offsetX?: number; // resolved in base units (mm)
  offsetY?: number;
  offsetZ?: number; // distance along face normal — used by named planes
  radius?: number; // radial placement
  angleDeg?: number;
  surfaceAngleDeg?: number;
  rotationDeg?: number; // rotation around the resolved placement normal
  axisRotationDeg?: {
    x?: number;
    y?: number;
    z?: number;
  };
};

export type IRSketch = {
  kind: 'sketch';
  name: string;
  primitive: IRPrimitive;
  // A null placement preserves the default XY origin plane.
  placement: IRPlacement | null;
  // Surface-bound sketches are clipped to this face when consumed.
  surfaceBound?: IRPlacement | null;
  span: SourceSpan;
};

// Source span + original literal text of an editable arg. `literal` is the
// exact source token (`"24"` or `"auto"`) so the timeline can seed its editor.
export type IRParamSpan = { span: SourceSpan; literal: string };

// Editable args keyed by name. Present only when the arg was a direct numeric
// literal or the `auto` keyword — the timeline uses these for in-place edits.
export type IRParamSpans = Record<string, IRParamSpan>;
