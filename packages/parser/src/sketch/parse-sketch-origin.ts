import type { Expr, SketchOrigin } from '@bushscad/ir';
import type { Parser } from '../core/parser.js';

export const SKETCH_ORIGINS = ['center', 'corner'] as const;

/** Both quoted and bare origins must resolve to the same two values. */
export function parseOriginExpr(
  p: Parser,
  callName: string,
  expr: Expr | undefined,
): SketchOrigin | undefined {
  if (!expr) return undefined;
  const value =
    expr.kind === 'identifier'
      ? expr.name
      : expr.kind === 'string'
        ? expr.value
        : '';
  if (value === 'center' || value === 'corner') return value;
  p.addError(`${callName}() origin must be center or corner`, expr.span);
  return undefined;
}

export function isBareOriginToken(p: Parser): boolean {
  return (
    p.peek().kind === 'IDENT' &&
    (p.peek().value === 'center' || p.peek().value === 'corner')
  );
}

export function parseBareOrigin(p: Parser): SketchOrigin {
  return p.advance().value as SketchOrigin;
}
