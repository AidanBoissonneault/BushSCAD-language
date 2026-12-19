import type {
  ASTSourceSpan,
  Expr,
  RepeatableSpatialRef,
  RadialCurve,
  RadialCurveKind,
  RadialDirection,
  RadialSections,
  RevolveAxisRef,
} from '@bushscad/ir';
import type { Parser } from '../../core/parser.js';
import type { Token } from '../../core/token-types.js';
import { parseAxisRef } from '../../references/parse-axis-ref.js';
import { expectName } from '../../expressions/parse-names.js';
import { parseFaceRefFromIdent } from '../../references/parse-refs.js';

export type RadialArgs = {
  axis: RevolveAxisRef | null;
  angle: Expr | null;
  length: Expr | null;
  between: { a: RepeatableSpatialRef; b: RepeatableSpatialRef } | null;
  to: RepeatableSpatialRef | null;
  along: string | null;
  curve: RadialCurve;
  direction: RadialDirection;
  start: Expr | null;
  twist: Expr | null;
  taper: Expr | null;
  radius: Expr | null;
  sections: RadialSections;
  from: RepeatableSpatialRef | null;
};

type RadialArgParser = (p: Parser, args: RadialArgs) => void;

function parseRadialExtentRef(p: Parser): RepeatableSpatialRef {
  if (p.check('AT_SIGN')) return p.parsePlacement();
  return parseFaceRefFromIdent(p, p.expect('IDENT'));
}

/** Curve labels can contain hyphens even though the lexer treats each minus as an operator. */
function readHyphenatedName(
  p: Parser,
  first: { value: string; span: ASTSourceSpan },
): { name: string; span: ASTSourceSpan } {
  let name = first.value;
  while (
    p.peek().kind === 'MINUS' &&
    (p.peek(1).kind === 'IDENT' || p.peek(1).kind === 'IN')
  ) {
    p.advance();
    const next = p.advance();
    name += `-${next.value}`;
  }
  return { name, span: p.spanFrom(first.span) };
}

const VALID_CURVE_KINDS = new Set<RadialCurveKind>([
  'natural',
  'linear',
  'ease',
  'ease-in',
  'ease-out',
  'ease-in-out',
  'step-start',
  'step-end',
]);

/** Preserve both the curve label span and the complete control-point span for diagnostics. */
function parseRadialCurve(p: Parser): RadialCurve {
  const startTok = p.peek();
  if (startTok.kind !== 'IDENT' && startTok.kind !== 'LINEAR') {
    p.addError(`Expected curve name, got ${startTok.kind}`, startTok.span);
    p.advance();
    return { kind: 'natural', span: startTok.span };
  }
  const first = p.advance();
  const { name, span } = readHyphenatedName(p, first);
  if (name === 'cubic-bezier') {
    p.expect('LPAREN');
    const x1 = p.parseExpr();
    p.expect('COMMA');
    const y1 = p.parseExpr();
    p.expect('COMMA');
    const x2 = p.parseExpr();
    p.expect('COMMA');
    const y2 = p.parseExpr();
    p.expect('RPAREN');
    return {
      kind: 'cubic-bezier',
      x1,
      y1,
      x2,
      y2,
      span: p.spanFrom(first.span),
    };
  }
  if (VALID_CURVE_KINDS.has(name as RadialCurveKind)) {
    return { kind: name as RadialCurveKind, span };
  }
  p.addError(
    `Unknown curve '${name}' - expected natural, linear, ease, ease-in, ease-out, ease-in-out, step-start, step-end, or cubic-bezier(...)`,
    span,
  );
  return { kind: 'natural', span };
}

function parseRadialDirection(p: Parser): RadialDirection {
  const tok = p.peek();
  if (tok.kind === 'IDENT' && (tok.value === 'ccw' || tok.value === 'cw')) {
    p.advance();
    return tok.value;
  }
  p.addError(`Expected direction 'ccw' or 'cw', got '${tok.value}'`, tok.span);
  p.advance();
  return 'ccw';
}

function parseRadialSections(p: Parser): RadialSections {
  if (
    p.check('AUTO') ||
    (p.peek().kind === 'IDENT' && p.peek().value === 'auto')
  ) {
    p.advance();
    return { kind: 'auto' };
  }
  return { kind: 'expr', value: p.parseExpr() };
}

function parseBetweenArg(p: Parser): {
  a: RepeatableSpatialRef;
  b: RepeatableSpatialRef;
} {
  p.expect('LPAREN');
  const a = parseRadialExtentRef(p);
  p.expect('COMMA');
  const b = parseRadialExtentRef(p);
  p.expect('RPAREN');
  return { a, b };
}

const RADIAL_ARG_PARSERS: Record<string, RadialArgParser> = {
  axis: (p, args) => {
    args.axis = parseAxisRef(p);
  },
  angle: (p, args) => {
    args.angle = p.parseExpr();
  },
  length: (p, args) => {
    args.length = p.parseExpr();
  },
  between: (p, args) => {
    args.between = parseBetweenArg(p);
  },
  curve: (p, args) => {
    args.curve = parseRadialCurve(p);
  },
  direction: (p, args) => {
    args.direction = parseRadialDirection(p);
  },
  start: (p, args) => {
    args.start = p.parseExpr();
  },
  twist: (p, args) => {
    args.twist = p.parseExpr();
  },
  taper: (p, args) => {
    args.taper = p.parseExpr();
  },
  radius: (p, args) => {
    args.radius = p.parseExpr();
  },
  sections: (p, args) => {
    args.sections = parseRadialSections(p);
  },
  from: (p, args) => {
    args.from = parseRadialExtentRef(p);
  },
  to: (p, args) => {
    args.to = parseRadialExtentRef(p);
  },
  along: (p, args) => {
    args.along = expectName(p).value;
  },
};

const RADIAL_NAMED_ARG_KINDS = new Set<string>([
  'IDENT',
  'BETWEEN',
  'RADIUS',
  'AROUND',
  'FROM',
  'ALONG',
]);

function isRadialNamedArgStart(token: Token, next: Token): boolean {
  return RADIAL_NAMED_ARG_KINDS.has(token.kind) && next.kind === 'COLON';
}

const options = [
  'curve',
  'direction',
  'start',
  'twist',
  'taper',
  'radius',
  'sections',
] as const;
const positional = {
  axis: ['axis', 'angle', 'length', ...options],
  extent: ['angle', 'length', ...options],
  'from-extent': ['from', 'angle', 'length', ...options],
  between: ['between', ...options],
  bridge: ['from', 'to', 'along', ...options],
} as const satisfies Record<string, readonly (keyof RadialArgs)[]>;

/** Consume duplicate values for recovery without overwriting the first binding. */
function parseNamedRadialArg(
  p: Parser,
  args: RadialArgs,
  supplied: Set<string>,
): void {
  const tok = p.advance();
  p.advance();
  const parseArg = RADIAL_ARG_PARSERS[tok.value];
  if (!parseArg) {
    p.addError(`Unknown radial argument '${tok.value}'`, p.peek().span);
    p.parseExpr();
  } else if (supplied.has(tok.value)) {
    p.addError(
      `radial operation got duplicate argument '${tok.value}'`,
      tok.span,
    );
    parseArg(p, { ...args });
  } else {
    parseArg(p, args);
    supplied.add(tok.value);
  }
}

/** Lock the grammar at the first positional argument. Explicit defaults still occupy their slots. */
export function parseRadialArgs(
  p: Parser,
  startSpan: ASTSourceSpan,
): RadialArgs {
  const args: RadialArgs = {
    axis: null,
    angle: null,
    length: null,
    between: null,
    to: null,
    along: null,
    curve: { kind: 'natural', span: startSpan },
    direction: 'ccw',
    start: null,
    twist: null,
    taper: null,
    radius: null,
    sections: { kind: 'auto' },
    from: null,
  };

  let slots: readonly (keyof RadialArgs)[] | undefined;
  let next = 0;
  const supplied = new Set<string>();
  while (p.eat('COMMA')) {
    const tok = p.peek();
    if (p.check('RPAREN', 'EOF')) break;
    if (isRadialNamedArgStart(tok, p.peek(1))) {
      parseNamedRadialArg(p, args, supplied);
      continue;
    }
    slots ??= positional[radialPositionalMode(p, args)];
    while (next < slots.length && supplied.has(slots[next])) next++;
    const slot = slots[next++];
    if (!slot) {
      const value = p.parseExpr();
      p.addError(
        'radial operation received too many positional arguments',
        value.span,
      );
    } else {
      RADIAL_ARG_PARSERS[slot](p, args);
      supplied.add(slot);
    }
  }
  return args;
}

/** An existing binding takes precedence over lookahead when named and positional forms mix. */
function radialPositionalMode(
  p: Parser,
  args: RadialArgs,
): keyof typeof positional {
  if (args.axis !== null) return 'axis';
  if (args.between !== null) return 'between';
  if (args.to !== null || args.along !== null) return 'bridge';
  return inferRadialMode(p, args.from !== null);
}

/** A single placement can introduce an angle extent. Two require a bridge. */
function inferRadialMode(p: Parser, hasFrom: boolean): keyof typeof positional {
  if (p.check('LPAREN')) return 'between';
  if (isPlacementAtOffset(p, 0)) {
    return hasFrom || nextRadialArgumentIsPlacement(p)
      ? 'bridge'
      : 'from-extent';
  }
  if (hasFrom) return 'extent';
  return isWorldAxisToken(p) ? 'axis' : 'extent';
}

function isWorldAxisToken(p: Parser): boolean {
  return (
    p.peek().kind === 'IDENT' &&
    ['x', 'y', 'z'].includes(p.peek().value) &&
    p.peek(1).kind !== 'DOT'
  );
}

/** Commas inside selectors and local offsets do not separate bridge endpoints. */
function nextRadialArgumentIsPlacement(p: Parser): boolean {
  let depth = 0;
  for (let offset = 0; ; offset++) {
    const token = p.peek(offset);
    if (isEndOfRadialArgumentList(token, depth)) return false;
    if (token.kind === 'COMMA' && depth === 0)
      return isPlacementAtOffset(p, offset + 1);
    depth = nextRadialScanDepth(depth, token);
  }
}

function isEndOfRadialArgumentList(
  token: ReturnType<Parser['peek']>,
  depth: number,
): boolean {
  return token.kind === 'EOF' || (token.kind === 'RPAREN' && depth === 0);
}

function isPlacementAtOffset(p: Parser, offset: number): boolean {
  const token = p.peek(offset);
  return (
    token.kind === 'AT_SIGN' ||
    (token.kind === 'IDENT' && p.peek(offset + 1).kind === 'DOT')
  );
}

function nextRadialScanDepth(
  depth: number,
  token: ReturnType<Parser['peek']>,
): number {
  if (token.kind === 'LPAREN' || token.kind === 'LBRACKET') return depth + 1;
  if (token.kind === 'RPAREN' || token.kind === 'RBRACKET') return depth - 1;
  return depth;
}
