import type { ComponentBody, Program, TopLevelStatement } from '@bushscad/ir';
import type { EvalCtx } from './eval-types.js';

/** Forward calls and overrides must see the same imported declarations before
 * any statements run. Report unmatched overrides in the caller's order. */
export function prepareProgram(ast: Program, ctx: EvalCtx): void {
  const unmatched = new Set(ctx.envOverrides.keys());
  // Import and export wrappers must not create a new declaration scope.
  function visit(stmt: TopLevelStatement): void {
    if (stmt.kind === 'import') {
      for (const resolved of stmt.resolved ?? []) visit(resolved);
    } else if (stmt.kind === 'export') visit(stmt.statement);
    else register(stmt, ctx, unmatched);
  }
  for (const stmt of ast.statements) visit(stmt);
  const { file, line, col } = ast.span;
  for (const name of unmatched) {
    ctx.errors.push({
      message: `Unknown env override '${name}'`,
      span: { file, line, col },
    });
  }
}

/** Extended references depend on earlier evaluation results. Only standalone
 * components are available for forward calls. */
function register(
  stmt: TopLevelStatement,
  ctx: EvalCtx,
  unmatched: Set<string>,
): void {
  switch (stmt.kind) {
    case 'env':
      unmatched.delete(stmt.name);
      return;
    case 'refPart':
      if (!stmt.extends) ctx.components.set(stmt.name, stmt.body);
      return;
    case 'part':
      ctx.components.set(stmt.name, stmt.body);
      break;
    case 'fn':
      ctx.functions.set(stmt.name, stmt);
      break;
    default:
      return;
  }
  if (unmatched.size) matchBodyOverrides(stmt.body, unmatched);
}

/** Even a declaration in an untaken branch makes its override valid. */
function matchBodyOverrides(body: ComponentBody, unmatched: Set<string>): void {
  for (const stmt of body.statements) {
    if (!unmatched.size) return;
    if (stmt.kind === 'env') unmatched.delete(stmt.name);
    else if (
      stmt.kind === 'fn' ||
      stmt.kind === 'return' ||
      stmt.kind === 'for'
    )
      matchBodyOverrides(stmt.body, unmatched);
    else if (stmt.kind === 'if') {
      matchBodyOverrides(stmt.then, unmatched);
      if (stmt.else) matchBodyOverrides(stmt.else, unmatched);
    }
  }
}
