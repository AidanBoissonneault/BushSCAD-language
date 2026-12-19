import type { CutOp, SolidCutOp, SolidCutTool, SweepCutOp } from '@bushscad/ir';
import type { Parser } from '../core/parser.js';
import type { TokenKind } from '../core/token-types.js';
import {
  parseExtrudeOp,
  parseThickenOp,
} from '../objects/parse-object-basics.js';
import {
  parseNamedObjectInput,
  parseSketchInput,
} from '../objects/parse-inputs.js';
import { parseThroughDepthFrom } from './parse-depth.js';
import { parseLoftOp } from './parse-loft.js';
import { parseRevolveOp } from './parse-revolve.js';
import { parseSweepOp, parseSweepCutOp } from './parse-sweep.js';
import { placementRequestsWrap } from './parse-wrap.js';

type ToolParser = (
  p: Parser,
) => Extract<SolidCutTool, { kind: 'operation' }>['operation'];

/** Inline tools must accept the same operands as their standalone object operations. */
export const solidTools: Partial<Record<TokenKind, ToolParser>> = {
  EXTRUDE: parseExtrudeOp,
  REVOLVE: parseRevolveOp,
  LOFT: parseLoftOp,
  SWEEP: parseSweepOp,
  THICKEN: parseThickenOp,
};

/** A placement selects a solid tool. A depth or through extent retains the older sweep-cut grammar. */
export function parseCutOp(p: Parser): CutOp | SolidCutOp | SweepCutOp {
  if (p.peek(1).kind === 'LPAREN') {
    const kind = p.peek(2).kind;
    const parser = solidTools[kind];
    if (parser && followedByPlacement(p)) return parseSolidCut(p, parser);
    if (kind === 'SWEEP') return parseSweepCutOp(p);
    if (
      kind === 'IDENT' &&
      p.peek(3).kind === 'COMMA' &&
      p.peek(4).kind === 'AT_SIGN'
    )
      return parseSolidCut(p);
  }
  const start = p.advance().span;
  p.expect('LPAREN');
  const sketch = parseSketchInput(p);
  p.expect('COMMA');

  const { through, depth, from } = parseThroughDepthFrom(p);

  p.expect('RPAREN');
  return {
    kind: 'cut',
    sketch,
    through,
    depth,
    from,
    wrap: placementRequestsWrap(from),
    span: p.spanFrom(start),
  };
}

function parseSolidCut(p: Parser, parser?: ToolParser): SolidCutOp {
  const start = p.advance().span;
  p.expect('LPAREN');
  const toolStart = p.peek().span;
  const tool: SolidCutTool = parser
    ? { kind: 'operation', operation: parser(p), span: p.spanFrom(toolStart) }
    : {
        kind: 'object',
        object: parseNamedObjectInput(p),
        span: p.spanFrom(toolStart),
      };
  p.expect('COMMA');
  const from = p.parsePlacement();
  p.expect('RPAREN');
  return { kind: 'solid_cut', tool, from, span: p.spanFrom(start) };
}

/** Commas in nested tool calls cannot separate the outer cut arguments. */
function followedByPlacement(p: Parser): boolean {
  let depth = 0;
  for (let i = 2; ; i++) {
    const tok = p.peek(i);
    if (tok.kind === 'EOF') return false;
    if (tok.kind === 'LPAREN') depth++;
    if (tok.kind !== 'RPAREN') continue;
    depth--;
    if (depth === 0)
      return p.peek(i + 1).kind === 'COMMA' && p.peek(i + 2).kind === 'AT_SIGN';
  }
}
