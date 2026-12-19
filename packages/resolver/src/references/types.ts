import type { Expr, FaceRef } from '@bushscad/ir';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';

/** Passing expression resolution into the reference layer avoids a runtime import cycle. */
export type ResolveExprFn = (expr: Expr, scope: Scope, state: State) => void;

/** Syntax-derived parts can be reused across name and consumer checks. Keep
 * this temporary state off the source AST and out of other resolution runs. */
export type SelectorTarget = {
  ref: FaceRef;
  parts?: readonly string[];
};
