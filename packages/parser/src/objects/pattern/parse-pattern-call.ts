import type { ASTSourceSpan } from '@bushscad/ir';
import type { Parser } from '../../core/parser.js';
import { tryParseNamedCallArg } from '../../expressions/parse-call-arguments.js';
import { parseObjectTargetName } from '../../expressions/parse-names.js';
import type { PatternCallArgs } from './types.js';

type Slot = keyof PatternCallArgs;

/** Combined spacing conflicts with either axis, while independent axes can coexist. */
function occupied(args: PatternCallArgs, slot: Slot): boolean {
  if (slot === 'spacing')
    return args.spacingX !== null || args.spacingY !== null;
  if (slot === 'spacingX' || slot === 'spacingY')
    return args.spacing || args[slot] !== null;
  return args[slot] !== null;
}

/** Aliases share one handler. A duplicate must consume an expression without replacing the first binding. */
function label(name: Slot) {
  return (span: ASTSourceSpan, p: Parser, args: PatternCallArgs) => {
    const slot = name === 'count' && args.mode !== 'radial' ? 'countX' : name;
    if (occupied(args, slot)) {
      p.addError(`pattern() got duplicate argument '${slot}'`, span);
      p.parseExpr();
    } else bind(p, args, slot);
  };
}

const target = label('target'),
  mode = label('mode'),
  countX = label('countX'),
  countY = label('countY'),
  spacingX = label('spacingX'),
  spacingY = label('spacingY'),
  around = label('around');
const LABELS = {
  target,
  object: target,
  mode,
  kind: mode,
  type: mode,
  count: label('count'),
  countX,
  x: countX,
  count_x: countX,
  countY,
  y: countY,
  count_y: countY,
  spacing: label('spacing'),
  spacingX,
  spacing_x: spacingX,
  spacingY,
  spacing_y: spacingY,
  around,
  axis: around,
};

/** Positional and labeled slots must accept the same value syntax. */
function bind(p: Parser, args: PatternCallArgs, slot: Slot): void {
  switch (slot) {
    case 'target':
      args.target = parseObjectTargetName(p);
      return;
    case 'mode': {
      const token = p.advance();
      if (token.value !== 'linear' && token.value !== 'radial')
        p.addError(`Unknown pattern mode '${token.value}'`, token.span);
      args.mode = token.value === 'radial' ? 'radial' : 'linear';
      return;
    }
    case 'around':
      args.around = p.parseFaceRefFromIdent(p.expect('IDENT'));
      return;
    case 'spacing': {
      const value = p.parseExpr();
      args.spacing = true;
      if (value.kind === 'tuple') {
        args.spacingX = value.x;
        args.spacingY = value.y;
      } else args.spacingX = value;
      return;
    }
    default:
      args[slot] = p.parseExpr();
  }
}

const LINEAR_SLOTS = ['countX', 'spacingX', 'countY'] as const;
const RADIAL_SLOTS = ['count', 'around'] as const;

/** Positional spacing needs only a free X slot, even when Y was supplied first. */
function nextSlot(p: Parser, args: PatternCallArgs): Slot | null {
  if (args.target === null) return 'target';
  if (args.mode === null && p.check('LINEAR', 'RADIAL')) return 'mode';
  const slots = args.mode === 'radial' ? RADIAL_SLOTS : LINEAR_SLOTS;
  const slot = slots.find((key) => args[key] === null);
  return slot === 'spacingX' ? 'spacing' : (slot ?? null);
}

/** Preserve argument order because a late mode changes the meaning of subsequent counts. */
export function parsePatternCallArgs(p: Parser): PatternCallArgs {
  const args: PatternCallArgs = {
    target: null,
    mode: null,
    countX: null,
    countY: null,
    spacing: false,
    spacingX: null,
    spacingY: null,
    count: null,
    around: null,
  };
  while (!p.check('RPAREN', 'EOF')) {
    if (!tryParseNamedCallArg(p, 'pattern', LABELS, p, args)) {
      const slot = nextSlot(p, args);
      if (slot) bind(p, args, slot);
      else {
        const extra = p.parseExpr();
        const limit = args.mode === 'radial' ? 2 : 3;
        p.addError(
          `pattern(${args.mode ?? 'linear'}) accepts at most ${limit} value arguments`,
          extra.span,
        );
      }
    }
    if (!p.eat('COMMA')) break;
  }
  return args;
}
