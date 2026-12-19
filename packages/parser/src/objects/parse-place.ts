import type { PlaceStatement } from '@bushscad/ir';
import type { Parser } from '../core/parser.js';
import { parseAxisArguments } from './transform/parse-axis-arguments.js';

/** Origin and anchored placements must accept the same component calls and rotation suffixes. */
export function parsePlace(p: Parser): PlaceStatement {
  const start = p.advance().span;
  p.expect('LPAREN');
  const componentToken = p.expect('IDENT');
  const call = p.check('LPAREN')
    ? p.parseFnCallFromIdent(componentToken)
    : null;
  const target = p.eat('COMMA') ? p.parsePlacement() : null;
  const sourceAnchor =
    target !== null && p.eat('COMMA') ? p.parsePlacement() : null;
  p.expect('RPAREN');
  const rotate = parsePlacementRotation(p);
  const as = p.eat('AS') ? p.expect('IDENT').value : null;
  p.requireSemi();
  return {
    kind: 'place',
    component: componentToken.value,
    nameSpan: componentToken.span,
    args: call?.args ?? [],
    namedArgs: call?.namedArgs ?? [],
    target,
    sourceAnchor,
    rotate,
    as,
    span: p.spanFrom(start),
  };
}

const SHORTCUTS = new Set(['rotateX', 'rotateY', 'rotateZ']);

/** Shortcut spans include the closing parenthesis. General rotation diagnostics end at the last argument. */
function parsePlacementRotation(p: Parser): PlaceStatement['rotate'] {
  const token = p.peek();
  if (token.kind === 'ROTATE') return parseRotationCall(p);
  if (token.kind !== 'IDENT' || p.peek(1).kind !== 'LPAREN') return null;
  const name = token.value;
  if (!SHORTCUTS.has(name)) return null;
  p.advance();
  p.expect('LPAREN');
  const angle = p.parseExpr();
  p.expect('RPAREN');
  return {
    kind: 'axes',
    x: name === 'rotateX' ? angle : null,
    y: name === 'rotateY' ? angle : null,
    z: name === 'rotateZ' ? angle : null,
    span: p.spanFrom(token.span),
  };
}

/** Two positional angles are ambiguous, but two explicitly labeled axes are valid. */
function parseRotationCall(p: Parser): PlaceStatement['rotate'] {
  const token = p.advance();
  p.expect('LPAREN');
  const axes: Extract<PlaceStatement['rotate'], { kind: 'axes' }> = {
    kind: 'axes',
    x: null,
    y: null,
    z: null,
    span: token.span,
  };
  const count = parseAxisArguments(p, 'rotate', axes);
  const span = p.spanFrom(token.span);
  if (!axes.x && !axes.y && !axes.z)
    p.addError('rotate() requires an angle or axis value', span);
  if (count === 2)
    p.addError('rotate() accepts one angle or three axis values', span);
  p.expect('RPAREN');
  if (count === 1 && axes.x) return { kind: 'default', angle: axes.x, span };
  axes.span = span;
  return axes;
}
