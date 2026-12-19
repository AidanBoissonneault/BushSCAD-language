import type { Expr } from '@bushscad/ir';
import type { Parser } from '../core/parser.js';

/** Paths, dimensions and placement must agree on which coordinates belong to a point. */
export function parsePointTuple2(p: Parser): [Expr, Expr] {
  p.expect('LPAREN');
  const x = p.parseExpr();
  p.expect('COMMA');
  const y = p.parseExpr();
  p.expect('RPAREN');
  return [x, y];
}
