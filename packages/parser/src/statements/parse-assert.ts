import type { ASTSourceSpan, AssertStatement } from '@bushscad/ir';
import type { Parser } from '../core/parser.js';
import {
  claimCallArgument,
  tryParseNamedCallArg,
} from '../expressions/parse-call-arguments.js';

/** Delay the missing-condition diagnostic until the statement terminator has been consumed. */
export function parseAssert(p: Parser): AssertStatement {
  const start = p.peek().span;
  p.advance();
  p.expect('LPAREN', 'assert syntax is assert(condition)');
  const args = parseAssertCallArgs(p);
  p.expect('RPAREN');
  p.requireSemi();
  return {
    kind: 'assert',
    condition: args.condition ?? missingCondition(p),
    severity: args.severity,
    message: args.message,
    span: p.spanFrom(start),
  };
}

type AssertArgs = {
  condition: AssertStatement['condition'] | null;
  severity: 'error' | 'warning';
  message: string | null;
  supplied: Set<'condition' | 'severity' | 'message'>;
};

/** Named and positional arguments share slots, including the two reserved by warning. */
function parseAssertCallArgs(p: Parser): AssertArgs {
  const args: AssertArgs = {
    condition: null,
    severity: 'error',
    message: null,
    supplied: new Set(),
  };
  const handlers = {
    condition: (span: ASTSourceSpan) => read('condition', span),
    severity: (span: ASTSourceSpan) => read('severity', span),
    message: (span: ASTSourceSpan) => read('message', span),
    warning: (span: ASTSourceSpan) => {
      // A fresh warning message sets severity even if an earlier severity was diagnosed.
      if (claimCallArgument(p, 'assert', 'severity', args.supplied, span))
        args.severity = 'warning';
      if (read('message', span)) args.severity = 'warning';
    },
  };
  function read(
    slot: 'condition' | 'severity' | 'message',
    span: ASTSourceSpan,
  ): boolean {
    if (!claimCallArgument(p, 'assert', slot, args.supplied, span)) {
      p.parseExpr();
      return false;
    }
    if (slot === 'condition') args.condition = p.parseExpr();
    else if (slot === 'severity') args.severity = parseAssertSeverity(p);
    else args.message = p.expect('STRING').value;
    return true;
  }
  while (!p.check('RPAREN', 'EOF')) {
    if (!tryParseNamedCallArg(p, 'assert', handlers))
      parseAssertPositionalArg(p, args);
    if (!p.eat('COMMA')) break;
  }
  return args;
}

/** A string may follow the condition directly when severity is omitted. */
function parseAssertPositionalArg(p: Parser, args: AssertArgs): void {
  if (!args.supplied.has('condition')) {
    args.supplied.add('condition');
    args.condition = p.parseExpr();
    return;
  }
  if (
    !args.supplied.has('severity') &&
    (p.check('WARNING') ||
      (p.peek().kind === 'IDENT' &&
        ['error', 'warning'].includes(p.peek().value)))
  ) {
    args.supplied.add('severity');
    args.severity = parseAssertSeverity(p);
    return;
  }
  if (!args.supplied.has('message') && p.check('STRING')) {
    args.supplied.add('message');
    args.message = p.advance().value;
    return;
  }
  p.addError(
    'assert() accepts condition, severity, and message',
    p.peek().span,
  );
  p.advance();
}

function parseAssertSeverity(p: Parser): 'error' | 'warning' {
  const tok = p.advance();
  if (tok.value === 'error' || tok.value === 'warning') return tok.value;
  p.addError(`Unknown assert severity '${tok.value}'`, tok.span);
  return 'error';
}

function missingCondition(p: Parser): AssertStatement['condition'] {
  const span = p.peek().span;
  p.addError('assert() requires condition', span);
  return { kind: 'bool', value: true, span };
}
