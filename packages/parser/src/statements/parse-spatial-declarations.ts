import type { AnchorDecl, PlaneDecl } from '@bushscad/ir';
import type { Parser } from '../core/parser.js';

/** Keep a targeted migration diagnostic for the previous anchor syntax. */
export function parseAnchor(p: Parser): AnchorDecl {
  p.fail(
    `anchor declarations have been removed; use @name = @target`,
    p.peek().span,
  );
}

/** Dotted aliases must remain a single binding for reference lookup. */
export function parseSpatialAnchor(p: Parser): AnchorDecl {
  const start = p.expect('AT_SIGN').span;
  let name = p.expect('IDENT').value;
  while (p.eat('DOT')) {
    name += `.${p.expect('IDENT').value}`;
  }
  p.expect('ASSIGN');
  const point = p.parseSpatialRef();
  p.requireSemi();
  return { kind: 'anchor', name, point, span: p.spanFrom(start) };
}

/** A named plane retains its spatial reference until resolution. */
export function parsePlane(p: Parser): PlaneDecl {
  const start = p.advance().span;
  const name = p.expect('IDENT').value;
  p.expect('ASSIGN');
  p.expect('OFFSET');
  p.expect('LPAREN');
  const offset = p.parseExpr();
  p.expect('COMMA');
  const from = p.parseSpatialRef();
  p.expect('RPAREN');
  p.requireSemi();
  return { kind: 'plane', name, offset, from, span: p.spanFrom(start) };
}
