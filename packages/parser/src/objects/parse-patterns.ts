import type {
  ASTSourceSpan,
  Expr,
  PatternLinearStmt,
  PatternRadialStmt,
} from '@bushscad/ir';
import type { Parser } from '../core/parser.js';
import { parsePatternCallArgs } from './pattern/parse-pattern-call.js';
import type { PatternCallArgs } from './pattern/types.js';

/** Pattern spans stop at the last argument so missing-value diagnostics exclude closing punctuation. */
export function parsePattern(p: Parser): PatternLinearStmt | PatternRadialStmt {
  const start = p.advance().span;
  p.expect('LPAREN', 'pattern syntax is pattern(target, linear|radial, ...)');
  const args = parsePatternCallArgs(p);
  const statement = finishPattern(p, args, start);
  p.expect('RPAREN');
  p.requireSemi();
  return statement;
}

/** Counts supplied before a radial mode occupy the linear X slot and serve as a fallback. */
function finishPattern(
  p: Parser,
  args: PatternCallArgs,
  start: ASTSourceSpan,
): PatternLinearStmt | PatternRadialStmt {
  const span = p.spanFrom(start);
  const target = args.target ?? '';
  if (!target) p.addError('pattern() requires target', span);
  function required(value: Expr | null, message: string): Expr {
    if (value) return value;
    p.addError(message, span);
    return { kind: 'number', value: 0, span: start };
  }
  if (args.mode === 'radial') {
    const count = required(
      args.count ?? args.countX,
      'pattern(radial) requires count',
    );
    if (!args.around) p.addError('pattern(radial) requires around', span);
    return {
      kind: 'patternRadial',
      target,
      count,
      around: args.around ?? { kind: 'faceRef', chain: [], span },
      span,
    };
  }
  return {
    kind: 'patternLinear',
    target,
    countX: required(args.countX, 'pattern(linear) requires x count'),
    countY: args.countY,
    spacingX: required(args.spacingX, 'pattern(linear) requires spacing'),
    spacingY: args.spacingY,
    span,
  };
}
