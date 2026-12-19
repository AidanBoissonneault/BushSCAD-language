import type {
  ASTSourceSpan,
  SourceSpan,
  IROp,
  IRPlacement,
} from '@bushscad/ir';
import type { EvalCtx, FaceMetrics } from './eval-types.js';

/** Bindings stay lexical, but generated loop references must remain usable after the iteration ends. */
export function childCtx(
  ctx: EvalCtx,
  scope: 'local' | 'iteration' = 'local',
): EvalCtx {
  return {
    ...ctx,
    values: new Map(ctx.values),
    names: new Map(ctx.names),
    components: new Map(ctx.components),
    functions: new Map(ctx.functions),
    sketches: new Map(ctx.sketches),
    sketchComponentMembers: new Set(ctx.sketchComponentMembers),
    sketchPlacements: new Map(ctx.sketchPlacements),
    sketchExplicitPlacements: new Map(ctx.sketchExplicitPlacements),
    surfaceBoundSketches: new Map(ctx.surfaceBoundSketches),
    faceMetrics: new Map(ctx.faceMetrics),
    solidMetrics: new Map(ctx.solidMetrics),
    plantAnchors:
      scope === 'iteration' ? ctx.plantAnchors : new Map(ctx.plantAnchors),
    spatialAliases: new Map(ctx.spatialAliases),
    placedInstanceRoots: new Map(ctx.placedInstanceRoots),
    objectColorOverrides: new Map(ctx.objectColorOverrides),
    objectMaterialOverrides: new Map(ctx.objectMaterialOverrides),
    materialScopes: [...ctx.materialScopes],
    holeRecipes: new Map(ctx.holeRecipes),
    cutThreads: new Map(ctx.cutThreads),
    refBases: scope === 'iteration' ? ctx.refBases : new Map(ctx.refBases),
    inlineObjectReferences: new WeakMap(),
  };
}

/** File and line together distinguish breakpoints in imported modules. */
export function cacheContextKey({
  file,
  line,
}: Pick<SourceSpan, 'file' | 'line'>): string {
  return `${file}\0${line}`;
}

/** Inner scopes annotate first. Never replace their loop bindings when the
 * enclosing statement later visits the same emitted or deferred operation. */
export function annotateCacheContext(
  operations: IROp[],
  startIndex: number,
  ctx: EvalCtx,
): void {
  if (!ctx.cacheContextSpans.size) return;
  for (let index = startIndex; index < operations.length; index++) {
    const operation = operations[index];
    if (
      !operation ||
      operation.cacheContext ||
      !ctx.cacheContextSpans.has(cacheContextKey(operation.span))
    )
      continue;
    const cacheContext = captureScalarCacheContext(ctx.values);
    if (Object.keys(cacheContext).length)
      operations[index] = { ...operation, cacheContext };
  }
}

/** Breakpoint conditions can only consume scalar values. */
function captureScalarCacheContext(
  values: ReadonlyMap<string, unknown>,
): Record<string, number | string | boolean> {
  const result: Record<string, number | string | boolean> = {};
  for (const [name, value] of values) {
    if (
      typeof value === 'number' ||
      typeof value === 'string' ||
      typeof value === 'boolean'
    )
      result[name] = value;
  }
  return result;
}

/** Keep diagnostics in evaluation order even when nested scopes share the error list. */
export function addError(
  ctx: EvalCtx,
  message: string,
  span: ASTSourceSpan,
): void {
  ctx.errors.push({ message, span: toSpan(span) });
}

/** IR consumers need a stable source range independent of the mutable AST. */
export function toSpan(span: ASTSourceSpan): SourceSpan {
  return {
    file: span.file,
    line: span.line,
    col: span.col,
    endLine: span.endLine,
    endCol: span.endCol,
  };
}

/** A program-wide counter prevents repeated declarations from colliding after expansion. */
export function fresh(ctx: EvalCtx, base: string): string {
  return `${base}_${ctx.counter.n++}`;
}

const DIRECT_FACES = new Set([
  'top',
  'bottom',
  'front',
  'back',
  'left',
  'right',
]);

/** Inner, outer and side selectors use the dimensions of the underlying principal face. */
export function normalizeFaceLabel(label: string): string {
  const [owner, first, second, third] = label.split('.', 4);
  const nested = first === 'outer' || first === 'inner';
  const candidate = nested ? second : first;
  const face = candidate === 'side' ? (nested ? third : second) : candidate;
  return face && DIRECT_FACES.has(face) ? `${owner}.${face}` : label;
}

/** Unknown faces must remain unresolved rather than inheriting unrelated dimensions. */
export function metricsForPlacement(
  ctx: EvalCtx,
  placement: IRPlacement,
): FaceMetrics | null {
  return ctx.faceMetrics.get(normalizeFaceLabel(placement.faceRef)) ?? null;
}
