import type { Expr, ThroughTarget, RepeatableSpatialRef } from '@bushscad/ir';
import type { Parser } from '../core/parser.js';
interface ThroughDepthFrom {
  through: ThroughTarget;
  depth: Expr | null;
  from: RepeatableSpatialRef | null;
}

/** A label after through belongs to the next argument, so only an unlabeled name identifies a body. */
export function parseThroughDepthFrom(p: Parser): ThroughDepthFrom {
  let through: ThroughTarget = null;
  let depth: Expr | null = null;

  if (p.check('THROUGH')) {
    const throughSpan = p.advance().span;
    through =
      p.peek().kind === 'IDENT' && p.peek(1).kind !== 'COLON'
        ? {
            kind: 'namedThrough',
            name: p.advance().value,
            span: p.spanFrom(throughSpan),
          }
        : { kind: 'inferredThrough', span: p.spanFrom(throughSpan) };
  } else {
    depth = tryParseNamedDepth(p) ?? p.parseExpr();
  }

  const from = p.eat('COMMA') ? p.parsePlacement() : null;
  return { through, depth, from };
}

/** A variable named depth is still a valid positional expression without a colon. */
export function tryParseNamedDepth(p: Parser): Expr | null {
  if (
    p.peek().kind === 'IDENT' &&
    p.peek().value === 'depth' &&
    p.peek(1).kind === 'COLON'
  ) {
    p.advance();
    p.expect('COLON');
    return p.parseExpr();
  }
  return null;
}
