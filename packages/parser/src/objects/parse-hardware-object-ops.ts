import type {
  Expr,
  HardwareSpecKind,
  HardwareSpecRef,
  HeatsetInsertOp,
  HoleOp,
  RepeatableSpatialRef,
} from '@bushscad/ir';
import type { Parser } from '../core/parser.js';
import {
  parseThroughDepthFrom,
  tryParseNamedDepth,
} from '../geometry/parse-depth.js';

/** Join a separate fractional size token without consuming the dot before a specifier. */
function parseSizeIdent(p: Parser): string {
  const size = p.expect('IDENT').value;
  if (!p.check('DOT') || p.peek(1).kind !== 'NUMBER') return size;
  p.advance();
  return size + '.' + p.advance().value;
}

const VALID_SPEC_KINDS = new Set<string>([
  'clearance',
  'tap',
  'counterbore',
  'countersink',
  'heatset_insert',
  'pilot',
]);

/** Hardware selects the profile, while depth and placement follow the cut grammar. */
export function parseHoleOp(p: Parser): HoleOp {
  const start = p.advance().span;
  p.expect('LPAREN');

  const size = parseSizeIdent(p);
  p.expect('DOT');
  const specKindTok = p.advance();
  const specKindVal = specKindTok.value;
  if (!VALID_SPEC_KINDS.has(specKindVal)) {
    p.addError(
      `Unknown hole spec kind '${specKindVal}' - expected clearance, tap, counterbore, countersink, heatset_insert, or pilot`,
      specKindTok.span,
    );
  }
  const spec: HardwareSpecRef = {
    size,
    specKind: specKindVal as HardwareSpecKind,
    span: p.spanFrom(start),
  };

  p.expect('COMMA');

  const { through, depth, from } = parseThroughDepthFrom(p);

  p.expect('RPAREN');
  return { kind: 'hole', spec, through, depth, from, span: p.spanFrom(start) };
}

/** Unlike holes, inserts may rely on the hardware specification for depth. */
export function parseHeatsetInsertOp(p: Parser): HeatsetInsertOp {
  const start = p.advance().span;
  p.expect('LPAREN');

  const size = parseSizeIdent(p);

  let depth: Expr | null = null;
  let from: RepeatableSpatialRef | null = null;

  while (p.eat('COMMA')) {
    const namedDepth = tryParseNamedDepth(p);
    if (namedDepth !== null) {
      depth = namedDepth;
    } else if (p.check('AT_SIGN')) {
      from = p.parsePlacement();
    } else {
      p.eat('COMMA');
      break;
    }
  }

  if (from === null && p.check('AT_SIGN')) {
    from = p.parsePlacement();
  }

  p.expect('RPAREN');
  return { kind: 'heatset_insert', size, depth, from, span: p.spanFrom(start) };
}
