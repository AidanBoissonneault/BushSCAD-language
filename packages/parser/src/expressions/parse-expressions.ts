import type { BinaryExpr, Expr } from '@bushscad/ir';
import type { Parser } from '../core/parser.js';
import type { TokenKind } from '../core/token-types.js';
import { parsePrimary } from './parse-primary.js';

const operators: Partial<
  Record<TokenKind, readonly [number, BinaryExpr['op']]>
> = {
  OR: [1, '||'],
  AND: [2, '&&'],
  EQ: [3, '=='],
  NEQ: [3, '!='],
  LT: [4, '<'],
  GT: [4, '>'],
  LTE: [4, '<='],
  GTE: [4, '>='],
  PLUS: [5, '+'],
  MINUS: [5, '-'],
  STAR: [6, '*'],
  SLASH: [6, '/'],
  PERCENT: [6, '%'],
};

/** Only the fallback may chain another unparenthesized conditional. */
export function parseTernary(p: Parser): Expr {
  const start = p.peek().span;
  const condition = parseBinary(p, 1);
  if (!p.eat('QUESTION')) return condition;
  const then = parseBinary(p, 1);
  p.expect('COLON');
  const otherwise = parseTernary(p);
  return {
    kind: 'ternary',
    condition,
    then,
    else: otherwise,
    span: p.spanFrom(start),
  };
}

/** Recurse only for tighter operators so equal precedence folds left and long chains use bounded stack space. */
function parseBinary(p: Parser, min: number, left: Expr = parseUnary(p)): Expr {
  let operator = operators[p.peek().kind];
  while (operator && operator[0] >= min) {
    p.advance();
    let right = parseUnary(p);
    let next = operators[p.peek().kind];
    if (next && next[0] > operator[0]) {
      right = parseBinary(p, operator[0] + 1, right);
      next = operators[p.peek().kind];
    }
    left = {
      kind: 'binary',
      op: operator[1],
      left,
      right,
      span: p.spanFrom(left.span),
    };
    operator = next;
  }
  return left;
}

/** Prefix operators bind inside every binary expression, starting with the innermost prefix. */
function parseUnary(p: Parser): Expr {
  const t = p.peek();
  if (t.kind !== 'MINUS' && t.kind !== 'BANG') return parsePrimary(p);
  p.advance();
  return {
    kind: 'unary',
    op: t.kind === 'MINUS' ? '-' : '!',
    operand: parseUnary(p),
    span: p.spanFrom(t.span),
  };
}
