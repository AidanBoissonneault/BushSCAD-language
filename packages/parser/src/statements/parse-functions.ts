import type {
  FnDecl,
  FnParam,
  CallStatement,
  ReturnStatement,
} from '@bushscad/ir';
import type { Parser } from '../core/parser.js';

/** Export status must reach the declaration even when the body contains nested functions. */
export function parseFn(p: Parser, exported: boolean): FnDecl {
  const start = p.advance().span;
  const name = p.expect('IDENT').value;
  const params = parseFunctionParameters(p);
  const body = p.parseComponentBody();
  return { kind: 'fn', name, params, body, exported, span: p.spanFrom(start) };
}

/** A missing parameter list should not hide errors in the function body. */
function parseFunctionParameters(p: Parser): FnParam[] {
  if (!p.eat('LPAREN')) {
    p.addError(`Expected '(' after function name`, p.peek().span);
    return [];
  }
  const params: FnParam[] = [];
  const names = new Set<string>();
  while (!p.check('RPAREN', 'EOF')) {
    const parameter = parseFunctionParameter(p, names);
    if (!parameter) break;
    params.push(parameter);
    if (!p.eat('COMMA')) break;
  }
  p.expect('RPAREN');
  return params;
}

function parseFunctionParameter(p: Parser, names: Set<string>): FnParam | null {
  if (!p.check('IDENT')) {
    p.addError(
      `Expected parameter name, got '${p.peek().value || p.peek().kind}'`,
      p.peek().span,
    );
    return null;
  }
  const parameter = p.expect('IDENT');
  const name = parameter.value;
  if (names.has(name)) {
    p.addError(`Duplicate function parameter '${name}'`, parameter.span);
  } else {
    names.add(name);
  }
  return {
    name,
    default: p.eat('COLON') ? p.parseExpr() : null,
  };
}

/** A standalone call owns its terminator so the statement span includes it. */
export function parseCallStatement(p: Parser): CallStatement {
  const name = p.expect('IDENT');
  const call = p.parseFnCallFromIdent(name);
  p.requireSemi();
  return { kind: 'callStmt', call, span: p.spanFrom(name.span) };
}

/** Return blocks have their own comma-separated grammar. */
export function parseReturn(p: Parser): ReturnStatement {
  const start = p.advance().span;
  const body = p.parseReturnBody();
  p.eatSemi();
  return { kind: 'return', body, span: p.spanFrom(start) };
}
