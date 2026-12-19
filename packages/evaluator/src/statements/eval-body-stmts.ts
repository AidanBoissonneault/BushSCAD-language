import type { ComponentBody, ComponentStatement } from '@bushscad/ir';
import type { Deferred, EvalCtx } from '../core/eval-types.js';
import {
  addError,
  annotateCacheContext,
  childCtx,
} from '../core/eval-context.js';
import { collectBodyObjectNames } from './eval-body-object-names.js';
import { evalPlace } from '../objects/eval-place.js';
import { evalForBodyControlFlow } from './for/eval-for-body-control-flow.js';
import { evalIfBodyControlFlow } from './if/eval-if-body-control-flow.js';
import { evalCallStatementImpl } from './call/eval-call-statement.js';
import { functionCallNameSpan } from './call/function-call-name-span.js';
import { evalFunctionImpl } from './fn/eval-function.js';
import { evalSharedStmt } from './eval-shared-statements.js';
import { evalBodySimpleStmt } from './eval-body-simple-stmts.js';
import { evalBodyModifierStmt } from './eval-body-modifier-stmts.js';

export { evalAssertStmt, evalSharedStmt } from './eval-shared-statements.js';

const bodyEvaluators = {
  evalBodyStatements,
  evalBodyStmt,
};

/** Inject the body dispatchers here to keep recursive calls out of the module import graph. */
export const evalFunction: Parameters<typeof evalPlace>[3]['evalFunction'] = (
  ...args
) => evalFunctionImpl(...args, bodyEvaluators);

/** Body statements share a deferred queue so draft operations follow their targets. */
export function evalBodyStatements(
  body: ComponentBody,
  ctx: EvalCtx,
  deferred: Deferred,
): void {
  for (const stmt of body.statements) {
    evalBodyStmt(stmt, ctx, deferred);
  }
}

/** All dispatch paths must preserve the bindings visible at the originating statement. */
export function evalBodyStmt(
  stmt: ComponentStatement,
  ctx: EvalCtx,
  deferred: Deferred,
): void {
  const opStart = ctx.ops.length;
  const deferredStart = deferred.length;
  try {
    if (evalSharedStmt(stmt, ctx)) return;
    if (evalBodySimpleStmt(stmt, ctx)) return;
    if (evalBodyModifierStmt(stmt, ctx, deferred)) return;
    switch (stmt.kind) {
      case 'objCall': {
        const fn = ctx.functions.get(stmt.call.name);
        if (!fn) {
          addError(ctx, `Unknown function '${stmt.call.name}'`, stmt.span);
          break;
        }
        const fnCtx = evalFunction(
          fn,
          stmt.call.args,
          stmt.call.namedArgs,
          ctx,
          deferred,
          ctx.activePlacement,
          ctx.thisContext,
          stmt.span,
          functionCallNameSpan(stmt.call),
        );
        const objNames = collectBodyObjectNames(fn.body, ctx.bodyNameFacts);
        if (objNames.length > 0) {
          const irName = fnCtx.names.get(objNames[0]) ?? objNames[0];
          ctx.names.set(stmt.name, irName);
        }
        break;
      }

      case 'callStmt':
        evalCallStatementImpl(stmt, ctx, deferred, bodyEvaluators);
        break;

      case 'for':
        evalForBodyControlFlow(stmt, ctx, deferred, evalBodyStatements);
        break;

      case 'if':
        evalIfBodyControlFlow(stmt, ctx, deferred, evalBodyStatements);
        break;

      case 'place':
        evalPlace(stmt, ctx, deferred, { evalBodyStatements, evalFunction });
        break;
    }
  } finally {
    annotateCacheContext(ctx.ops, opStart, ctx);
    annotateCacheContext(deferred, deferredStart, ctx);
  }
}

/** Component-local names and material scopes must not leak into the caller. */
export function evalComponentBody(
  body: ComponentBody,
  parentCtx: EvalCtx,
  materialScope?: string,
): void {
  const ctx = childCtx(parentCtx);
  if (materialScope) ctx.materialScopes.push(materialScope);
  const deferred: Deferred = [];
  evalBodyStatements(body, ctx, deferred);
  for (const op of deferred) ctx.ops.push(op);
}
