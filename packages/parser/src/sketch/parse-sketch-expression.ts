import type { SketchPrimitive } from '@bushscad/ir';
import type { Parser } from '../core/parser.js';
import { parsePointTuple2 } from './parse-sketch-points.js';
import { parseSketchPrimitive } from './parse-sketch-primitives.js';
import {
  isAdvancedSketchCall,
  parseAdvancedSketchCall,
} from './parse-sketch-advanced.js';

/** Sketch addition and subtraction compose left to right independently of numeric precedence. */
export function parseSketchExpression(p: Parser): SketchPrimitive {
  let left = parseSketchTerm(p);

  while (p.check('PLUS', 'MINUS')) {
    const opToken = p.advance();
    const right = parseSketchTerm(p);
    left = {
      kind: 'sketchBoolean',
      op: opToken.kind === 'PLUS' ? 'add' : 'subtract',
      left,
      right,
      span: p.spanFrom(left.span),
    };
  }

  return left;
}

/** Placement and aliases bind to a single term before boolean composition. */
function parseSketchTerm(p: Parser): SketchPrimitive {
  let primitive = parseSketchPrimary(p);
  while (p.check('AT', 'AS')) {
    if (p.advance().kind === 'AT') {
      const [x, y] = parsePointTuple2(p);
      primitive = {
        kind: 'sketchAt',
        primitive,
        x,
        y,
        span: p.spanFrom(primitive.span),
      };
      continue;
    }
    const name = p.expect('IDENT', 'Expected sketch component name after as');
    primitive = {
      kind: 'sketchAlias',
      name: name.value,
      nameSpan: name.span,
      primitive,
      span: p.spanFrom(primitive.span),
    };
  }
  return primitive;
}

/** Recognize contextual calls before consuming an identifier as a sketch reference. */
function parseSketchPrimary(p: Parser): SketchPrimitive {
  if (p.eat('LPAREN')) {
    const expr = parseSketchExpression(p);
    p.expect('RPAREN');
    return expr;
  }
  if (isAdvancedSketchCall(p)) {
    return parseAdvancedSketchCall(p, parseSketchExpression);
  }
  if (p.check('IDENT')) {
    const token = p.advance();
    return { kind: 'sketchRef', name: token.value, span: token.span };
  }
  return parseSketchPrimitive(p, parseSketchExpression);
}
