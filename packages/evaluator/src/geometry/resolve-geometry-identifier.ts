import type { EvalCtx } from '../core/eval-types.js';

/** Resolves a geometry identifier through the evaluator's current name scope. */
export function resolveGeometryIdentifier(name: string, ctx: EvalCtx): string {
  return ctx.names.get(name) ?? name;
}
