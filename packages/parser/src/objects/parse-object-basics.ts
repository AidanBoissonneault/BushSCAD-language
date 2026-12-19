import type { ExtrudeOp, ThickenOp } from '@bushscad/ir';
import type { Parser } from '../core/parser.js';
import { parseSurfaceInput } from '../geometry/parse-surface.js';
import { parseSketchInput } from './parse-inputs.js';
import { tryParseNamedDepth } from '../geometry/parse-depth.js';
import { placementRequestsWrap } from '../geometry/parse-wrap.js';

/** Visible objects, hidden references and inline cut tools must interpret depth identically. */
export function parseExtrudeOp(p: Parser): ExtrudeOp {
  const start = p.advance().span;
  p.expect('LPAREN');
  const sketch = parseSketchInput(p);
  p.expect('COMMA');
  const depth = tryParseNamedDepth(p) ?? p.parseExpr();
  const symmetric = !!p.eat('SYMMETRIC');
  const from = p.eat('COMMA') ? p.parsePlacement() : null;
  p.expect('RPAREN');
  return {
    kind: 'extrude',
    sketch,
    depth,
    from,
    symmetric,
    wrap: placementRequestsWrap(from),
    span: p.spanFrom(start),
  };
}

/** Thickening produces a solid even when its input is an inline surface. */
export function parseThickenOp(p: Parser): ThickenOp {
  const start = p.advance().span;
  p.expect('LPAREN');
  const surface = parseSurfaceInput(p);
  p.expect('COMMA');
  const thickness = p.parseExpr();
  p.expect('RPAREN');
  return { kind: 'thicken', surface, thickness, span: p.spanFrom(start) };
}

/** Both wrap spellings must consume the boolean before the following statement. */
export function parseWrapSuffix(p: Parser): boolean {
  if (!p.eat('WRAP')) return false;
  p.eat('COLON');
  const value = p.expect('BOOL', 'Expected true or false after wrap');
  return value.value === 'true';
}
