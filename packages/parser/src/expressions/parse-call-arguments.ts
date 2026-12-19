import type { Token } from '../core/token-types.js';
import type { ASTSourceSpan, Expr, FnCallExpr } from '@bushscad/ir';
import type { Parser } from '../core/parser.js';

type NamedArgHandler<T extends unknown[]> = (
  span: ASTSourceSpan,
  ...context: T
) => void;

/** Aliases and positional values must compete for the same canonical slot. */
export function claimCallArgument(
  p: Parser,
  callName: string,
  slot: string,
  supplied: Set<string>,
  span: ASTSourceSpan,
): boolean {
  if (supplied.has(slot)) {
    p.addError(`${callName}() got duplicate argument '${slot}'`, span);
    return false;
  }
  supplied.add(slot);
  return true;
}

/** Static handlers can share a table across parses while keeping arguments local to each call. */
export function tryParseNamedCallArg<T extends unknown[]>(
  p: Parser,
  callName: string,
  handlers: Readonly<Record<string, NamedArgHandler<T>>>,
  ...context: T
): boolean {
  if (!p.isNamedArgToken(p.peek()) || p.peek(1).kind !== 'COLON') return false;
  const nameTok = p.advance();
  p.advance();
  const handler = handlers[nameTok.value];
  if (handler) {
    handler(nameTok.span, ...context);
  } else {
    p.addError(
      `${callName}() does not accept argument '${nameTok.value}'`,
      nameTok.span,
    );
    p.parseExpr();
  }
  return true;
}

/** Field order defines positional order. Build alias handlers once so calls only allocate their values. */
export function fixedCallArgs<T extends object>(
  name: string,
  fields: {
    [K in keyof T]: readonly [(p: Parser) => T[K], string, ...string[]];
  },
): (p: Parser) => Partial<T> {
  const slots: Array<Extract<keyof T, string>> = [];
  const handlers: Record<string, NamedArgHandler<[Parser, Partial<T>]>> = {};
  for (const slot in fields) {
    slots.push(slot);
    const [read, ...labels] = fields[slot];
    const bind = (span: ASTSourceSpan, p: Parser, args: Partial<T>) => {
      // Invalid values still need diagnostics before the duplicate label is reported.
      const value = read(p);
      if (args[slot] !== undefined)
        p.addError(`${name}() got duplicate argument '${slot}'`, span);
      else args[slot] = value;
    };
    for (const label of labels) handlers[label] = bind;
  }
  return (p) => {
    const args: Partial<T> = {};
    let next = 0;
    while (!p.check('RPAREN', 'EOF')) {
      if (!tryParseNamedCallArg(p, name, handlers, p, args)) {
        while (next < slots.length && args[slots[next]] !== undefined) next++;
        const slot = slots[next++];
        if (slot !== undefined) args[slot] = fields[slot][0](p);
        else {
          p.addError(
            `${name}() accepts at most ${slots.length} positional arguments`,
            p.peek().span,
          );
          p.advance();
        }
      }
      if (!p.eat('COMMA')) break;
    }
    return args;
  };
}

/** Keep positional and labeled arguments separate so binding can wait for the function signature. */
export function parseFnCallFromIdent(p: Parser, name: Token): FnCallExpr {
  p.expect('LPAREN');
  const args: Expr[] = [];
  const namedArgs: FnCallExpr['namedArgs'] = [];

  while (!p.check('RPAREN', 'EOF')) {
    if (p.peek(1).kind === 'COLON' && p.isNamedArgToken(p.peek())) {
      const argName = p.advance().value;
      p.advance();
      namedArgs.push({ name: argName, value: p.parseExpr() });
    } else {
      args.push(p.parseExpr());
    }
    p.eat('COMMA');
  }
  p.expect('RPAREN');
  return {
    kind: 'call',
    name: name.value,
    args,
    namedArgs,
    span: p.spanFrom(name.span),
  };
}
