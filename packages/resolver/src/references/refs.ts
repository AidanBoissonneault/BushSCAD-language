import type {
  ASTSourceSpan,
  PosRef,
  RepeatableSpatialRef,
  SpatialRef,
} from '@bushscad/ir';
import { placementTargets } from './selector-targets.js';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';
import { resolveFaceRef } from './face-refs.js';
import type { ResolveExprFn } from './types.js';
import type { SelectorConsumer } from './selector-compatibility.js';

export {
  FACE_WORDS,
  resolveFaceRef,
  resolveRepeatableFaceRef,
} from './face-refs.js';

/** Offsets refer to an anchor or coordinate triple. Check the anchor first
 * so subsequent errors are reported relative to their point of application. */
export function resolvePosRef(
  ref: PosRef,
  scope: Scope,
  state: State,
  resolveExpr: ResolveExprFn,
  consumer: SelectorConsumer = 'placement',
): void {
  if (Array.isArray(ref.anchor)) {
    for (const expr of ref.anchor) resolveExpr(expr, scope, state);
  } else {
    resolveFaceRef(ref.anchor, scope, state, ref.span, resolveExpr, consumer);
  }
  if (ref.x) resolveExpr(ref.x, scope, state);
  if (ref.y) resolveExpr(ref.y, scope, state);
  if (ref.radius) resolveExpr(ref.radius, scope, state);
  if (ref.angle) resolveExpr(ref.angle, scope, state);
  if (ref.offset) resolveExpr(ref.offset, scope, state);
}

/** Each placement target has independent diagnostics. Return the same
 * targets for callers that also check placement-specific constraints. */
export function resolveFromRef(
  ref: RepeatableSpatialRef,
  scope: Scope,
  state: State,
  span: ASTSourceSpan,
  resolveExpr: ResolveExprFn,
  consumer: SelectorConsumer = 'placement',
): readonly SpatialRef[] {
  const targets = placementTargets(ref);
  for (const concrete of targets) {
    if (concrete.kind === 'faceRef') {
      resolveFaceRef(concrete, scope, state, span, resolveExpr, consumer);
    } else {
      resolvePosRef(concrete, scope, state, resolveExpr, consumer);
    }
  }
  return targets;
}
