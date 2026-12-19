import type {
  SketchDecl,
  SketchPlacement,
  SketchPrimitive,
  RectSide,
} from '@bushscad/ir';
import type { Parser } from '../core/parser.js';
import { parseSketchExpression } from './parse-sketch-expression.js';
import { parseCompactSketchDimensions } from './parse-compact-sketch-dimensions.js';

/** Placement belongs to the declaration. Inline primitives keep their own placement. */
export function parseSketch(p: Parser): SketchDecl {
  const start = p.advance().span;
  const nameToken = p.expect('IDENT');
  const name = nameToken.value;
  p.expect('ASSIGN');
  const primitive = parseSketchExpression(p);
  parseSketchPlant(p, primitive);

  let placement: SketchPlacement | undefined;
  if ('placement' in primitive) {
    placement = primitive.placement;
    delete primitive.placement;
  }

  p.requireSemi();
  parseCompactSketchDimensions(p, name, primitive);
  return {
    kind: 'sketch',
    name,
    nameSpan: nameToken.span,
    primitive,
    placement,
    span: p.spanFrom(start),
  };
}

const RECT_SIDES = new Set<RectSide>(['bottom', 'right', 'top', 'left']);

/** Plant applies after boolean composition. Only a local translation preserves a rectangle side. */
function parseSketchPlant(p: Parser, primitive: SketchPrimitive): void {
  if (!p.eat('PLANT')) return;
  if (primitive.kind === 'polygon') {
    primitive.plant = true;
    return;
  }

  let rectangle: SketchPrimitive = primitive;
  while (rectangle.kind === 'sketchAt') rectangle = rectangle.primitive;
  if (rectangle.kind !== 'rect') {
    p.addError(
      'plant can only follow polygon sketches or select a rectangle side',
      primitive.span,
    );
    p.eat('IDENT');
    return;
  }

  if (!p.check('IDENT')) {
    p.addError(
      'Rectangle plant requires one of: bottom, right, top, left',
      p.peek().span,
    );
    if (!p.check('SEMICOLON', 'EOF')) p.advance();
    return;
  }
  const target = p.advance();
  if (!isRectSide(target.value)) {
    p.addError(
      `Invalid rectangle plant side '${target.value}'. Expected: bottom, right, top, left`,
      target.span,
    );
    return;
  }
  rectangle.plant = target.value;
}

function isRectSide(value: string): value is RectSide {
  return RECT_SIDES.has(value as RectSide);
}
