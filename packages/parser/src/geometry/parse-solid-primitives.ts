import type {
  SolidPrimitiveArg,
  SolidPrimitiveName,
  SolidPrimitiveOp,
} from '@bushscad/ir';
import type { Parser } from '../core/parser.js';

const SOLID_PRIMITIVE_NAMES = new Set<SolidPrimitiveName>([
  'cube',
  'cuboid',
  'sphere',
  'ellipsoid',
  'geodesicSphere',
  'cylinder',
  'cylinderElliptic',
  'cone',
  'frustum',
  'roundedCuboid',
  'roundedCylinder',
  'torus',
  'polyhedron',
]);

export function isSolidPrimitiveName(
  value: string,
): value is SolidPrimitiveName {
  return SOLID_PRIMITIVE_NAMES.has(value as SolidPrimitiveName);
}

/** Keep placement separate so its position in a mixed call cannot shift the dimension slots. */
export function parseSolidPrimitiveOp(p: Parser): SolidPrimitiveOp {
  const start = p.peek().span;
  const primitiveToken = p.expect('IDENT');
  if (!isSolidPrimitiveName(primitiveToken.value)) {
    p.fail(
      `Unknown solid primitive '${primitiveToken.value}'`,
      primitiveToken.span,
    );
  }

  p.expect('LPAREN');
  const args: SolidPrimitiveArg[] = [];
  let placement: SolidPrimitiveOp['placement'] = null;
  while (!p.check('RPAREN', 'EOF')) {
    if (p.check('AT_SIGN')) {
      placement = p.parsePlacement();
    } else if (p.peek(1).kind === 'COLON' && p.isNamedArgToken(p.peek())) {
      const name = p.advance();
      p.expect('COLON');
      const value = p.parseExpr();
      args.push({ name: name.value, value, span: p.spanFrom(name.span) });
    } else {
      const value = p.parseExpr();
      args.push({ name: null, value, span: value.span });
    }

    if (!p.eat('COMMA')) break;
  }
  p.expect('RPAREN');

  return {
    kind: 'solidPrimitive',
    primitive: primitiveToken.value,
    args,
    placement,
    span: p.spanFrom(start),
  };
}
