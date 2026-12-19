import type { TokenKind } from '../core/token-types.js';
import type { Expr, LoftOp } from '@bushscad/ir';
import type { Parser } from '../core/parser.js';
import { parseSketchInput } from '../objects/parse-inputs.js';

const LOFT_RECOVERY_BOUNDARIES = new Set<string>([
  'VAR',
  'ENV',
  'SKETCH',
  'SURFACE',
  'OBJ',
  'REF',
  'PART',
  'FN',
  'FOR',
  'IF',
  'IMPORT',
  'EXPORT',
  'RETURN',
  'FILLET',
  'CHAMFER',
  'SHELL',
  'DRAFT',
  'THREAD',
  'ANCHOR',
  'PLANE',
  'ROTATE',
  'COLOR',
  'MATERIAL',
  'PLACE',
  'DRAWING',
  'ASSERT',
  'FIT',
  'PATH',
  'SWEEP',
  'PATTERN',
  'MIRROR',
  'TRANSFORM',
  'RBRACE',
  'SEMICOLON',
]);

function isLoftNamedArgStart(p: Parser): boolean {
  return (
    (p.peek().kind === 'IDENT' || p.peek().kind === 'GUIDE') &&
    p.peek(1).kind === 'COLON'
  );
}

function isLoftRecoveryBoundary(p: Parser): boolean {
  if (LOFT_RECOVERY_BOUNDARIES.has(p.peek().kind)) return true;
  return p.peek().kind === 'IDENT' && p.peek(1).kind === 'ASSIGN';
}

type LoftArgs = {
  sketches: LoftOp['sketches'];
  profileCount: number;
  needsHeightLabel: boolean;
  heightAhead: boolean;
  height: Expr | null;
  guide: LoftOp['guide'];
  guideWorkplane: LoftOp['guideWorkplane'];
};

/** Duplicates still consume their values so the next profile starts at its own token. */
function parseLoftNamedArg(p: Parser, state: LoftArgs): void {
  const argName = p.advance().value;
  p.advance();
  if (argName === 'height') {
    const value = p.parseExpr();
    if (state.height !== null) {
      p.addError("loft() got duplicate argument 'height'", value.span);
    } else {
      state.height = value;
    }
    return;
  }
  if (argName === 'guide') return parseLoftGuide(p, state);
  p.addError(`Unknown loft argument '${argName}'`, p.peek().span);
  p.parseExpr();
}

/** Stop at statement boundaries so an unfinished loft cannot absorb the following declaration. */
export function parseLoftOp(p: Parser): LoftOp {
  const start = p.advance().span;
  p.expect('LPAREN');
  const state: LoftArgs = {
    height: null,
    guide: null,
    guideWorkplane: undefined,
    sketches: [],
    profileCount: 0,
    needsHeightLabel: false,
    heightAhead: false,
  };
  let stoppedAtBoundary = false;

  while (!p.check('RPAREN', 'EOF')) {
    if (isLoftRecoveryBoundary(p)) {
      p.addError('Unclosed loft(...) before next statement', p.spanFrom(start));
      stoppedAtBoundary = true;
      break;
    }
    if (isLoftNamedArgStart(p)) {
      parseLoftNamedArg(p, state);
      state.heightAhead = false;
    } else if (state.height === null) {
      if (canParseProfile(p, state)) appendProfile(p, state);
      else state.height = p.parseExpr();
    } else if (state.guide === null) {
      parseLoftGuide(p, state);
    } else {
      p.addError(
        `Unexpected extra loft argument '${p.peek().value}'`,
        p.peek().span,
      );
      p.parseExpr();
    }
    p.eat('COMMA');
  }

  if (!stoppedAtBoundary) p.expect('RPAREN');
  if (state.profileCount < 2) {
    p.addError('loft requires at least two profiles', p.spanFrom(start));
  }
  if (!state.height) {
    p.addError('loft requires a height value', p.spanFrom(start));
    state.height = { kind: 'number', value: 0, span: start };
  }
  return {
    kind: 'loft',
    sketches: state.sketches,
    height: state.height,
    guide: state.guide,
    guideWorkplane: state.guideWorkplane,
    span: p.spanFrom(start),
  };
}

/** A profile list fills the initial slots even when the list itself is incomplete. */
function canParseProfile(p: Parser, state: LoftArgs): boolean {
  if (state.needsHeightLabel)
    return state.heightAhead || loftHasNamedHeightAhead(p);
  return (
    p.check('IDENT', 'LBRACE', 'LPAREN', 'LBRACKET') ||
    p.check('RECT', 'CIRCLE', 'ROUNDRECT', 'TRIANGLE', 'POLYGON', 'WORD')
  );
}

/** A bare name leaves the later height label in place. Recheck after nested or malformed operands. */
function appendProfile(p: Parser, state: LoftArgs): void {
  const token = p.peek();
  const input = parseSketchInput(p);
  if (p.peek() === token && !p.check('COMMA'))
    p.fail('Expected loft profile', token.span);
  state.heightAhead = state.needsHeightLabel && input.kind === 'namedSketch';
  state.sketches.push(input);
  state.profileCount += sketchInputCount(input);
  state.needsHeightLabel =
    state.sketches.length >= 2 ||
    input.kind === 'sketchList' ||
    input.kind === 'sketchBodyList';
}

const nestingChange: Partial<Record<TokenKind, number>> = {
  LPAREN: 1,
  LBRACKET: 1,
  RPAREN: -1,
  RBRACKET: -1,
};

/** Only a height label at loft depth makes extra positional inputs profiles. */
function loftHasNamedHeightAhead(p: Parser): boolean {
  let depth = 0;
  for (let i = 0; ; i++) {
    const token = p.peek(i);
    if (
      depth === 0 &&
      token.value === 'height' &&
      p.peek(i + 1).kind === 'COLON'
    )
      return true;
    if (token.kind === 'EOF' || (token.kind === 'RPAREN' && depth === 0))
      return false;
    depth += nestingChange[token.kind] ?? 0;
  }
}

function sketchInputCount(input: LoftOp['sketches'][number]): number {
  if (input.kind === 'sketchList') return input.items.length;
  if (input.kind === 'sketchBodyList') return input.bodyNames.length;
  return 1;
}

/** A duplicate guide must not replace the first guide's workplane. */
function parseLoftGuide(p: Parser, state: LoftArgs): void {
  const guide = parseSketchInput(p);
  const duplicate = state.guide !== null;
  if (duplicate)
    p.addError("loft() got duplicate argument 'guide'", guide.span);
  else state.guide = guide;
  if (!p.eat('IN')) return;
  const wpTok = p.advance();
  const workplane = wpTok.value;
  if (workplane === 'XY' || workplane === 'XZ' || workplane === 'YZ') {
    if (!duplicate) state.guideWorkplane = workplane;
  } else {
    p.addError(
      `Unknown workplane '${workplane}' - expected XY, XZ, or YZ`,
      wpTok.span,
    );
  }
}
