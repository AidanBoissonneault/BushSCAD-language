import type { ObjectOperation, SolidCutOp } from '@bushscad/ir';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';
import { resolveSurfaceInput } from '../geometry/surface.js';
import { resolveExpr } from '../references/expressions.js';
import { resolveObjectInput } from '../references/operand-inputs.js';
import { resolveFromRef } from '../references/refs.js';
import {
  resolveExtrusion,
  resolveHardware,
  resolveSweep,
} from './objects/depth-operations.js';
import { resolveLoft, resolveRevolve } from './objects/profile-operations.js';
import { resolveRadial } from './objects/radial.js';

type OperationHandlers = {
  [K in ObjectOperation['kind']]: (
    op: Extract<ObjectOperation, { kind: K }>,
    scope: Scope,
    state: State,
    profileName: string,
  ) => void;
};

const handlers: OperationHandlers = {
  extrude: resolveExtrusion,
  cut: resolveExtrusion,
  solid_cut: resolveSolidCut,
  revolve: resolveRevolve,
  radial_extrude: resolveRadial,
  radial_cut: resolveRadial,
  hole: resolveHardware,
  heatset_insert: resolveHardware,
  loft: resolveLoft,
  sweep: resolveSweep,
  sweep_cut: resolveSweep,
  thicken: (op, scope, state) => {
    resolveSurfaceInput(op.surface, scope, state, 'thicken');
    resolveExpr(op.thickness, scope, state);
  },
  solidPrimitive: (op, scope, state) => {
    for (const arg of op.args) resolveExpr(arg.value, scope, state);
    if (op.placement)
      resolveFromRef(op.placement, scope, state, op.span, resolveExpr);
  },
};

/** Inline tools, named objects and reference declarations all validate the
 * same operation payload. Only the caller owns the object name and anchors. */
export function resolveObjOperation<K extends ObjectOperation['kind']>(
  op: Extract<ObjectOperation, { kind: K }>,
  scope: Scope,
  state: State,
  profileName: string,
): void {
  const kind: K = op.kind;
  handlers[kind]?.(op, scope, state, profileName);
}

/** Inline tools keep their private profile name and validate before the cut's placement. */
function resolveSolidCut(op: SolidCutOp, scope: Scope, state: State): void {
  if (op.tool.kind === 'object') {
    resolveObjectInput(op.tool.object, scope, state, 'solid cut');
  } else {
    resolveObjOperation(op.tool.operation, scope, state, '__solid_cut_tool__');
  }
  resolveFromRef(op.from, scope, state, op.span, resolveExpr);
}
