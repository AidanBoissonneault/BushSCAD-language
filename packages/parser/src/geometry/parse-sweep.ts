import type { SweepCutOp, SweepOp, SweepOrientation } from '@bushscad/ir';
import type { Parser } from '../core/parser.js';
import { parseThroughDepthFrom } from './parse-depth.js';
import { parsePathInput, parseSketchInput } from '../objects/parse-inputs.js';

function parseSweepHeader(p: Parser): Pick<SweepOp, 'sketch' | 'path'> {
  const sketch = parseSketchInput(p);
  p.expect('ALONG');
  const path = parsePathInput(p);
  return { sketch, path };
}

function parseSweepOrientation(p: Parser): SweepOrientation {
  const tok = p.advance();
  if (
    tok.value === 'fixed' ||
    tok.value === 'binormal' ||
    tok.value === 'default'
  ) {
    return tok.value;
  }
  p.addError(
    `Unknown sweep orientation '${tok.value}' - expected default, fixed, or binormal`,
    tok.span,
  );
  return 'default';
}

/** Validate each orientation before reporting duplicates so errors stay in source order. */
function parseSweepOrientations(
  p: Parser,
  stopBeforeCutExtent = false,
): SweepOrientation {
  let orientation: SweepOrientation | undefined;
  while (p.check('COMMA') && !isSweepCutExtentStart(p, stopBeforeCutExtent)) {
    p.advance();
    if (p.check('RPAREN', 'EOF')) break;
    const token = p.peek();
    if (p.check('IDENT', 'AROUND') && p.peek(1).kind === 'COLON') {
      p.advance();
      p.advance();
      if (token.value !== 'orientation') {
        p.addError(`Unknown sweep argument '${token.value}'`, token.span);
        p.parseExpr();
        continue;
      }
    }
    const parsed = parseSweepOrientation(p);
    if (orientation !== undefined)
      p.addError("sweep() got duplicate argument 'orientation'", token.span);
    else orientation = parsed;
  }
  return orientation ?? 'default';
}

function isSweepCutExtentStart(p: Parser, enabled: boolean): boolean {
  if (!enabled) return false;
  return (
    p.peek(1).kind === 'THROUGH' ||
    (p.peek(1).kind === 'IDENT' && p.peek(1).value === 'depth')
  );
}

/** Ordinary sweeps own the entire argument list, including any unexpected extent labels. */
export function parseSweepOp(p: Parser): SweepOp {
  const start = p.advance().span;
  p.expect('LPAREN');
  const { sketch, path } = parseSweepHeader(p);
  const orientation = parseSweepOrientations(p);
  p.expect('RPAREN');
  return { kind: 'sweep', sketch, path, orientation, span: p.spanFrom(start) };
}

/** The outer cut owns its extent, even when the inner sweep lacks a closing parenthesis. */
export function parseSweepCutOp(p: Parser): SweepCutOp {
  const start = p.advance().span;
  p.expect('LPAREN');
  p.advance();
  p.expect('LPAREN');
  const { sketch, path } = parseSweepHeader(p);
  const orientation = parseSweepOrientations(p, true);
  p.expect('RPAREN');

  p.expect('COMMA');

  const { through, depth, from } = parseThroughDepthFrom(p);

  p.expect('RPAREN');
  return {
    kind: 'sweep_cut',
    sketch,
    path,
    through,
    depth,
    from,
    orientation,
    span: p.spanFrom(start),
  };
}
