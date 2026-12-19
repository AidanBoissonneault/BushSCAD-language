import type { Expr, FaceRef, PosRef } from '@bushscad/ir';
import type { Parser } from '../core/parser.js';
import { parseOrderedExprArgs } from '../expressions/parse-ordered-args.js';

type SpatialArgs = {
  x?: Expr;
  y?: Expr;
  radius?: Expr;
  angle?: Expr;
  offset?: Expr;
  surfaceAngle?: Expr;
  wrap?: boolean;
};

/** Center and planar anchors share local offsets. Only curved surfaces interpret the first value as an angle. */
export function parseSpatialArgs(p: Parser, segmentName: string): SpatialArgs {
  if (segmentName === 'curved') return parseCurvedArgs(p);
  if (p.eat('WRAP')) return { wrap: true };
  const args = parseOrderedExprArgs(p, 'spatial reference', [
    { name: 'x' },
    { name: 'y' },
    { name: 'radius' },
    { name: 'angle' },
    { name: 'offset' },
    { name: 'surfaceAngle' },
  ]);
  return promoteDegreeMarkedPolarPair(args);
}

/** A degree suffix disambiguates a polar pair without changing ordinary Cartesian pairs. */
function promoteDegreeMarkedPolarPair(args: SpatialArgs): SpatialArgs {
  if (
    args.x === undefined ||
    args.y?.kind !== 'unit' ||
    args.y.unit !== 'deg' ||
    args.radius !== undefined ||
    args.angle !== undefined ||
    args.offset !== undefined ||
    args.surfaceAngle !== undefined
  ) {
    return args;
  }
  return {
    ...args,
    x: undefined,
    y: undefined,
    radius: args.x,
    angle: args.y,
  };
}

/** Keep wrap independent of the angle so either argument may come first. */
function parseCurvedArgs(p: Parser): SpatialArgs {
  const args: SpatialArgs = {};
  while (!p.check('RPAREN', 'EOF')) {
    const wrapToken = p.eat('WRAP');
    if (wrapToken) {
      if (args.wrap)
        p.addError("curved() got duplicate argument 'wrap'", wrapToken.span);
      args.wrap = true;
    } else if (p.peek().kind === 'IDENT' && p.peek(1).kind === 'COLON') {
      parseCurvedNamedArg(p, args);
    } else if (!args.surfaceAngle) {
      args.surfaceAngle = p.parseExpr();
    } else {
      const extra = p.parseExpr();
      p.addError(
        'curved() accepts one surface angle and optional wrap flag',
        extra.span,
      );
    }
    if (!p.eat('COMMA')) break;
  }
  return args;
}

function parseCurvedNamedArg(p: Parser, args: SpatialArgs): void {
  const name = p.advance();
  p.expect('COLON');
  if (name.value === 'surfaceAngle' || name.value === 'angle') {
    if (args.surfaceAngle) {
      p.addError("curved() got duplicate argument 'surfaceAngle'", name.span);
      p.parseExpr();
    } else args.surfaceAngle = p.parseExpr();
    return;
  }
  p.addError(`curved() does not accept argument '${name.value}'`, name.span);
  p.parseExpr();
}

/** Surface angle and wrap belong to the face. Only a local displacement requires a position node. */
export function spatialArgsToRef(
  face: FaceRef,
  args: SpatialArgs,
  span: FaceRef['span'],
): FaceRef | PosRef {
  if (args.surfaceAngle) face.surfaceAngle = args.surfaceAngle;
  if (args.wrap) face.wrap = true;
  const hasOffset =
    args.x !== undefined ||
    args.y !== undefined ||
    args.radius !== undefined ||
    args.angle !== undefined ||
    args.offset !== undefined;
  if (!hasOffset) return face;
  return {
    kind: 'pos',
    anchor: face,
    x: args.x,
    y: args.y,
    radius: args.radius,
    angle: args.angle,
    offset: args.offset,
    span,
  };
}
