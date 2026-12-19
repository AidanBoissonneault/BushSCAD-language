import type {
  CutOp,
  ExtrudeOp,
  HeatsetInsertOp,
  HoleOp,
  SpatialRef,
  SweepCutOp,
  SweepOp,
} from '@bushscad/ir';
import { addError } from '../../core/errors.js';
import type { Scope } from '../../core/scope.js';
import type { State } from '../../core/types.js';
import { resolveExpr } from '../../references/expressions.js';
import {
  resolveObjectInput,
  resolvePathInput,
  resolveSketchInput,
} from '../../references/operand-inputs.js';
import { resolveFromRef } from '../../references/refs.js';
import { registerObjectProfileSegments } from './profile-segments.js';

/** Wrapping disallows body selections on both forms. Only the additive
 * extrusion introduces a profile for subsequent named-face lookups. */
export function resolveExtrusion(
  op: CutOp | ExtrudeOp,
  scope: Scope,
  state: State,
  name: string,
): void {
  resolveSketchInput(op.sketch, scope, state, op.kind, !op.wrap);
  if (op.kind === 'cut')
    resolveObjectInput(op.through, scope, state, 'through-cut');
  const targets = resolveDepthAndFrom(op, scope, state);
  if (op.wrap) validateWrapTarget(op, targets, state);
  if (op.kind === 'extrude')
    registerObjectProfileSegments(name, op.sketch, state);
}

/** The through object and depth belong to the cut, after the swept tool. */
export function resolveSweep(
  op: SweepOp | SweepCutOp,
  scope: Scope,
  state: State,
): void {
  const context = op.kind === 'sweep' ? 'sweep' : 'sweep cut';
  resolveSketchInput(op.sketch, scope, state, context);
  resolvePathInput(op.path, scope, state, context);
  if (op.kind === 'sweep_cut') {
    resolveObjectInput(op.through, scope, state, 'sweep cut through');
    resolveDepthAndFrom(op, scope, state);
  }
}

/** A hole can target an existing solid. Inserts only specify depth and placement. */
export function resolveHardware(
  op: HoleOp | HeatsetInsertOp,
  scope: Scope,
  state: State,
): void {
  if (op.kind === 'hole')
    resolveObjectInput(op.through, scope, state, 'hole through-cut');
  resolveDepthAndFrom(op, scope, state);
}

/** Depth precedes placement diagnostics even when the target is unresolved. */
function resolveDepthAndFrom(
  op: ExtrudeOp | CutOp | SweepCutOp | HoleOp | HeatsetInsertOp,
  scope: Scope,
  state: State,
): readonly SpatialRef[] | null {
  if (op.depth) resolveExpr(op.depth, scope, state);
  return op.from
    ? resolveFromRef(op.from, scope, state, op.span, resolveExpr)
    : null;
}

/** Every expanded target must name a curved face. Report one error per wrap. */
function validateWrapTarget(
  op: ExtrudeOp | CutOp,
  targets: readonly SpatialRef[] | null,
  state: State,
): void {
  if (!targets) {
    addError(state, `wrap:true ${op.kind} requires a face placement`, op.span);
  } else if (!targets.every(isCurvedWrapTarget)) {
    addError(state, 'wrap:true requires a .curved face target', op.span);
  }
}

function isCurvedWrapTarget(ref: SpatialRef): boolean {
  return (
    ref.kind === 'faceRef' &&
    ref.chain.some(
      (segment) => segment.kind === 'name' && segment.value === 'curved',
    )
  );
}
