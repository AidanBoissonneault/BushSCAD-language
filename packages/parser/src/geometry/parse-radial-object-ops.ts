import type {
  ASTSourceSpan,
  Expr,
  FaceRef,
  RadialCutOp,
  RadialExtent,
  RadialExtrudeOp,
} from '@bushscad/ir';
import type { Parser } from '../core/parser.js';
import { parseSketchInput } from '../objects/parse-inputs.js';
import {
  parseRadialArgs,
  type RadialArgs,
} from './radial/parse-radial-args.js';

/** Both radial operations bind the same arguments. The operation kind determines how evaluation uses the result. */
export function parseRadialOperation(p: Parser): RadialExtrudeOp | RadialCutOp {
  const token = p.advance();
  const start = token.span;
  const opName = token.kind === 'RADIAL_CUT' ? 'radial_cut' : 'radial_extrude';
  p.expect('LPAREN');
  const sketch = parseSketchInput(p);
  const args = parseRadialArgs(p, start);
  p.expect('RPAREN');

  const extent = resolveRadialExtent(p, args, start);
  if (!args.axis && !args.from && !args.to) {
    p.addError(
      `${opName} requires an axis or an inferable axis from placement`,
      p.spanFrom(start),
    );
  }

  return {
    kind: opName,
    sketch,
    axis: args.axis,
    extent,
    curve: args.curve,
    direction: args.direction,
    start: args.start,
    twist: args.twist,
    taper: args.taper,
    radius: args.radius,
    sections: args.sections,
    from: args.from,
    span: p.spanFrom(start),
  };
}

/** Recovery prefers a bridge over a pair of endpoints and then an angle, preserving the original diagnostic order. */
function resolveRadialExtent(
  p: Parser,
  args: RadialArgs,
  startSpan: ASTSourceSpan,
): RadialExtent {
  const bridge = args.to !== null || args.along !== null;
  const angleLength = args.angle !== null || args.length !== null;
  const modeCount =
    Number(bridge) + Number(args.between !== null) + Number(angleLength);
  if (modeCount > 1) {
    p.addError(
      `radial extent: use only one of 'angle:+length:', 'between:', or 'from:+to: optional along:'`,
      p.spanFrom(startSpan),
    );
  }
  if (bridge) return resolveBridgeExtent(p, args, startSpan);
  if (args.between !== null) {
    return { kind: 'between', a: args.between.a, b: args.between.b };
  }
  return resolveAngleLengthExtent(p, args, startSpan);
}

/** Missing endpoints still need spans so editor diagnostics can refer to the incomplete bridge. */
function resolveBridgeExtent(
  p: Parser,
  args: RadialArgs,
  startSpan: ASTSourceSpan,
): RadialExtent {
  if (!args.from || !args.to) {
    p.addError(
      `radial placement bridge requires from and to placements`,
      p.spanFrom(startSpan),
    );
  }
  return {
    kind: 'placement-bridge',
    from: args.from ?? placeholderPlacement(startSpan),
    to: args.to ?? placeholderPlacement(startSpan),
    along: args.along,
  };
}

function resolveAngleLengthExtent(
  p: Parser,
  args: RadialArgs,
  startSpan: ASTSourceSpan,
): RadialExtent {
  if (args.angle === null || args.length === null) {
    p.addError(
      `radial extent requires angle and length (or use from, to, and optional along)`,
      p.spanFrom(startSpan),
    );
    const zero: Expr = { kind: 'number', value: 0, span: startSpan };
    return {
      kind: 'angle-length',
      angle: args.angle ?? zero,
      length: args.length ?? zero,
    };
  }
  return { kind: 'angle-length', angle: args.angle, length: args.length };
}

function placeholderPlacement(span: ASTSourceSpan): FaceRef {
  return {
    kind: 'faceRef',
    chain: [{ kind: 'name', value: 'missing', span }],
    span,
  };
}
