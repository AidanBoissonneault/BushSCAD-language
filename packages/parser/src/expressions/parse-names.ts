import type { Parser } from '../core/parser.js';
import type { Token, TokenKind } from '../core/token-types.js';

const NON_NAME_TOKEN_KINDS = new Set<TokenKind>([
  'NUMBER',
  'STRING',
  'BOOL',
  'UNIT_MM',
  'UNIT_CM',
  'UNIT_M',
  'UNIT_IN',
  'UNIT_FT',
  'UNIT_DEG',
  'PLUS',
  'MINUS',
  'STAR',
  'SLASH',
  'PERCENT',
  'AMPERSAND',
  'EQ',
  'NEQ',
  'LT',
  'GT',
  'LTE',
  'GTE',
  'AND',
  'OR',
  'BANG',
  'ASSIGN',
  'QUESTION',
  'COLON',
  'SEMICOLON',
  'DOT',
  'COMMA',
  'LPAREN',
  'RPAREN',
  'LBRACE',
  'RBRACE',
  'LBRACKET',
  'RBRACKET',
  'EOF',
  'UNKNOWN',
]);

/** Contextual labels may reuse keywords without changing how the lexer classifies them. */
export function isNameToken(token: Token): boolean {
  return !NON_NAME_TOKEN_KINDS.has(token.kind);
}

/** Leave an unexpected token for the enclosing rule to recover at its own delimiter. */
export function expectName(p: Parser, msg = 'Expected identifier'): Token {
  const t = p.peek();
  if (isNameToken(t)) return p.advance();
  p.addError(`${msg}, got ${t.kind}('${t.value}')`, t.span);
  return { kind: 'IDENT', value: '', span: t.span };
}

/** The evaluator looks up array elements by their bracketed name, including the integer index. */
export function parseObjectTargetName(p: Parser): string {
  let target = p.expect('IDENT').value;
  if (p.check('LBRACKET') && p.peek(1).kind === 'NUMBER') {
    p.advance();
    const index = p.advance().value;
    p.expect('RBRACKET');
    target += `[${Math.trunc(Number(index))}]`;
  }
  return target;
}
