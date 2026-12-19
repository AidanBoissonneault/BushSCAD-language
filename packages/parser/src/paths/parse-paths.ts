import type { PathDecl, PathPrimitive, Point3D } from '@bushscad/ir';
import type { Parser } from '../core/parser.js';
import { expectName } from '../expressions/parse-names.js';

/** Keep the full declaration span separate from the primitive shared with inline paths. */
export function parsePath(p: Parser): PathDecl {
  const start = p.advance().span;
  const name = expectName(p).value;
  p.expect('ASSIGN');
  const primitive = parsePathPrimitive(p);
  p.requireSemi();
  return { kind: 'path', name, primitive, span: p.spanFrom(start) };
}

/** Both path kinds require three coordinates per point, including inline sweep paths. */
export function parsePathPrimitive(p: Parser): PathPrimitive {
  const tok = p.advance();
  if (tok.value !== 'polyline' && tok.value !== 'spline') {
    p.fail(`Expected polyline or spline, got '${tok.value}'`, tok.span);
  }
  const kind = tok.value;
  p.expect('LPAREN');
  p.expect('LBRACKET');
  const points: Point3D[] = [];
  while (!p.check('RBRACKET', 'EOF')) {
    points.push(parsePoint3D(p));
    p.eat('COMMA');
  }
  p.expect('RBRACKET');
  p.expect('RPAREN');
  return { kind, points, span: p.spanFrom(tok.span) };
}

function parsePoint3D(p: Parser): Point3D {
  p.expect('LPAREN');
  const x = p.parseExpr();
  p.expect('COMMA');
  const y = p.parseExpr();
  p.expect('COMMA');
  const z = p.parseExpr();
  p.expect('RPAREN');
  return { x, y, z };
}
