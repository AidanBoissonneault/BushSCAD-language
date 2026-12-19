import type {
  DrawingOutputIR,
  IRPartBoundary,
  TopLevelStatement,
} from '@bushscad/ir';
import type { Deferred, EvalCtx } from './eval-types.js';
import { addError, childCtx, toSpan } from './eval-context.js';
import { evalEnvDecl, evalNum } from '../expressions/eval-expressions.js';
import { declareAnchorAlias } from '../references/eval-anchor-aliases.js';
import { emitSketchOp } from '../geometry/eval-op-emission.js';
import { bodyUsesThis } from '../statements/eval-body-this.js';
import { bodyRequiresParentContext } from '../statements/eval-body-parent-context.js';
import { collectBodyObjectNames } from '../statements/eval-body-object-names.js';
import { functionCallNameSpan } from '../statements/call/function-call-name-span.js';
import { evaluatePartMetadata } from '../metadata/eval-metadata.js';
import {
  evalAssertStmt,
  evalComponentBody,
  evalFunction,
  evalBodyStatements,
  evalBodyStmt,
  evalSharedStmt,
} from '../statements/eval-body-stmts.js';
import { evalPlace } from '../objects/eval-place.js';
import { evalFitDecl, evalUseLibrary } from '../objects/eval-fit.js';
import { evalJointDecl } from '../objects/eval-joint.js';
import { evalDrawingDecl } from '../drawing/eval-drawing.js';
import { evalVarValue } from '../references/eval-selector-vars.js';

type EvalTopState = {
  drawings?: DrawingOutputIR[];
  deferred: Deferred;
};

type TopHandler<K extends TopLevelStatement['kind']> = (
  stmt: Extract<TopLevelStatement, { kind: K }>,
  ctx: EvalCtx,
  state: EvalTopState,
) => void;

const TOP_HANDLERS: {
  [K in TopLevelStatement['kind']]?: TopHandler<K>;
} = {
  var: (stmt, ctx) => {
    ctx.values.set(stmt.name, evalVarValue(stmt.value, ctx));
  },
  env: (stmt, ctx) => {
    ctx.values.set(stmt.name, evalEnvDecl(stmt, ctx));
  },
  fontImport: evalFontImport,
  shapeImport: evalShapeImport,
  heal: evalHeal,
  defeature: evalDefeature,
  sketch: (stmt, ctx) => emitSketchOp(stmt, ctx, stmt.name),
  objCall: evalTopObjCall,
  fillet: (stmt, ctx, state) => evalBodyStmt(stmt, ctx, state.deferred),
  chamfer: (stmt, ctx, state) => evalBodyStmt(stmt, ctx, state.deferred),
  shell: (stmt, ctx, state) => evalBodyStmt(stmt, ctx, state.deferred),
  draft: (stmt, ctx, state) => evalBodyStmt(stmt, ctx, state.deferred),
  thread: (stmt, ctx, state) => evalBodyStmt(stmt, ctx, state.deferred),
  place: (stmt, ctx, state) =>
    evalPlace(stmt, ctx, state.deferred, { evalBodyStatements, evalFunction }),
  anchor: (stmt, ctx) => declareAnchorAlias(stmt.name, stmt.point, ctx),
  use: (stmt, ctx) => evalUseLibrary(stmt.library, ctx),
  part: (stmt, ctx) => evalPartStmt(stmt, ctx),
  assert: (stmt, ctx) => evalAssertStmt(stmt, ctx),
  fit: (stmt, ctx) => evalFitDecl(stmt, ctx),
  joint: (stmt, ctx) => evalJointDecl(stmt, ctx),
  drawing: (stmt, ctx, state) => {
    if (state.drawings) state.drawings.push(evalDrawingDecl(stmt, ctx));
  },
  import: evalImportedTopStatements,
  export: evalExportedTopStatement,
};

/** Shared operations must emit the same IR at file scope and inside a component. */
export function evalTopStmt(
  stmt: TopLevelStatement,
  ctx: EvalCtx,
  drawings?: DrawingOutputIR[],
  deferred: Deferred = [],
): void {
  if (evalSharedStmt(stmt, ctx)) return;
  TOP_HANDLERS[stmt.kind]?.(stmt as never, ctx, { drawings, deferred });
}

/** Font references need the resolved source and the kernel's virtual path. */
function evalFontImport(
  stmt: Extract<TopLevelStatement, { kind: 'fontImport' }>,
  ctx: EvalCtx,
): void {
  ctx.values.set(stmt.name, {
    kind: 'fontAsset',
    name: stmt.name,
    sourcePath: stmt.resolvedPath ?? stmt.path,
    fsPath: stmt.fsPath ?? `/fonts/imported/${stmt.name}`,
  });
}

/** Imported shapes can serve as both placement targets and reusable references. */
function evalShapeImport(
  stmt: Extract<TopLevelStatement, { kind: 'shapeImport' }>,
  ctx: EvalCtx,
): void {
  const sourcePath = stmt.resolvedPath ?? stmt.path;
  const format = shapeImportFormat(sourcePath);
  const fsPath = stmt.fsPath ?? `/shapes/imported/${stmt.name}.${format}`;
  ctx.names.set(stmt.name, stmt.name);
  ctx.refBases.set(stmt.name, stmt.name);
  ctx.ops.push({
    kind: 'importShape',
    name: stmt.name,
    fsPath,
    format,
    span: toSpan(stmt.span),
  });
}

/** Healing must target the emitted name when a declaration has been remapped. */
function evalHeal(
  stmt: Extract<TopLevelStatement, { kind: 'heal' }>,
  ctx: EvalCtx,
): void {
  const target = stmt.target ? (ctx.names.get(stmt.target) ?? stmt.target) : '';
  if (!target) return;
  ctx.ops.push({
    kind: 'heal',
    target,
    tolerance: evalNum(stmt.tolerance, ctx),
    span: toSpan(stmt.span),
  });
}

/** Thresholds are evaluated in the caller's units before the kernel sees them. */
function evalDefeature(
  stmt: Extract<TopLevelStatement, { kind: 'defeature' }>,
  ctx: EvalCtx,
): void {
  const target = stmt.target ? (ctx.names.get(stmt.target) ?? stmt.target) : '';
  if (!target) return;
  ctx.ops.push({
    kind: 'defeature',
    target,
    featureType: stmt.featureType,
    threshold: evalNum(stmt.threshold, ctx),
    span: toSpan(stmt.span),
  });
}

/** Imports share the caller's drawing and deferred queues to preserve source order. */
function evalImportedTopStatements(
  stmt: Extract<TopLevelStatement, { kind: 'import' }>,
  ctx: EvalCtx,
  state: EvalTopState,
): void {
  for (const resolved of stmt.resolved ?? []) {
    evalTopStmt(resolved, ctx, state.drawings, state.deferred);
  }
}

/** Export controls visibility across files. Public parts still emit at their declaration site. */
function evalExportedTopStatement(
  stmt: Extract<TopLevelStatement, { kind: 'export' }>,
  ctx: EvalCtx,
  state: EvalTopState,
): void {
  if (stmt.statement.kind === 'fn') {
    ctx.functions.set(stmt.statement.name, stmt.statement);
    return;
  }
  if (stmt.statement.kind === 'part') {
    ctx.components.set(stmt.statement.name, stmt.statement.body);
    evalPartStmt(stmt.statement, ctx, true);
    return;
  }
  evalTopStmt(stmt.statement, ctx, state.drawings, state.deferred);
}

function shapeImportFormat(path: string): 'step' | 'stl' {
  return path.toLowerCase().endsWith('.stl') ? 'stl' : 'step';
}

/** An assigned call exposes its first output under the caller's chosen name. */
function evalTopObjCall(
  stmt: Extract<TopLevelStatement, { kind: 'objCall' }>,
  ctx: EvalCtx,
): void {
  const fn = ctx.functions.get(stmt.call.name);
  if (!fn) {
    addError(ctx, `Unknown function '${stmt.call.name}'`, stmt.span);
    return;
  }
  const localDeferred: Deferred = [];
  const fnCtx = evalFunction(
    fn,
    stmt.call.args,
    stmt.call.namedArgs,
    ctx,
    localDeferred,
    null,
    null,
    stmt.span,
    functionCallNameSpan(stmt.call),
  );
  for (const op of localDeferred) ctx.ops.push(op);
  const objNames = collectBodyObjectNames(fn.body, ctx.bodyNameFacts);
  if (objNames.length > 0) {
    ctx.names.set(stmt.name, fnCtx.names.get(objNames[0]) ?? objNames[0]);
  }
}

/** An exported part must stand alone. Only reusable references can wait for a parent face. */
function evalPartStmt(
  stmt: Extract<TopLevelStatement, { kind: 'part' }>,
  ctx: EvalCtx,
  exported = false,
): void {
  const usesThis = bodyUsesThis(stmt.body);
  if (exported && (usesThis || bodyRequiresParentContext(stmt.body))) {
    addError(
      ctx,
      `Exported part '${stmt.name}' requires placement context; use 'export ref ${stmt.name} { ... }' for hidden reusable geometry`,
      stmt.span,
    );
    return;
  }
  if (usesThis) {
    return;
  }
  const partCtx = childCtx(ctx);
  const metadata = evaluatePartMetadata(stmt.body, partCtx);
  const color = metadata.color;
  ctx.ops.push({
    kind: 'part',
    name: stmt.name,
    color,
    span: toSpan(stmt.span),
  } satisfies IRPartBoundary);
  partCtx.activeColor = color ?? ctx.activeColor;
  partCtx.activeMaterial = metadata.material;
  partCtx.activePartName = stmt.name;
  evalComponentBody(stmt.body, partCtx);
  ctx.partsSnapshot.set(stmt.name, {
    names: partCtx.names,
    tags: partCtx.tags,
  });
}
