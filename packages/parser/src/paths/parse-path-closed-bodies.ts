import type {
  Expr,
  PathClosedBodyDecl,
  PathIgnoredClosedBodyDecl,
} from '@bushscad/ir';
import type { Parser } from '../core/parser.js';
import { expectName, isNameToken } from '../expressions/parse-names.js';
import { missingPoint, parseExprList } from './parse-path-points.js';

/** A closed body names a region without moving the segment cursor. */
export function parseClosedBodyDecl(
  p: Parser,
  closedBodies: PathClosedBodyDecl[],
): boolean {
  if (!isNameToken(p.peek()) || p.peek(1).kind !== 'ASSIGN') return false;
  if (p.peek(2).kind !== 'IDENT' || p.peek(2).value !== 'closed') return false;
  const start = p.peek().span;
  const name = expectName(p).value;
  p.expect('ASSIGN');
  p.advance();
  const point = parseClosedPointArgs(p, 'closed');
  closedBodies.push({
    kind: 'closedBody',
    name,
    point,
    span: p.spanFrom(start),
  });
  return true;
}

/** Exclusions select a region without introducing a body name. */
export function parseIgnoredClosedBodyDecl(
  p: Parser,
  ignoredClosedBodies: PathIgnoredClosedBodyDecl[],
): boolean {
  if (p.peek().kind !== 'IDENT' || p.peek().value !== 'ignoreClosed') {
    return false;
  }
  const start = p.advance().span;
  const point = parseClosedPointArgs(p, 'ignoreClosed');
  ignoredClosedBodies.push({
    kind: 'ignoredClosedBody',
    point,
    span: p.spanFrom(start),
  });
  return true;
}

/** Invalid coordinates point at the closing delimiter before it is consumed. */
function parseClosedPointArgs(
  p: Parser,
  callName: 'closed' | 'ignoreClosed',
): [Expr, Expr] {
  p.expect('LPAREN');
  const args = parseExprList(p);
  let point: [Expr, Expr];
  if (args.length === 2) point = args as [Expr, Expr];
  else if (args.length === 1 && args[0].kind === 'tuple')
    point = [args[0].x, args[0].y];
  else {
    p.addError(
      `${callName}() expects ${callName}(x, y) or ${callName}((x, y)).`,
      p.peek().span,
    );
    point = missingPoint(p);
  }
  p.expect('RPAREN');
  return point;
}
