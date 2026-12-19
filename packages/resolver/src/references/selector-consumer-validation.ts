import type { ASTSourceSpan, RepeatableFaceRef } from '@bushscad/ir';
import type { SelectorTarget } from './types.js';
import { addError } from '../core/errors.js';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';
import {
  selectorConsumerCompatibility,
  selectorConsumerDiagnostic,
  type SelectorConsumer,
} from './selector-compatibility.js';
import { classifyConcreteFaceRefSelector } from './selector-classification.js';

/**
 * Validates both an expansion envelope and every concrete selector member.
 *
 * Singular consumers reject statically known zero/multiple groups here.
 * Wildcard and variable cardinality remains evaluator-validated because only
 * evaluation has their concrete values.
 */
export function validateSelectorConsumer(
  ref: RepeatableFaceRef,
  targets: readonly SelectorTarget[],
  consumer: SelectorConsumer,
  scope: Scope,
  state: State,
  fallbackSpan: ASTSourceSpan,
): void {
  // Only a list or group can produce zero or multiple concrete targets.
  if (
    targets.length !== 1 &&
    selectorConsumerCompatibility('expanded-selection', consumer) ===
      'validate-one-expanded-member' &&
    !hasRuntimeExpansion(ref, scope)
  ) {
    addError(
      state,
      `${consumer} requires exactly one selector target; received ${targets.length}`,
      ref.span,
    );
  }
  for (const target of targets) {
    const kind = classifyConcreteFaceRefSelector(target, scope, state);
    const diagnostic = selectorConsumerDiagnostic(kind, consumer);
    if (diagnostic)
      addError(
        state,
        diagnostic,
        target.ref.chain.at(-1)?.span ?? target.ref.span ?? fallbackSpan,
      );
  }
}

/** Wildcards and variable selectors defer their final target count to evaluation. */
function hasRuntimeExpansion(ref: RepeatableFaceRef, scope: Scope): boolean {
  const refs = ref.kind === 'faceRefList' ? ref.items : [ref];
  return refs.some((item) =>
    item.chain.some(
      (segment) =>
        segment.kind === 'wildcard' ||
        (segment.kind === 'name' && scope.lookup(segment.value) === 'var'),
    ),
  );
}
