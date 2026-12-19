import type { FaceRef, RepeatableFaceRef } from '@bushscad/ir';
import { expandRepeatableFaceRef, normalizeReferenceParts } from '@bushscad/ir';
import type { SelectorTarget } from './types.js';

/** Resolution only reads the chain. Lists and groups need the IR's ordered
 * expansion, but a plain reference is already its own concrete target. */
export function concreteTargets(
  ref: RepeatableFaceRef,
): readonly SelectorTarget[] {
  if (
    ref.kind === 'faceRef' &&
    !ref.chain.some((part) => part.kind === 'group')
  )
    return [{ ref }];
  return expandRepeatableFaceRef(ref).map((item) => ({ ref: item }));
}

/** Literal indices and intersection operands do not introduce a root. */
export function faceRefRootName(ref: FaceRef): string {
  const first = ref.chain.find(
    (segment) =>
      segment.kind !== 'index' &&
      segment.kind !== 'wildcard' &&
      segment.kind !== 'edgeIntersection',
  );
  if (first?.kind === 'name') return first.value;
  if (first?.kind === 'call') return first.name;
  if (first?.kind === 'group') return first.options[0] ?? '';
  return '';
}

/** Explicit face calls take precedence over the IR's shorthand expansion. */
export function namedFaceFromRef(target: SelectorTarget): string | null {
  for (const segment of target.ref.chain) {
    if (segment.kind === 'call' && segment.name === 'face') return segment.arg;
  }
  const parts = selectorParts(target);
  const faceIndex = parts.indexOf('face');
  return faceIndex >= 0 ? (parts[faceIndex + 1] ?? null) : null;
}

/** Indices and wildcards affect cardinality, not the feature name. The IR
 * owns alias normalization for both named faces and consumer topology. */
export function selectorParts(target: SelectorTarget): readonly string[] {
  if (target.parts) return target.parts;
  const parts: string[] = [];
  for (const segment of target.ref.chain) {
    if (segment.kind === 'name') parts.push(segment.value);
    else if (segment.kind === 'call') parts.push(segment.name, segment.arg);
    else if (segment.kind === 'group') {
      for (const option of segment.options) parts.push(option);
    }
  }
  target.parts = normalizeReferenceParts(parts);
  return target.parts;
}
