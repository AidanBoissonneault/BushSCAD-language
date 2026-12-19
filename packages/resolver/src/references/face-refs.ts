import type { ASTSourceSpan, FaceRef, RepeatableFaceRef } from '@bushscad/ir';
import { addError } from '../core/errors.js';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';
import {
  concreteTargets,
  faceRefRootName,
  namedFaceFromRef,
} from './selector-targets.js';
import type { ResolveExprFn, SelectorTarget } from './types.js';
import type { SelectorConsumer } from './selector-compatibility.js';
import { validateSelectorConsumer } from './selector-consumer-validation.js';
import { validateEdgeIntersection } from './edge-intersection-validation.js';
import { sketchComponentSelection } from './sketch-component-selection.js';

export const FACE_WORDS = new Set([
  'top',
  'bottom',
  'front',
  'back',
  'left',
  'right',
  'inner',
  'outer',
  'sides',
  'perimeter',
  'edges',
  'center',
  'side',
  'corner',
  'edge',
  'face',
  'curved',
  'world',
  'largest_planar',
  'smallest_planar',
]);

/** A single selector checks its angle once, after every expanded root and
 * consumer diagnostic. Inline profile names live only for this selection. */
export function resolveFaceRef(
  ref: FaceRef,
  scope: Scope,
  state: State,
  span: ASTSourceSpan,
  resolveExpr: ResolveExprFn,
  consumer?: SelectorConsumer,
): void {
  const inlineProfileName = ref.inlineOperation ? faceRefRootName(ref) : null;
  try {
    if (ref.inlineOperation) {
      state.resolveInlineObjectOperation(
        ref.inlineOperation,
        inlineProfileName!,
        scope,
        state,
      );
    }
    const targets = concreteTargets(ref);
    for (const target of targets) {
      resolveConcreteFaceRef(target, scope, state, span);
    }
    if (consumer) {
      validateSelectorConsumer(ref, targets, consumer, scope, state, span);
    }
    if (ref.surfaceAngle) resolveExpr(ref.surfaceAngle, scope, state);
  } finally {
    if (inlineProfileName) state.objectProfiles.delete(inlineProfileName);
  }
}

/**
 * Resolves every concrete target produced by a repeatable face selector.
 * Array selectors are syntax sugar over repeated operations, so resolver
 * diagnostics must match the fully expanded references the evaluator emits.
 */
export function resolveRepeatableFaceRef(
  ref: RepeatableFaceRef,
  scope: Scope,
  state: State,
  span: ASTSourceSpan,
  resolveExpr: ResolveExprFn,
  consumer?: SelectorConsumer,
): void {
  // A grouped inline operation has one profile even when several faces use it.
  let profiles:
    Map<NonNullable<FaceRef['inlineOperation']>, string> | undefined;
  const targets = concreteTargets(ref);
  try {
    for (const target of targets) {
      const { ref: concrete } = target;
      const operation = concrete.inlineOperation;
      if (operation && !profiles?.has(operation)) {
        const profileName = faceRefRootName(concrete);
        state.resolveInlineObjectOperation(
          operation,
          profileName,
          scope,
          state,
        );
        (profiles ??= new Map()).set(operation, profileName);
      }
      resolveConcreteFaceRef(target, scope, state, span);
      if (concrete.surfaceAngle)
        resolveExpr(concrete.surfaceAngle, scope, state);
    }
    if (consumer) {
      validateSelectorConsumer(ref, targets, consumer, scope, state, span);
    }
  } finally {
    if (profiles) {
      for (const name of profiles.values()) state.objectProfiles.delete(name);
    }
  }
}

/**
 * Resolves a single non-repeatable face selector root and named-face segment.
 * The parser permits face-word, global part, anchor, and relative named-face
 * roots. Keeping those cases separated makes the resolver diagnostics explicit.
 */
function resolveConcreteFaceRef(
  target: SelectorTarget,
  scope: Scope,
  state: State,
  span: ASTSourceSpan,
): void {
  const { ref } = target;
  if (ref.chain.length === 0) return;
  validateEdgeIntersection(ref, scope, state, span);
  const rootName = faceRefRootName(ref);
  if (!rootName) return;

  const checkFace = validateFaceRoot(rootName, ref, scope, state, span);
  if (validateSketchComponentSegment(ref, scope, state, span)) return;
  if (checkFace) validateNamedFaceSegment(target, rootName, state, span);
}

/** Only explicit owners need named-face validation. Reserved words and
 * relative anchors can stand alone without a lexical binding. */
function validateFaceRoot(
  rootName: string,
  ref: FaceRef,
  scope: Scope,
  state: State,
  span: ASTSourceSpan,
): boolean {
  if (FACE_WORDS.has(rootName)) return false;
  if (
    ref.inlineOperation !== undefined ||
    rootName === 'origin' ||
    scope.lookup(rootName) !== null ||
    state.globalParts.has(rootName) ||
    state.globalAnchors.has(rootName)
  )
    return true;
  if (!isRelativeNamedFaceRef(ref)) {
    addError(state, `Undefined reference '${rootName}'`, span);
  }
  return false;
}

/** Wildcards need the evaluator's generated names. Explicit faces must match
 * a profile segment on the selected object. */
function validateNamedFaceSegment(
  target: SelectorTarget,
  rootName: string,
  state: State,
  span: ASTSourceSpan,
): void {
  const { ref } = target;
  if (ref.chain.some((segment) => segment.kind === 'wildcard')) return;
  const namedFace = namedFaceFromRef(target);
  if (!namedFace) return;
  const segments = state.objectProfiles.get(rootName)?.segments;
  if (segments?.has(namedFace)) return;
  const owner = ref.inlineOperation
    ? 'inline object operation'
    : `object '${rootName}'`;
  addError(state, `Unknown named face '${namedFace}' on ${owner}`, span);
}

/** A selector variable or sketch component takes precedence over a face name. */
function validateSketchComponentSegment(
  ref: FaceRef,
  scope: Scope,
  state: State,
  span: ASTSourceSpan,
): boolean {
  if (refUsesSelectorVariable(ref, scope)) return true;
  const selection = sketchComponentSelection(ref, state);
  if (!selection) return false;
  if (selection === 'member') return true;
  addError(
    state,
    `Unknown member '${selection.member}' on sketch component '${selection.component}' of object '${selection.owner}'`,
    ref.chain.at(-1)?.span ?? span,
  );
  return true;
}

/**
 * Detects evaluator-expanded selector variables before named-face validation.
 * A reference such as `@body.caps.edges` uses `caps` as an array selector when
 * it resolves to a variable. Treating it as a profile face makes valid selector
 * names depend accidentally on whether they are reserved face words.
 */
function refUsesSelectorVariable(ref: FaceRef, scope: Scope): boolean {
  for (let i = 1; i < ref.chain.length; i++) {
    const segment = ref.chain[i];
    if (segment.kind === 'name' && scope.lookup(segment.value) === 'var')
      return true;
  }
  return false;
}

/** Relative references can start with an unbound face name inside an object. */
function isRelativeNamedFaceRef(ref: FaceRef): boolean {
  if (ref.chain[0]?.kind !== 'name') return false;
  const second = ref.chain[1];
  return (
    second?.kind === 'name' &&
    (second.value === 'center' ||
      second.value === 'edges' ||
      second.value === 'perimeter')
  );
}
