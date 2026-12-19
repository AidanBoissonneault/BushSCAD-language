import type {
  ASTSourceSpan,
  PathBodyExpression,
  PathBodyExpressionDecl,
  PathBodyBoolean,
  PathIgnoredBodyExpressionDecl,
} from '@bushscad/ir';
import type { Parser } from '../core/parser.js';
import { expectName, isNameToken } from '../expressions/parse-names.js';

/** Check the right side before consuming a name that could introduce a segment. */
export function parsePathBodyExpressionDecl(
  p: Parser,
  declarations: PathBodyExpressionDecl[],
): boolean {
  if (!isNameToken(p.peek()) || p.peek(1).kind !== 'ASSIGN') return false;
  if (!isBodyExpressionStart(p)) return false;
  const start = p.peek().span;
  const name = expectName(p).value;
  p.expect('ASSIGN');
  declarations.push({
    kind: 'bodyExpression',
    name,
    expression: parsePathBodyExpression(p),
    span: p.spanFrom(start),
  });
  return true;
}

/** Only a call reserves ignore, leaving it available as a body name. */
export function parsePathIgnoredBodyExpressionDecl(
  p: Parser,
  declarations: PathIgnoredBodyExpressionDecl[],
): boolean {
  if (
    p.peek().kind !== 'IDENT' ||
    p.peek().value !== 'ignore' ||
    p.peek(1).kind !== 'LPAREN'
  ) {
    return false;
  }
  const start = p.advance().span;
  p.expect('LPAREN');
  const expression = parsePathBodyExpression(p);
  p.expect('RPAREN');
  declarations.push({
    kind: 'ignoredBodyExpression',
    expression,
    span: p.spanFrom(start),
  });
  return true;
}

/** Union and subtraction associate left, with intersections binding more tightly. */
function parsePathBodyExpression(p: Parser): PathBodyExpression {
  let left = parseIntersection(p);
  while (p.check('PLUS', 'MINUS')) {
    const token = p.advance();
    const right = parseIntersection(p);
    left = bodyBoolean(
      token.kind === 'PLUS' ? 'union' : 'subtract',
      left,
      right,
      p.spanFrom(left.span),
    );
  }
  return left;
}

/** Restrict each operand to a primary so lower-precedence operators stay outside. */
function parseIntersection(p: Parser): PathBodyExpression {
  let left = parseBodyPrimary(p);
  while (p.eat('AMPERSAND')) {
    const right = parseBodyPrimary(p);
    left = bodyBoolean('intersect', left, right, p.spanFrom(left.span));
  }
  return left;
}

/** Parentheses change precedence without adding a wrapper to the body AST. */
function parseBodyPrimary(p: Parser): PathBodyExpression {
  if (p.eat('LPAREN')) {
    const expression = parsePathBodyExpression(p);
    p.expect('RPAREN');
    return expression;
  }
  if (isLoopCallStart(p)) return parseLoopCall(p);
  if (isNameToken(p.peek())) {
    const name = expectName(p);
    return { kind: 'pathBodyRef', name: name.value, span: name.span };
  }
  p.fail(
    `Expected a body name, loop(feature), or parenthesized body expression, got ${p.peek().kind}`,
    p.peek().span,
  );
}

function parseLoopCall(p: Parser): PathBodyExpression {
  const start = p.advance().span;
  p.expect('LPAREN');
  const featureName = expectName(p, 'Expected a path feature name in loop()');
  p.expect('RPAREN');
  return {
    kind: 'pathBodyLoop',
    featureName: featureName.value,
    span: p.spanFrom(start),
  };
}

function bodyBoolean(
  op: PathBodyBoolean['op'],
  left: PathBodyExpression,
  right: PathBodyExpression,
  span: ASTSourceSpan,
): PathBodyBoolean {
  return { kind: 'pathBodyBoolean', op, left, right, span };
}

function isLoopCallStart(p: Parser): boolean {
  return (
    p.peek().kind === 'IDENT' &&
    p.peek().value === 'loop' &&
    p.peek(1).kind === 'LPAREN'
  );
}

function isBodyExpressionStart(p: Parser): boolean {
  const token = p.peek(2);
  if (token.kind === 'LPAREN') return true;
  if (!isNameToken(token)) return false;
  const followedByCall = p.peek(3).kind === 'LPAREN';
  if (!followedByCall) return true;
  if (token.kind === 'LINE' || token.kind === 'ARC') return false;
  return token.value !== 'close' && token.value !== 'closed';
}
