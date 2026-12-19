import type {
  IRFaceLabel,
  IRParamSpans,
  IRPlacement,
  MaterialAppearance,
  SourceSpan,
  Workplane,
} from './ir-core.js';

export type IRExtrude = {
  kind: 'extrude';
  objName: string;
  sketchName: string;
  closedBodyNames?: string[];
  depth: number; // resolved in base units, always positive
  from: IRPlacement | null; // null = continue from sketch placement
  symmetric: boolean;
  wrap: boolean;
  material?: MaterialAppearance | null;
  paramSpans?: IRParamSpans;
  span: SourceSpan;
};

export type IRCut = {
  kind: 'cut';
  objName: string;
  sketchName: string;
  closedBodyNames?: string[];
  through: boolean;
  throughTarget?: string | null;
  depth: number | null; // null when through:true
  from: IRPlacement;
  wrap: boolean;
  paramSpans?: IRParamSpans;
  span: SourceSpan;
};

export type IRSolidCutTool =
  | { kind: 'object'; objName: string }
  | {
      kind: 'operation';
      operation:
        | IRExtrude
        | IRRevolve
        | IRLoft
        | IRSweep
        | import('../geometry/surface.js').IRSurfaceThicken;
    };

export type IRSolidCut = {
  kind: 'solid_cut';
  objName: string;
  tool: IRSolidCutTool;
  from: IRPlacement;
  span: SourceSpan;
};

export type IRRevolveAxis = 'x' | 'y' | 'z' | IRPlacement;

export type IRRevolve = {
  kind: 'revolve';
  objName: string;
  sketchName: string;
  angleDeg: number;
  around: IRRevolveAxis;
  radius?: number; // offset from revolve axis; translates profile outward before revolving
  material?: MaterialAppearance | null;
  paramSpans?: IRParamSpans;
  span: SourceSpan;
};

export type IRLoft = {
  kind: 'loft';
  objName: string;
  sketchNames: string[];
  height: number;
  guide: string | null;
  guideWorkplane?: Workplane;
  material?: MaterialAppearance | null;
  span: SourceSpan;
};

export type IRFillet = {
  kind: 'fillet';
  target: IRFaceLabel;
  selection?: import('../references/resolved-selection.js').ResolvedSelectionTarget;
  modifierBatchId?: number;
  radius: number;
  paramSpans?: IRParamSpans;
  span: SourceSpan;
};

export type IRChamfer = {
  kind: 'chamfer';
  target: IRFaceLabel;
  selection?: import('../references/resolved-selection.js').ResolvedSelectionTarget;
  modifierBatchId?: number;
  offset: number;
  paramSpans?: IRParamSpans;
  span: SourceSpan;
};

export type IRFuse = {
  kind: 'fuse';
  targets: string[];
  span: SourceSpan;
};

export type IRShell = {
  kind: 'shell';
  objName: string;
  thickness: number;
  openFaces: string[]; // face names e.g. ['top', 'front']
  paramSpans?: IRParamSpans;
  span: SourceSpan;
};

export type IRDraft = {
  kind: 'draft';
  target: IRFaceLabel;
  selection?: import('../references/resolved-selection.js').ResolvedSelectionTarget;
  angleDeg: number;
  paramSpans?: IRParamSpans;
  span: SourceSpan;
};

export type IRThread = {
  kind: 'thread';
  target: string;
  threadType: 'external' | 'internal';
  diameterMm: number;
  pitchMm: number;
  axis: IRPlacement | null;
  axialExtentMm: number | null;
  direction: 'regular' | 'clockwise' | 'counter_clockwise';
  threadAngleDeg: number | null;
  span: SourceSpan;
};

export type IRRotationAxis = 'x' | 'y' | 'z' | IRPlacement;

export type IRRotate = {
  kind: 'rotate';
  target: string;
  angleDeg: number;
  around: IRRotationAxis;
  span: SourceSpan;
};

export type IRPatternLinear = {
  kind: 'patternLinear';
  objName: string;
  countX: number;
  countY: number; // 1 if not specified
  spacingX: number; // mm
  spacingY: number; // mm, 0 if not specified
  span: SourceSpan;
};

export type IRPatternRadial = {
  kind: 'patternRadial';
  objName: string;
  count: number;
  aroundRef: IRFaceLabel; // e.g. "base.top.center"
  span: SourceSpan;
};

export type IRMirrorPlane =
  | { kind: 'world'; axis: 'x' | 'y' | 'z' }
  | { kind: 'named'; name: string }
  | { kind: 'faceRef'; ref: IRFaceLabel };

export type IRMirror = {
  kind: 'mirror';
  objName: string;
  across: IRMirrorPlane;
  span: SourceSpan;
};

export type IRTransformOp =
  | { kind: 'translate'; x: number; y: number; z: number }
  | { kind: 'rotate'; angleDeg: number; around: IRRotationAxis }
  | { kind: 'scale'; factor: number };

export type IRTransform = {
  kind: 'transform';
  objName: string;
  operation: IRTransformOp;
  span: SourceSpan;
};

/** A part boundary prevents subsequent operations from joining the previous mesh. */
export type IRPartBoundary = {
  kind: 'part';
  name: string;
  color: string | null; // hex e.g. '#2563EB', null = auto from palette
  span: SourceSpan;
};

export type IRPathPoint = { x: number; y: number; z: number };

export type IRPathPrimitive =
  | { kind: 'polyline'; points: IRPathPoint[] }
  | { kind: 'spline'; points: IRPathPoint[] };

export type IRPath = {
  kind: 'path';
  name: string;
  primitive: IRPathPrimitive;
  span: SourceSpan;
};

export type IRSweep = {
  kind: 'sweep';
  objName: string;
  sketchName: string;
  pathName: string;
  orientation: 'default' | 'fixed' | 'binormal';
  material?: MaterialAppearance | null;
  span: SourceSpan;
};

export type IRSweepCut = {
  kind: 'sweep_cut';
  objName: string;
  sketchName: string;
  pathName: string;
  through: boolean;
  throughTarget?: string | null;
  depth: number | null;
  from: IRPlacement;
  orientation: 'default' | 'fixed' | 'binormal';
  span: SourceSpan;
};
