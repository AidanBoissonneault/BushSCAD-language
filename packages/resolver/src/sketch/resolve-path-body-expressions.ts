import type { PathBodyExpression, PathSketchPrimitive } from '@bushscad/ir';
import { addError } from '../core/errors.js';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';
import { resolveSketchPoint } from './resolve-points.js';

/** Path features are visible throughout the sketch, but named bodies can
 * only refer to earlier aliases. Restore source order across the AST's
 * separate lists without sorting any of the caller's arrays in place. */
export function resolvePathBodyExpressions(
  path: PathSketchPrimitive,
  segments: ReadonlySet<string>,
  scope: Scope,
  state: State,
): void {
  if (
    path.closedBodies.length ||
    path.bodyExpressions.length ||
    path.ignoredBodyExpressions.length
  ) {
    resolveDeclarations(path, segments, scope, state);
  }
  for (const declaration of path.ignoredClosedBodies) {
    resolveSketchPoint(declaration.point, scope, state);
  }
}

/** Ignored expressions can use a prior name but never introduce one.
 * Point-based and expression-based bodies share the same namespace. */
function resolveDeclarations(
  path: PathSketchPrimitive,
  segments: ReadonlySet<string>,
  scope: Scope,
  state: State,
): void {
  const aliases = new Set<string>();
  const declarations = [
    ...path.closedBodies,
    ...path.bodyExpressions,
    ...path.ignoredBodyExpressions,
  ];
  declarations.sort(
    (a, b) => a.span.line - b.span.line || a.span.col - b.span.col,
  );
  for (const declaration of declarations) {
    if (declaration.kind === 'ignoredBodyExpression') {
      resolveBodyExpression(declaration.expression, aliases, segments, state);
      continue;
    }
    if (aliases.has(declaration.name)) {
      addError(
        state,
        `Duplicate closed body '${declaration.name}'`,
        declaration.span,
      );
    }
    if (declaration.kind === 'closedBody') {
      resolveSketchPoint(declaration.point, scope, state);
    } else {
      resolveBodyExpression(declaration.expression, aliases, segments, state);
    }
    aliases.add(declaration.name);
  }
}

/** All Boolean operators validate both operands in source order. Keep
 * pending right operands off the call stack for long chains of bodies. */
function resolveBodyExpression(
  expression: PathBodyExpression,
  aliases: ReadonlySet<string>,
  segments: ReadonlySet<string>,
  state: State,
): void {
  if (expression.kind !== 'pathBodyBoolean') {
    return resolveBodyName(expression, aliases, segments, state);
  }
  if (
    expression.left.kind !== 'pathBodyBoolean' &&
    expression.right.kind !== 'pathBodyBoolean'
  ) {
    resolveBodyName(expression.left, aliases, segments, state);
    return resolveBodyName(expression.right, aliases, segments, state);
  }
  let node: PathBodyExpression | undefined = expression;
  const pending: PathBodyExpression[] = [];
  while (node) {
    while (node.kind === 'pathBodyBoolean') {
      pending.push(node.right);
      node = node.left;
    }
    resolveBodyName(node, aliases, segments, state);
    node = pending.pop();
  }
}

/** An explicit loop always selects a path feature, even when a body
 * alias with that name is already visible. */
function resolveBodyName(
  node: Exclude<PathBodyExpression, { kind: 'pathBodyBoolean' }>,
  aliases: ReadonlySet<string>,
  segments: ReadonlySet<string>,
  state: State,
): void {
  if (node.kind === 'pathBodyRef' && aliases.has(node.name)) return;
  const name = node.kind === 'pathBodyRef' ? node.name : node.featureName;
  if (!segments.has(name))
    addError(state, `Unknown path body or feature '${name}'`, node.span);
}
