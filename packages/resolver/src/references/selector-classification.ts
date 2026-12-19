import type { FaceRef } from '@bushscad/ir';
import { isReferenceCornerAlias, referenceEdgeAliasTarget } from '@bushscad/ir';
import { selectorParts } from './selector-targets.js';
import type { SelectorTarget } from './types.js';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';
import type { SelectorKind } from './selector-compatibility.js';
import { sketchComponentSelection } from './sketch-component-selection.js';

const FACE_ROOTS = new Set([
  'top',
  'bottom',
  'front',
  'back',
  'left',
  'right',
  'curved',
  'world',
  'largest_planar',
  'smallest_planar',
]);

/** Classifies source syntax, retaining whether it expands into multiple targets. */
export function classifyFaceRefSelector(
  ref: FaceRef,
  scope: Scope,
  state?: State,
): SelectorKind {
  return refHasExpansion(ref, scope)
    ? 'expanded-selection'
    : classifyConcreteFaceRefSelector({ ref }, scope, state);
}

/**
 * Classifies one concrete selector by the topology its consumer receives.
 * Compatibility must be checked after group expansion as well as at the group
 * envelope. Ignoring `expandedFrom` here preserves the concrete member kind.
 */
export function classifyConcreteFaceRefSelector(
  target: SelectorTarget,
  scope: Scope,
  state?: State,
): SelectorKind {
  const { ref } = target;
  if (state && sketchComponentSelection(ref, state) === 'member')
    return 'named-edge';
  if (ref.chain.some((segment) => segment.kind === 'edgeIntersection')) {
    return 'edge-intersection';
  }
  const parts = selectorParts(target);
  return (
    classifyNamedSelector(parts) ??
    classifyCompositeSelector(parts, scope, state)
  );
}

/** Resolves concrete aliases that identify edges, corners, or face centers. */
function classifyNamedSelector(parts: readonly string[]): SelectorKind | null {
  if (parts.includes('corner') || parts.some(isReferenceCornerAlias)) {
    return 'named-corner';
  }
  if (parts.includes('edge') || parts.some(hasEdgeAlias)) return 'named-edge';
  if (parts.at(-1) === 'center') return 'face-point';
  return null;
}

/** Resolves selectors whose result depends on path depth and terminal name. */
function classifyCompositeSelector(
  parts: readonly string[],
  scope: Scope,
  state?: State,
): SelectorKind {
  if (parts.length === 1)
    return classifySingleRoot(parts[0] ?? '', scope, state);
  if (parts.length === 2 && parts[1] === 'perimeter') {
    return 'object-perimeter';
  }
  if (parts.length === 2 && parts[1] === 'edges') return 'object-edges';
  if (parts.at(-1) === 'perimeter') return 'face-perimeter';
  if (parts.at(-1) === 'edges') return 'face-edges';
  return 'face';
}

/** Keep source groups and runtime selectors distinct from single aliases. */
function refHasExpansion(ref: FaceRef, scope: Scope): boolean {
  return ref.chain.some(
    (segment) =>
      segment.kind === 'group' ||
      segment.kind === 'wildcard' ||
      segment.expandedFrom !== undefined ||
      (segment.kind === 'name' && scope.lookup(segment.value) === 'var'),
  );
}

/** An anchor can preserve a more specific topology than its lexical kind. */
function classifySingleRoot(
  root: string,
  scope: Scope,
  state?: State,
): SelectorKind {
  if (FACE_ROOTS.has(root)) return 'face';
  const aliasKind = state?.selectorAliases.get(root);
  if (aliasKind) return aliasKind;
  const kind = scope.lookup(root);
  if (kind === 'sketch') return 'sketch-boundary';
  if (
    kind === 'anchor' ||
    kind === 'plane' ||
    kind === 'binding' ||
    state?.globalAnchors.has(root)
  ) {
    return 'face-point';
  }
  return 'bare-object';
}

/** Literal edge aliases can survive normalization after an explicit qualifier. */
function hasEdgeAlias(value: string): boolean {
  return referenceEdgeAliasTarget(value) !== null;
}
