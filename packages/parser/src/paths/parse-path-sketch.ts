import type {
  ConstraintDecl,
  Expr,
  PathBodyExpressionDecl,
  PathClosedBodyDecl,
  PathIgnoredBodyExpressionDecl,
  PathIgnoredClosedBodyDecl,
  PathItem,
  PathSketchPrimitive,
  SketchDimensionDecl,
} from '@bushscad/ir';
import type { Parser } from '../core/parser.js';
import type { SketchExpressionParser } from '../sketch/sketch-expression-parser.js';
import { parsePointTuple2 } from '../sketch/parse-sketch-points.js';
import { parseSketchConstraintOrDimension } from '../sketch/parse-sketch-annotations.js';
import {
  parseClosedBodyDecl,
  parseIgnoredClosedBodyDecl,
} from './parse-path-closed-bodies.js';
import { parsePathItem } from './parse-path-segments.js';
import {
  parsePathBodyExpressionDecl,
  parsePathIgnoredBodyExpressionDecl,
} from './parse-path-body-expressions.js';
import { tryParsePathPrimitive } from './parse-path-primitives.js';

/** Body declarations and annotations belong to the sketch but must not advance its segment cursor. */
export function parsePathSketch(
  p: Parser,
  parseExpression: SketchExpressionParser,
): PathSketchPrimitive {
  const start = p.advance().span;
  p.expect('LPAREN');
  const items: PathItem[] = [];
  const closedBodies: PathClosedBodyDecl[] = [];
  const ignoredClosedBodies: PathIgnoredClosedBodyDecl[] = [];
  const bodyExpressions: PathBodyExpressionDecl[] = [];
  const ignoredBodyExpressions: PathIgnoredBodyExpressionDecl[] = [];
  const constraints: ConstraintDecl[] = [];
  const dimensions: SketchDimensionDecl[] = [];
  let placementOrigin: [Expr, Expr] | undefined;
  while (!p.check('RPAREN', 'EOF')) {
    const origin = parsePathOrigin(p);
    if (origin) {
      if (placementOrigin)
        p.addError(
          'path() accepts only one origin((x, y)) item.',
          origin[0].span,
        );
      placementOrigin = origin;
    } else if (
      !parseClosedBodyDecl(p, closedBodies) &&
      !parseIgnoredClosedBodyDecl(p, ignoredClosedBodies) &&
      !parsePathBodyExpressionDecl(p, bodyExpressions) &&
      !parsePathIgnoredBodyExpressionDecl(p, ignoredBodyExpressions)
    ) {
      const primitive = tryParsePathPrimitive(p, parseExpression);
      if (primitive) items.push(primitive);
      else if (!parseSketchConstraintOrDimension(p, constraints, dimensions))
        parsePathItem(p, items);
    }
    if (!p.eat('COMMA')) break;
  }
  p.expect('RPAREN');
  return {
    kind: 'pathSketch',
    placementOrigin,
    items,
    closedBodies,
    ignoredClosedBodies,
    bodyExpressions,
    ignoredBodyExpressions,
    constraints,
    dimensions,
    span: p.spanFrom(start),
  };
}

/** Only a call reserves origin, leaving the name available for assignments. */
function parsePathOrigin(p: Parser): [Expr, Expr] | null {
  if (
    p.peek().kind !== 'IDENT' ||
    p.peek().value !== 'origin' ||
    p.peek(1).kind !== 'LPAREN'
  ) {
    return null;
  }
  p.advance();
  p.expect('LPAREN');
  const point = parsePointTuple2(p);
  p.expect('RPAREN');
  return point;
}
