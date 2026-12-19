import type { DrawingOutputIR, Program } from '@bushscad/ir';
import { emptyMaterialContext } from '@bushscad/ir';
import type {
  Deferred,
  EvalCtx,
  EvaluateOptions,
  EvaluateResult,
} from './eval-types.js';
import { unitToMm } from '../expressions/eval-expressions.js';
import { evalTopStmt } from './eval-top-stmt.js';
import {
  annotateCacheContext,
  cacheContextKey,
  fresh,
} from './eval-context.js';
import { evalObjOp } from '../geometry/eval-op-emission.js';
import { prepareProgram } from './eval-program-analysis.js';
import { buildInteractionProvenance } from '../metadata/eval-interaction-provenance.js';

/** Register forward references before emitting operations, then link selections only after all deferred operations are present. */
export function evaluate(
  ast: Program,
  options: EvaluateOptions = {},
): EvaluateResult {
  const baseUnitMm = unitToMm(
    (ast.baseUnit ?? 'mm') as 'mm' | 'cm' | 'm' | 'in' | 'ft',
  );

  const ctx: EvalCtx = {
    workplane: ast.workplane ?? 'XY',
    bodyNameFacts: new WeakMap(),
    values: new Map(),
    names: new Map(),
    components: new Map(),
    functions: new Map(),
    sketches: new Map(),
    sketchComponentMembers: new Set(),
    sketchPlacements: new Map(),
    sketchExplicitPlacements: new Map(),
    surfaceBoundSketches: new Map(),
    surfaceBoundSketchUses: new Map(),
    faceMetrics: new Map(),
    solidMetrics: new Map(),
    plantAnchors: new Map(),
    spatialAliases: new Map(),
    tags: new Map(),
    placedInstanceRoots: new Map(),
    thisContext: null,
    autoContext: null,
    autoAxis: null,
    autoGroups: null,
    autoValues: null,
    activePlacement: null,
    activeColor: null,
    activeMaterial: null,
    objectColorOverrides: new Map(),
    objectMaterialOverrides: new Map(),
    activePartName: null,
    partsSnapshot: new Map(),
    materialScopes: [],
    materialContext: options.materials ?? emptyMaterialContext(),
    baseUnitMm,
    envOverrides: new Map(Object.entries(options.env ?? {})),
    ops: [],
    interactionInvocations: [],
    errors: [],
    counter: { n: 0 },
    modifierBatchCounter: { n: 0 },
    holeRecipes: new Map(),
    cutThreads: new Map(),
    refBases: new Map(),
    inlineObjectReferences: new WeakMap(),
    evaluateInlineObjectOperation: (operation, activeCtx) =>
      evalObjOp(fresh(activeCtx, '__inline-operation'), operation, activeCtx),
    activeProcessProfile: null,
    fitDecls: new Map(),
    emitHardwareVisuals: options.showHardwareVisuals ?? true,
    cacheContextSpans: new Set(
      (options.cacheContextSpans ?? []).map(cacheContextKey),
    ),
  };

  prepareProgram(ast, ctx);

  const drawingOutputs: DrawingOutputIR[] = [];
  const topLevelDeferred: Deferred = [];
  for (const stmt of ast.statements) {
    evalTopStmt(stmt, ctx, drawingOutputs, topLevelDeferred);
  }
  for (const op of topLevelDeferred) ctx.ops.push(op);
  annotateCacheContext(ctx.ops, 0, ctx);

  const parts: string[] = [];
  for (const op of ctx.ops) if (op.kind === 'part') parts.push(op.name);

  return {
    program: {
      ops: ctx.ops,
      parts,
      baseUnitMm,
      workplane: ast.workplane ?? 'XY',
      interaction: buildInteractionProvenance(
        ast.span.file,
        ctx.ops,
        ast,
        ctx.interactionInvocations,
      ),
    },
    drawings: { drawings: drawingOutputs },
    errors: ctx.errors,
  };
}
