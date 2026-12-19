import type { ObjectInput, PathInput, SketchInput } from '@bushscad/ir';
import type { Parser } from '../core/parser.js';
import { parseSketchExpression } from '../sketch/parse-sketch-expression.js';
import { parsePathPrimitive } from '../paths/parse-paths.js';
import { expectName } from '../expressions/parse-names.js';

const SKETCH_STARTS = new Set([
  'LBRACE',
  'LPAREN',
  'RECT',
  'CIRCLE',
  'ROUNDRECT',
  'TRIANGLE',
  'POLYGON',
  'WORD',
]);

/** Inline primitives and named bodies stay distinct until the resolver knows the sketch scope. */
export function parseSketchInput(p: Parser): SketchInput {
  const start = p.peek().span;
  if (SKETCH_STARTS.has(p.peek().kind)) {
    return {
      kind: 'inlineSketch',
      primitive: parseSketchExpression(p),
      span: p.spanFrom(start),
    };
  }
  if (p.check('LBRACKET')) return parseSketchInputList(p);
  const name = p.expect('IDENT');
  if (p.eat('DOT')) {
    const body = expectName(p, 'Expected sketch body name');
    return {
      kind: 'namedSketchBody',
      sketchName: name.value,
      bodyName: body.value,
      span: p.spanFrom(start),
    };
  }
  return { kind: 'namedSketch', name: name.value, span: name.span };
}

/** Only bodies of the same sketch can share one sketch lookup during evaluation. */
function parseSketchInputList(p: Parser): SketchInput {
  const start = p.expect('LBRACKET').span;
  const items: SketchInput[] = [];
  while (!p.check('RBRACKET', 'EOF')) {
    items.push(parseSketchInput(p));
    p.eat('COMMA');
  }
  p.expect('RBRACKET');
  const span = p.spanFrom(start);
  if (!items.length)
    p.addError('Sketch input arrays must contain at least one sketch', span);
  const first = items[0];
  if (first?.kind === 'namedSketchBody' && first.sketchName) {
    const bodyNames = new Array<string>(items.length);
    bodyNames[0] = first.bodyName;
    for (let i = 1; i < items.length; i++) {
      const item = items[i];
      if (
        item.kind !== 'namedSketchBody' ||
        item.sketchName !== first.sketchName
      )
        return { kind: 'sketchList', items, span };
      bodyNames[i] = item.bodyName;
    }
    return {
      kind: 'sketchBodyList',
      sketchName: first.sketchName,
      bodyNames,
      span,
    };
  }
  return { kind: 'sketchList', items, span };
}

/** A bare spline or polyline can still name a declared path. */
export function parsePathInput(p: Parser): PathInput {
  const token = p.peek();
  if (
    token.kind === 'IDENT' &&
    (token.value === 'polyline' || token.value === 'spline') &&
    p.peek(1).kind === 'LPAREN'
  ) {
    return {
      kind: 'inlinePath',
      primitive: parsePathPrimitive(p),
      span: p.spanFrom(token.span),
    };
  }
  const name = expectName(p);
  return { kind: 'namedPath', name: name.value, span: name.span };
}

/** Keep the name span so an unresolved cut operand points to the reference. */
export function parseNamedObjectInput(p: Parser): ObjectInput {
  const name = p.expect('IDENT');
  return { kind: 'namedObject', name: name.value, span: name.span };
}
