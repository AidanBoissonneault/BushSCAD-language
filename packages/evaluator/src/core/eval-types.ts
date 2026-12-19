import type {
  IRPlacement,
  IRFontRef,
  IRFit,
  MaterialAppearance,
  MaterialContext,
  CompileError,
  IROp,
  IRPrimitive,
  IRDraft,
  SourceSpan,
  ComponentBody,
  FnDecl,
  AutoExpr,
  Workplane,
  FaceRef,
  ObjectOperation,
} from '@bushscad/ir';

export type EvaluateResult = {
  program: import('@bushscad/ir').IRProgram;
  drawings: import('@bushscad/ir').DrawingProgram;
  errors: CompileError[];
};

export type EnvOverrideValue = number | string | boolean | EnvOverrideValue[];

export type EvaluateOptions = {
  env?: Record<string, EnvOverrideValue>;
  materials?: MaterialContext;
  showHardwareVisuals?: boolean;
  /** Source locations whose loop bindings are needed by conditional cache breakpoints. */
  cacheContextSpans?: readonly Pick<SourceSpan, 'file' | 'line'>[];
};

/** Keep both spans so selection can distinguish a call expression from its name. */
export type InteractionInvocationTrace = {
  name: string;
  span: SourceSpan;
  linkSpan: SourceSpan;
  outputNames: string[];
};

/** Placements are values so lists can retain @ expressions until use. */
export type EvalValue =
  | number
  | string
  | boolean
  | EvalValue[]
  | readonly [number, number]
  | IRPlacement
  | FaceRefValue
  | Exclude<IRFontRef, string>;

export type FaceRefValue = {
  kind: 'faceRefValue';
  label: string;
};

export interface FaceMetrics {
  width: number;
  height: number;
  area: number;
  normal: string;
  center: IRPlacement;
}

export type AnchorFaceDir =
  'top' | 'bottom' | 'front' | 'back' | 'left' | 'right';

export interface SolidMetrics {
  width: number;
  height: number;
  depth: number;
}

export type AnchorMetadata = NonNullable<IRPlacement['anchor']>;

export type PlantAnchorInfo = AnchorMetadata & {
  faceName?: string;
};

/** Snapshot of a part's resolved name/tag maps, kept for external member access. */
export type PartSnapshot = {
  names: Map<string, string>;
  tags: Map<string, FaceRefValue>;
};

/** Per-evaluation memoization avoids retaining ASTs between compilations. */
export type BodyNameFacts = {
  localNames: readonly string[];
  objectNames: readonly string[];
};

/** Lexical scopes isolate bindings while sharing emitted operations, diagnostics and identity counters. */
export interface EvalCtx {
  workplane: Workplane;
  bodyNameFacts: WeakMap<ComponentBody, BodyNameFacts>;
  values: Map<string, EvalValue>;
  names: Map<string, string>; // AST sketch/obj name → IR name (mangled in loops)
  components: Map<string, ComponentBody>;
  functions: Map<string, FnDecl>;
  sketches: Map<string, IRPrimitive>;
  sketchComponentMembers: Set<string>;
  sketchPlacements: Map<string, IRPlacement | null>;
  sketchExplicitPlacements: Map<string, boolean>;
  surfaceBoundSketches: Map<string, IRPlacement>;
  surfaceBoundSketchUses: Map<string, number>;
  faceMetrics: Map<string, FaceMetrics>;
  solidMetrics: Map<string, SolidMetrics>;
  plantAnchors: Map<string, PlantAnchorInfo>;
  spatialAliases: Map<string, IRPlacement>;
  tags: Map<string, FaceRefValue>;
  placedInstanceRoots: Map<string, string>;
  thisContext: FaceMetrics | null;
  autoContext: { x?: number; y?: number } | null;
  autoAxis: 'x' | 'y' | null;
  autoGroups: Map<AutoExpr, number> | null; // within-loop: `auto` node → group index
  autoValues: number[] | null;
  activePlacement: IRPlacement | null;
  activeColor: string | null;
  activeMaterial: MaterialAppearance | null;
  objectColorOverrides: Map<string, string>;
  objectMaterialOverrides: Map<string, MaterialAppearance>;
  activePartName: string | null;
  partsSnapshot: Map<string, PartSnapshot>;
  materialScopes: string[];
  materialContext: MaterialContext;
  baseUnitMm: number;
  envOverrides: Map<string, EnvOverrideValue>;
  ops: IROp[];
  interactionInvocations: InteractionInvocationTrace[];
  errors: CompileError[];
  counter: { n: number };
  modifierBatchCounter: { n: number };
  holeRecipes: Map<string, HoleStep[]>;
  cutThreads: Map<string, ThreadTargetInfo>;
  refBases: Map<string, string>; // ref name → IR shape name (for ref-extends placement)
  inlineObjectReferences: WeakMap<FaceRef, string>;
  evaluateInlineObjectOperation: (
    operation: ObjectOperation,
    ctx: EvalCtx,
  ) => string;
  activeProcessProfile: string | null;
  fitDecls: Map<string, IRFit>; // fitName → resolved IRFit, for fit_ok() lookup
  emitHardwareVisuals: boolean;
  cacheContextSpans: ReadonlySet<string>;
}

/** Drafts need the completed body before they can modify its faces. */
export type Deferred = IRDraft[];

export function isIRPlacement(v: EvalValue | undefined): v is IRPlacement {
  return (
    typeof v === 'object' &&
    v !== null &&
    !Array.isArray(v) &&
    !('0' in v) &&
    'faceRef' in v
  );
}

export function isFaceRefValue(v: EvalValue | undefined): v is FaceRefValue {
  return (
    typeof v === 'object' &&
    v !== null &&
    !Array.isArray(v) &&
    'kind' in v &&
    v.kind === 'faceRefValue'
  );
}

export function isPointTuple(
  v: EvalValue | undefined,
): v is readonly [number, number] {
  return (
    Array.isArray(v) &&
    v.length >= 2 &&
    typeof v[0] === 'number' &&
    typeof v[1] === 'number'
  );
}

/** Diagnostics use language-level names for values that JavaScript reports as objects. */
export function valueType(v: EvalValue): string {
  if (isFaceRefValue(v)) return 'face reference';
  return Array.isArray(v) ? 'list' : typeof v;
}

export function isIRFontAssetRef(
  v: EvalValue | undefined,
): v is Exclude<IRFontRef, string> {
  return (
    typeof v === 'object' &&
    v !== null &&
    !Array.isArray(v) &&
    'kind' in v &&
    v.kind === 'fontAsset'
  );
}

/** One sketch+cut step within a hole operation, stored so patterns can repeat it. */
export type HoleStep = {
  sketchIrName: string;
  objIrName: string;
  diameterMm: number;
  through: boolean;
  throughTarget: string | null;
  depthMm: number | null;
  placement: IRPlacement;
  span: SourceSpan;
};

/** Placement and axial depth retained so internal thread geometry follows the cut. */
type ThreadTargetInfo = {
  placement: IRPlacement;
  depthMm: number | null;
};

export type ParsedAnchorLabel = {
  objName: string;
  face?: AnchorFaceDir;
  namedFace?: string;
  subRef?: 'center' | 'corner' | 'edge';
  cornerArg?: string;
  edgeArg?: string;
};
