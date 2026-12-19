import type {
  VarDecl,
  EnvDecl,
  FontImportDecl,
  ShapeImportDecl,
  HealDecl,
  DefeatureDecl,
  Literal,
  ListLiteral,
  Expr,
} from '@bushscad/ir';

import type { Parser } from '../core/parser.js';
import { isNameToken } from '../expressions/parse-names.js';

export function parseVar(p: Parser): VarDecl {
  const start = p.peek().span;
  p.advance();
  const name = p.expect('IDENT').value;
  p.expect('ASSIGN');
  const value = p.parseExpr();
  p.requireSemi();
  return { kind: 'var', name, value, span: p.spanFrom(start) };
}

/** Fallbacks must be readable before evaluation has established a variable scope. */
export function parseEnv(p: Parser): EnvDecl {
  const start = p.peek().span;
  p.advance();
  const name = p.expect('IDENT').value;
  p.expect('FALLBACK');
  const fallback = parseLiteral(p);
  p.requireSemi();
  return { kind: 'env', name, fallback, span: p.spanFrom(start) };
}

export function isFontImportStart(p: Parser, offset = 0): boolean {
  return (
    p.peek(offset).kind === 'IDENT' &&
    p.peek(offset).value === 'font' &&
    p.peek(offset + 1).kind === 'IDENT' &&
    p.peek(offset + 2).kind === 'ASSIGN' &&
    p.peek(offset + 3).kind === 'IMPORT'
  );
}

export function parseFontImport(p: Parser): FontImportDecl {
  const start = p.peek().span;
  p.advance();
  const name = p.expect('IDENT').value;
  p.expect('ASSIGN');
  p.expect('IMPORT');
  const path = p.expect('STRING').value;
  p.requireSemi();
  return { kind: 'fontImport', name, path, span: p.spanFrom(start) };
}

/** Distinguish shape imports from module imports before consuming the shared keyword. */
export function isShapeImportStart(p: Parser, offset = 0): boolean {
  return (
    p.peek(offset).kind === 'IMPORT' &&
    p.peek(offset + 1).kind === 'IDENT' &&
    p.peek(offset + 1).value === 'shape' &&
    p.peek(offset + 2).kind === 'IDENT' &&
    p.peek(offset + 3).kind === 'ASSIGN'
  );
}

/** Keep the binding span separate so diagnostics can point to the imported name. */
export function parseShapeImport(p: Parser): ShapeImportDecl {
  const start = p.peek().span;
  p.advance();
  p.advance();
  const nameToken = p.expect('IDENT');
  const name = nameToken.value;
  p.expect('ASSIGN');
  const path = p.expect('STRING').value;
  p.requireSemi();
  return {
    kind: 'shapeImport',
    name,
    nameSpan: nameToken.span,
    path,
    span: p.spanFrom(start),
  };
}

/** Look ahead before treating a user identifier as a repair command. */
export function isHealStart(p: Parser, offset = 0): boolean {
  return (
    p.peek(offset).kind === 'IDENT' &&
    p.peek(offset).value === 'heal' &&
    p.peek(offset + 1).kind === 'IDENT'
  );
}

/** Without a target, tolerance belongs to the operation itself. */
export function parseHeal(p: Parser): HealDecl {
  const start = p.peek().span;
  p.advance();
  let target: string | undefined;
  if (p.peek().value !== 'tolerance') {
    target = p.expect('IDENT').value;
  }
  const tolTok = p.advance();
  if (tolTok.value !== 'tolerance')
    p.addError(`Expected 'tolerance'`, tolTok.span);
  p.expect('COLON');
  const tolerance = p.parseExpr();
  p.requireSemi();
  return { kind: 'heal', target, tolerance, span: p.spanFrom(start) };
}

/** Keep defeature available as a name outside the feature removal syntax. */
export function isDefeatureStart(p: Parser, offset = 0): boolean {
  return (
    p.peek(offset).kind === 'IDENT' &&
    p.peek(offset).value === 'defeature' &&
    p.peek(offset + 1).kind === 'IDENT'
  );
}

/** A feature keyword in the target position selects the implicit object. */
export function parseDefeature(p: Parser): DefeatureDecl {
  const start = p.peek().span;
  p.advance();
  let target: string | undefined;
  const nextVal = p.peek().value;
  if (nextVal !== 'holes' && nextVal !== 'pockets') {
    target = p.expect('IDENT').value;
  }
  const ftTok = p.advance();
  const featureType: DefeatureDecl['featureType'] =
    ftTok.value === 'pockets' ? 'pockets' : 'holes';
  // Check the spelling here so smaller_than stays available in other contexts.
  const kw = p.advance();
  if (kw.value !== 'smaller_than') {
    p.addError(`Expected 'smaller_than', got '${kw.value}'`, kw.span);
  }
  p.expect('COLON');
  const threshold = p.parseExpr();
  p.requireSemi();
  return {
    kind: 'defeature',
    target,
    featureType,
    threshold,
    span: p.spanFrom(start),
  };
}

/** Report one invalid descendant per list item so separate fallback errors remain visible. */
function parseLiteral(p: Parser): Literal {
  const t = p.peek();
  if (t.kind === 'NUMBER') {
    p.advance();
    return { kind: 'number', value: parseFloat(t.value), span: t.span };
  }
  if (t.kind === 'STRING') {
    p.advance();
    return { kind: 'string', value: t.value, span: t.span };
  }
  if (t.kind === 'BOOL') {
    p.advance();
    return { kind: 'bool', value: t.value === 'true', span: t.span };
  }
  if (t.kind === 'LBRACKET') {
    const list = parseListLiteral(p);

    for (const item of list.items) {
      const unsupported = firstUnsupportedEnvListValue(item);
      if (unsupported) {
        p.addError(
          'Environment fallback lists may contain only literal values',
          unsupported.span,
        );
      }
    }
    return list;
  }
  p.fail(`Expected literal, got ${t.kind}`, t.span);
}

function firstUnsupportedEnvListValue(expr: Expr): Expr | null {
  if (
    expr.kind === 'number' ||
    expr.kind === 'string' ||
    expr.kind === 'bool'
  ) {
    return null;
  }
  if (expr.kind !== 'list') return expr;
  for (const item of expr.items) {
    const unsupported = firstUnsupportedEnvListValue(item);
    if (unsupported) return unsupported;
  }
  return null;
}

export function parseListLiteral(p: Parser): ListLiteral {
  const start = p.advance().span;
  const items: Expr[] = [];
  while (!p.check('RBRACKET', 'EOF')) {
    items.push(p.parseExpr());
    p.eat('COMMA');
  }
  p.expect('RBRACKET');
  return { kind: 'list', items, span: p.spanFrom(start) };
}

/** Leave positional arguments untouched until a colon confirms a name. */
export function parseNamedExprArg(
  p: Parser,
): [name: string, value: Expr] | null {
  if (!isNameToken(p.peek()) || p.peek(1).kind !== 'COLON') return null;
  const name = p.advance().value;
  p.advance();
  return [name, p.parseExpr()];
}

export { isNameToken as isNamedArgToken };

/** Accept the explicit angle wrapper without introducing an extra call node. */
export function parseAngleExpr(p: Parser): Expr {
  if (
    p.peek().kind === 'IDENT' &&
    p.peek().value === 'angle' &&
    p.peek(1).kind === 'LPAREN'
  ) {
    p.advance();
    p.expect('LPAREN');
    const angle = p.parseExpr();
    p.expect('RPAREN');
    return angle;
  }
  return p.parseExpr();
}
