import type {
  PathEmbeddedPrimitive,
  PathPrimitiveItem,
  SketchPrimitive,
} from '@bushscad/ir';
import type { Parser } from '../core/parser.js';
import type { SketchExpressionParser } from '../sketch/sketch-expression-parser.js';

/** Leave construction prefixes untouched when they belong to a line or arc. */
export function tryParsePathPrimitive(
  p: Parser,
  parseExpression: SketchExpressionParser,
): PathPrimitiveItem | null {
  const token = p.peek();
  const construction = token.kind === 'IDENT' && token.value === 'construction';
  if (!isCompactPrimitiveToken(p, construction ? 1 : 0)) return null;
  if (construction) p.advance();
  const primitive = parseExpression(p);
  const embedded = compactPrimitive(p, primitive, primitive);
  return {
    kind: 'primitive',
    construction,
    primitive: embedded,
    span: primitive.span,
  };
}

function isCompactPrimitiveToken(p: Parser, offset: number): boolean {
  const token = p.peek(offset);
  return (
    token.kind === 'RECT' ||
    token.kind === 'CIRCLE' ||
    (token.kind === 'IDENT' &&
      token.value === 'ellipse' &&
      p.peek(offset + 1).kind === 'LPAREN')
  );
}

/** On a boolean expression, report the whole entry once and recover its leftmost shape,
 * keeping any enclosing placements. */
function compactPrimitive(
  p: Parser,
  primitive: SketchPrimitive,
  root: SketchPrimitive | null,
): PathEmbeddedPrimitive {
  switch (primitive.kind) {
    case 'rect':
    case 'circle':
    case 'ellipse':
      return primitive;
    case 'sketchAt':
      return {
        ...primitive,
        primitive: compactPrimitive(p, primitive.primitive, root),
      };
    default:
      if (root)
        p.addError(
          'path() compact entries must be one rect(...), circle(...), or ellipse(...), optionally followed by at (x, y).',
          root.span,
        );
      if (primitive.kind === 'sketchBoolean')
        return compactPrimitive(p, primitive.left, null);
      throw new Error(
        'Compact path parsing did not start with rect, circle, or ellipse',
      );
  }
}
