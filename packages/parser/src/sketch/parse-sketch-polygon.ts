import type {
  Expr,
  PolygonPrimitive,
  SketchOrigin,
  SketchPlacement,
} from '@bushscad/ir';
import { parsePointTuple2 } from './parse-sketch-points.js';
import type { Parser } from '../core/parser.js';
import {
  isBareOriginToken,
  parseBareOrigin,
  parseOriginExpr,
} from './parse-sketch-origin.js';

/** Polygon options can follow a plant marker directly after the point list. */
export function parsePolygon(p: Parser): PolygonPrimitive {
  const start = p.advance().span;
  p.expect('LPAREN');
  p.expect('LBRACKET');
  const points: [Expr, Expr][] = [];
  while (!p.check('RBRACKET', 'EOF')) {
    points.push(parsePointTuple2(p));
    p.eat('COMMA');
  }
  p.expect('RBRACKET');
  const plant = Boolean(p.eat('PLANT'));
  const options: PolygonOptions = { plant };
  while (p.eat('COMMA')) parsePolygonOption(p, options);
  p.expect('RPAREN');
  return {
    kind: 'polygon',
    points,
    plant: options.plant,
    origin: options.origin,
    placement: options.placement,
    span: p.spanFrom(start),
  };
}

type PolygonOptions = {
  plant: boolean;
  origin?: SketchOrigin;
  placement?: SketchPlacement;
};

/** The last valid origin wins. Invalid labels must not erase an earlier choice. */
function parsePolygonOption(p: Parser, options: PolygonOptions): void {
  if (p.check('AT_SIGN')) {
    options.placement = { mode: 'on', face: p.parseSpatialRef() };
    return;
  }
  if (isBareOriginToken(p)) {
    options.origin = parseBareOrigin(p);
    return;
  }
  const named = p.parseNamedExprArg();
  if (named) {
    const [name, value] = named;
    if (name === 'origin')
      options.origin = parseOriginExpr(p, 'polygon', value) ?? options.origin;
    else p.addError(`polygon() does not accept argument '${name}'`, value.span);
  } else if (p.eat('PLANT')) options.plant = true;
  else p.parseExpr();
}
