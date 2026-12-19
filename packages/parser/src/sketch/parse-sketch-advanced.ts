import type {
  ASTSourceSpan,
  Expr,
  SketchPrimitive,
  UnsupportedSketchPrimitive,
} from '@bushscad/ir';
import type { Parser } from '../core/parser.js';
import { markPlaceholder } from './parse-compact-sketch-dimensions.js';

import type { SketchExpressionParser } from './sketch-expression-parser.js';

const IDENT_CALLS = new Set([
  'construction',
  'ellipse',
  'spline',
  'project',
  'trim',
  'extend',
]);

/** These words can still be sketch names when no call follows. */
export function isAdvancedSketchCall(p: Parser): boolean {
  if (p.peek(1).kind !== 'LPAREN') return false;
  if (p.peek().kind === 'FILLET' || p.peek().kind === 'OFFSET') return true;
  return p.peek().kind === 'IDENT' && IDENT_CALLS.has(p.peek().value);
}

/** Nested sketch operations own their inner expression before any outer boolean operators bind. */
export function parseAdvancedSketchCall(
  p: Parser,
  parseSketchExpression: SketchExpressionParser,
): SketchPrimitive {
  const token = p.advance();
  const start = token.span;
  const operation =
    token.kind === 'IDENT' ? token.value : token.kind.toLowerCase();
  if (operation === 'ellipse') return parseEllipseCall(p, start);
  if (operation === 'spline') return parseSplineCall(p, start);
  if (
    operation !== 'construction' &&
    operation !== 'offset' &&
    operation !== 'fillet'
  )
    return parseUnsupportedCall(p, operation, start);
  p.expect('LPAREN');
  const primitive = parseSketchExpression(p);
  if (operation === 'construction') {
    p.expect('RPAREN');
    return { kind: 'sketchConstruction', primitive, span: p.spanFrom(start) };
  }
  p.expect('COMMA');
  const amount = p.parseExpr();
  p.expect('RPAREN');
  const span = p.spanFrom(start);
  return operation === 'offset'
    ? { kind: 'sketchOffset', primitive, distance: amount, span }
    : { kind: 'sketchFillet', primitive, radius: amount, span };
}

function parseEllipseCall(p: Parser, start: ASTSourceSpan): SketchPrimitive {
  p.expect('LPAREN');
  const width = p.parseExpr();
  p.expect('COMMA');
  const height = p.parseExpr();
  p.expect('RPAREN');
  const primitive: Extract<SketchPrimitive, { kind: 'ellipse' }> = {
    kind: 'ellipse',
    width,
    height,
    span: p.spanFrom(start),
  };
  markPlaceholder(primitive, 'width', width);
  markPlaceholder(primitive, 'height', height);
  return primitive;
}

function parseSplineCall(p: Parser, start: ASTSourceSpan): SketchPrimitive {
  p.expect('LPAREN');
  const points = exprToPointList(p.parseExpr());
  p.expect('RPAREN');
  return { kind: 'splineSketch', points, span: p.spanFrom(start) };
}

function exprToPointList(expr: Expr): [Expr, Expr][] {
  if (expr.kind !== 'list') return [];
  const points: [Expr, Expr][] = [];
  for (const item of expr.items)
    if (item.kind === 'tuple') points.push([item.x, item.y]);
  return points;
}

/** Consume nested calls through their matching delimiter so unsupported tools cannot swallow the next sketch. */
function parseUnsupportedCall(
  p: Parser,
  operation: string,
  start: ASTSourceSpan,
): UnsupportedSketchPrimitive {
  p.expect('LPAREN');
  let depth = 1;
  while (depth > 0 && !p.check('EOF')) {
    const kind = p.advance().kind;
    if (kind === 'LPAREN') depth++;
    else if (kind === 'RPAREN') depth--;
  }
  const op = operation as UnsupportedSketchPrimitive['operation'];
  return { kind: 'unsupportedSketch', operation: op, span: p.spanFrom(start) };
}
