import type { SurfaceDecl, SurfaceInput, SurfaceOperation } from '@bushscad/ir';
import type { Parser } from '../core/parser.js';
import { parseFaceRefFromIdent } from '../references/parse-refs.js';

/** Surfaces need their own declarations so name resolution can distinguish them from solids. */
export function parseSurfaceDecl(p: Parser): SurfaceDecl {
  const start = p.advance().span;
  const nameToken = p.expect('IDENT');
  p.expect('ASSIGN');
  const operation = parseSurfaceOperation(p);
  p.requireSemi();
  return {
    kind: 'surface',
    name: nameToken.value,
    nameSpan: nameToken.span,
    operation,
    span: p.spanFrom(start),
  };
}

/** Inline and declared surfaces must accept the same boundary forms. */
function parseSurfaceOperation(p: Parser): SurfaceOperation {
  const start = p.peek().span;
  if (p.eat('FILL')) {
    p.expect('LPAREN');
    const boundary = p.check('AT_SIGN', 'LBRACKET')
      ? p.parsePlacementAsFaceRef()
      : parseFaceRefFromIdent(p, p.expect('IDENT'));
    p.expect('RPAREN');
    return { kind: 'fill', boundary, span: p.spanFrom(start) };
  }

  if (p.eat('OFFSET_SURFACE')) {
    p.expect('LPAREN');
    const surface = parseSurfaceInput(p);
    p.expect('COMMA');
    const distance = p.parseExpr();
    p.expect('RPAREN');
    return {
      kind: 'offset_surface',
      surface,
      distance,
      span: p.spanFrom(start),
    };
  }

  p.fail(
    `Expected fill(...) or offset_surface(...), got ${p.peek().kind}`,
    p.peek().span,
  );
}

/** Leave names unresolved so inline operations can also refer to declared surfaces. */
export function parseSurfaceInput(p: Parser): SurfaceInput {
  const start = p.peek().span;
  if (p.check('FILL', 'OFFSET_SURFACE')) {
    return {
      kind: 'inlineSurface',
      operation: parseSurfaceOperation(p),
      span: p.spanFrom(start),
    };
  }
  const name = p.expect('IDENT');
  return { kind: 'namedSurface', name: name.value, span: name.span };
}
