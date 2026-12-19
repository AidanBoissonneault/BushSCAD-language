import type {
  CirclePrimitive,
  RectPrimitive,
  RoundRectPrimitive,
  SketchPrimitive,
  SketchPlacement,
} from '@bushscad/ir';
import type { Parser } from '../core/parser.js';
import { parsePathSketch } from '../paths/parse-path-sketch.js';
import { parsePolygon } from './parse-sketch-polygon.js';
import { parseWord } from './parse-sketch-word.js';
import { parseWrapSketch } from '../geometry/parse-wrap-sketch.js';
import type { SketchExpressionParser } from './sketch-expression-parser.js';
import { parseRectInset } from './primitives/parse-rect-inset.js';
import { parseOrderedExprArgs } from '../expressions/parse-ordered-args.js';
import { parseRectSideNames } from './parse-rect-side-names.js';
import { parseOriginExpr, SKETCH_ORIGINS } from './parse-sketch-origin.js';
import { markPlaceholder } from './parse-compact-sketch-dimensions.js';

const ORIGIN = {
  name: 'origin',
  positional: false,
  enumValues: SKETCH_ORIGINS,
} as const;
const WIDTH = { name: 'width', required: true } as const;
const HEIGHT = { name: 'height', required: true } as const;
const FIELDS = {
  rect: [
    WIDTH,
    HEIGHT,
    { name: 'cornerRadius', aliases: ['r', 'radius'] },
    ORIGIN,
    { name: 'bottom' },
    { name: 'right' },
    { name: 'top' },
    { name: 'left' },
  ],
  roundrect: [
    WIDTH,
    HEIGHT,
    { name: 'radius', aliases: ['r'], required: true },
    ORIGIN,
  ],
  circle: [{ name: 'diameter', aliases: ['d'], required: true }, ORIGIN],
  triangle: [{ name: 'base', required: true }, HEIGHT, ORIGIN],
} as const;

/** These shapes share origin and placement syntax. Validate side names before consuming placement
 * so malformed rectangles keep the same diagnostic order. */
function parseShape(p: Parser, kind: keyof typeof FIELDS): SketchPrimitive {
  const start = p.advance().span;
  if (kind === 'rect' && p.check('INSET')) return parseRectInset(p, start);
  p.expect('LPAREN');
  const args = parseOrderedExprArgs(p, kind, FIELDS[kind]);
  const sideNames = kind === 'rect' ? parseRectSideNames(p, args) : undefined;
  const placement = parseTrailingSketchPlacement(p);
  p.expect('RPAREN');
  const origin = parseOriginExpr(p, kind, args.origin);
  const span = p.spanFrom(start);
  if (kind === 'triangle')
    return {
      kind,
      base: args.base!,
      height: args.height!,
      origin,
      placement,
      span,
    };
  if (kind === 'circle') {
    const circle: CirclePrimitive = {
      kind,
      diameter: args.diameter!,
      origin,
      placement,
      span,
    };
    markPlaceholder(circle, 'diameter', circle.diameter);
    return circle;
  }
  const width = args.width!,
    height = args.height!;
  const shape: RectPrimitive | RoundRectPrimitive =
    kind === 'rect'
      ? {
          kind,
          width,
          height,
          cornerRadius: args.cornerRadius,
          ...(sideNames ? { sideNames } : {}),
          origin,
          placement,
          span,
        }
      : {
          kind,
          width,
          height,
          radius: args.radius!,
          origin,
          placement,
          span,
        };
  markPlaceholder(shape, 'width', width);
  markPlaceholder(shape, 'height', height);
  if (shape.kind === 'roundrect')
    markPlaceholder(shape, 'radius', shape.radius);
  return shape;
}

/** Recursive path members receive the expression parser here to avoid a module cycle. */
export function parseSketchPrimitive(
  p: Parser,
  parseExpression: SketchExpressionParser,
): SketchPrimitive {
  const t = p.peek();
  switch (t.kind) {
    case 'PATH':
      return parsePathSketch(p, parseExpression);
    case 'WRAP':
      return parseWrapSketch(p);
    case 'RECT':
      return parseShape(p, 'rect');
    case 'CIRCLE':
      return parseShape(p, 'circle');
    case 'ROUNDRECT':
      return parseShape(p, 'roundrect');
    case 'TRIANGLE':
      return parseShape(p, 'triangle');
    case 'POLYGON':
      return parsePolygon(p);
    case 'WORD':
      return parseWord(p);
    case 'LBRACE':
      return p.fail(
        'Block-style sketch profiles are no longer supported; use path(...).',
        t.span,
      );
    default:
      p.fail(`Expected sketch primitive, got ${t.kind}`, t.span);
  }
}

/** Leave placement after ordered dimensions so its spatial reference cannot consume a scalar slot. */
function parseTrailingSketchPlacement(p: Parser): SketchPlacement | undefined {
  if (!p.eat('COMMA')) return undefined;
  if (!p.check('AT_SIGN')) {
    p.addError(
      `Sketch placement must use an @ spatial reference`,
      p.peek().span,
    );
    return undefined;
  }
  return { mode: 'on', face: p.parseSpatialRef() };
}
