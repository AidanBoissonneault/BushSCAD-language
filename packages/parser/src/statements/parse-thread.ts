import type {
  ASTSourceSpan,
  Expr,
  ThreadDetail,
  ThreadDirection,
} from '@bushscad/ir';
import type { Parser } from '../core/parser.js';
import { tryParseNamedCallArg } from '../expressions/parse-call-arguments.js';
import { parseObjectTargetName } from '../expressions/parse-names.js';

type ThreadArgs = Partial<Omit<ThreadDetail, 'kind' | 'span'>>;

/** Keep partial calls usable by the editor while reporting missing arguments in signature order. */
export function parseThread(p: Parser): ThreadDetail {
  const start = p.advance().span;
  p.expect('LPAREN', 'thread syntax is thread(target, type, d, pitch, ...)');
  const args = parseThreadCallArgs(p);
  p.expect('RPAREN');
  if (args.target === undefined)
    p.addError('Thread requires a target object', p.spanFrom(start));
  if (args.threadType === undefined)
    p.addError('Thread requires type external or internal', p.spanFrom(start));
  if (args.diameter === undefined) {
    p.addError('Thread requires diameter', p.spanFrom(start));
    args.diameter = missingNumber(p, start);
  }
  if (args.pitch === undefined) {
    p.addError('Thread requires pitch', p.spanFrom(start));
    args.pitch = missingNumber(p, start);
  }
  p.requireSemi();
  return {
    kind: 'thread',
    target: args.target ?? '',
    threadType: args.threadType ?? 'external',
    diameter: args.diameter,
    pitch: args.pitch,
    length: args.length ?? null,
    direction: args.direction ?? 'regular',
    angle: args.angle ?? null,
    span: p.spanFrom(start),
  };
}

/** Aliases reserve the same position. A later positional value fills the earliest unclaimed slot. */
function parseThreadCallArgs(p: Parser): ThreadArgs {
  const args: ThreadArgs = {};
  let next = 0;
  while (!p.check('RPAREN', 'EOF')) {
    if (!tryParseNamedCallArg(p, 'thread', handlers, p, args)) {
      while (next < slots.length && args[slots[next]] !== undefined) next++;
      if (next < slots.length) readSlot(p, args, slots[next++], p.peek().span);
      else {
        const extra = p.parseExpr();
        p.addError(
          'thread() accepts at most 7 positional arguments',
          extra.span,
        );
      }
    }
    if (!p.eat('COMMA')) break;
  }
  return args;
}

const slots = [
  'target',
  'threadType',
  'diameter',
  'pitch',
  'length',
  'direction',
  'angle',
] as const;
type Slot = (typeof slots)[number];
const named =
  (slot: Slot) => (span: ASTSourceSpan, p: Parser, args: ThreadArgs) =>
    readSlot(p, args, slot, span);
const target = named('target'),
  diameter = named('diameter'),
  angle = named('angle'),
  direction = named('direction');
const handlers = {
  target,
  object: target,
  type: named('threadType'),
  d: diameter,
  diameter,
  pitch: named('pitch'),
  length: named('length'),
  angle,
  degrees: angle,
  direction,
  handedness: direction,
  hand: direction,
  depth: (span: ASTSourceSpan, p: Parser) => parseRemovedThreadDepth(p, span),
};

/** Consume and validate the duplicate before reporting the collision. */
function readSlot(
  p: Parser,
  args: ThreadArgs,
  slot: Slot,
  span: ASTSourceSpan,
): void {
  if (slot === 'target') assign(args, slot, parseObjectTargetName(p), p, span);
  else if (slot === 'threadType')
    assign(args, slot, parseThreadType(p), p, span);
  else if (slot === 'direction')
    assign(args, slot, parseThreadDirection(p), p, span);
  else assign(args, slot, p.parseExpr(), p, span);
}
function assign<K extends Slot>(
  args: ThreadArgs,
  slot: K,
  value: ThreadArgs[K],
  p: Parser,
  span: ASTSourceSpan,
): void {
  if (args[slot] !== undefined)
    p.addError(`thread() got duplicate argument '${slot}'`, span);
  else args[slot] = value;
}

function parseThreadType(p: Parser): 'external' | 'internal' {
  const typeTok = p.advance();
  if (typeTok.value === 'external' || typeTok.value === 'internal') {
    return typeTok.value;
  }
  p.addError(
    `Unknown thread type '${typeTok.value}'; expected 'external' or 'internal'`,
    typeTok.span,
  );
  return 'external';
}

function parseRemovedThreadDepth(p: Parser, span: Expr['span']): void {
  p.addError(
    `Thread 'depth:' is no longer supported; use 'length:' to set thread extent`,
    span,
  );
  p.parseExpr();
}

function missingNumber(p: Parser, start: ASTSourceSpan): Expr {
  return { kind: 'number', value: 0, span: p.spanFrom(start) };
}

/** Both split and compact spellings must produce the same evaluator direction. */
function parseThreadDirection(p: Parser): ThreadDirection {
  const first = p.advance();
  const normalized = first.value.toLowerCase().replace(/-/g, '_');
  if (
    normalized === 'counter' &&
    p.peek().value?.toLowerCase() === 'clockwise'
  ) {
    p.advance();
    return 'counter_clockwise';
  }
  if (
    normalized === 'regular' ||
    normalized === 'clockwise' ||
    normalized === 'counter_clockwise' ||
    normalized === 'counterclockwise'
  ) {
    return normalized === 'counterclockwise' ? 'counter_clockwise' : normalized;
  }
  p.addError(
    `Unknown thread direction '${first.value}'; expected 'regular', 'clockwise', or 'counter_clockwise'`,
    first.span,
  );
  return 'regular';
}
