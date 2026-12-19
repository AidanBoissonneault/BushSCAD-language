import type { FitDecl, FitKind, ToleranceLevel } from '@bushscad/ir';
import type { Parser } from '../core/parser.js';
import { fixedCallArgs } from '../expressions/parse-call-arguments.js';

const FIT_KINDS = new Set([
  'clearance',
  'slip',
  'press',
  'interference',
  'loose',
  'tight',
]);
const TOLERANCE_LEVELS = new Set(['normal', 'tight', 'loose']);

const parseFitArgs = fixedCallArgs<Omit<FitDecl, 'kind' | 'span'>>('fit', {
  fitKind: [parseFitKind, 'kind', 'type'],
  fitName: [(p) => p.expect('IDENT').value, 'name', 'fit'],
  relation: [parseFitRelation, 'relation'],
  targetName: [(p) => p.expect('IDENT').value, 'target', 'object'],
  toleranceLevel: [parseToleranceLevel, 'tolerance'],
});

/** Defer defaults until all arguments are bound so explicit normal tolerance occupies its slot. */
export function parseFitDecl(p: Parser): FitDecl {
  const start = p.advance().span;
  p.expect('LPAREN', 'fit syntax is fit(kind, name, through|into, target)');
  const args = parseFitArgs(p);
  p.expect('RPAREN');
  p.requireSemi();
  const span = p.spanFrom(start);
  if (!args.fitKind) p.addError('fit() requires kind', span);
  if (!args.fitName) p.addError('fit() requires name', span);
  if (!args.relation) p.addError('fit() requires relation', span);
  if (!args.targetName) p.addError('fit() requires target', span);
  return {
    kind: 'fit',
    fitKind: args.fitKind ?? 'clearance',
    fitName: args.fitName ?? '',
    relation: args.relation ?? 'through',
    targetName: args.targetName ?? '',
    toleranceLevel: args.toleranceLevel ?? 'normal',
    span,
  };
}

/** Keep invalid spellings in the AST so recovery does not silently substitute a valid option. */
function readChoice(
  p: Parser,
  label: string,
  choices: ReadonlySet<string>,
): string {
  const token = p.expect('IDENT');
  if (!choices.has(token.value))
    p.addError(
      `Unknown ${label} '${token.value}'. Expected: ${[...choices].join(', ')}`,
      token.span,
    );
  return token.value;
}

function parseFitKind(p: Parser): FitKind {
  return readChoice(p, 'fit kind', FIT_KINDS) as FitKind;
}

function parseFitRelation(p: Parser): 'through' | 'into' {
  if (p.eat('THROUGH')) return 'through';
  if (p.eat('INTO')) return 'into';
  p.addError(`Expected 'through' or 'into'`, p.peek().span);
  p.advance();
  return 'through';
}

function parseToleranceLevel(p: Parser): ToleranceLevel {
  return readChoice(p, 'tolerance level', TOLERANCE_LEVELS) as ToleranceLevel;
}
