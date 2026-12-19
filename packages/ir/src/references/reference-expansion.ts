import type {
  FaceRef,
  FaceRefList,
  FaceRefSegment,
  RepeatableFaceRef,
  RepeatableSpatialRef,
  SpatialRef,
} from '../ast/expressions.js';

/** Every compiler layer must expand grouped selectors in the same Cartesian order. */
export function expandFaceRef(ref: FaceRef): FaceRef[] {
  const chains = expandSegments(ref.chain);
  return chains.map((chain) => ({ ...ref, chain }));
}

/** Shared list suffixes can contain groups, so apply them before expansion. */
export function expandRepeatableFaceRef(ref: RepeatableFaceRef): FaceRef[] {
  if (ref.kind === 'faceRef') return expandFaceRef(ref);
  return ref.items.flatMap((item) =>
    expandFaceRef({ ...item, chain: [...item.chain, ...ref.suffix] }),
  );
}

/** Repeated placements share their offsets and angles but need independent anchors. */
export function expandRepeatableSpatialRef(
  ref: RepeatableSpatialRef,
): SpatialRef[] {
  if (ref.kind === 'faceRef' || ref.kind === 'faceRefList') {
    return expandRepeatableFaceRef(ref);
  }
  if (Array.isArray(ref.anchor)) return [ref];
  return expandFaceRef(ref.anchor).map((anchor) => ({ ...ref, anchor }));
}

export function isFaceRefList(ref: unknown): ref is FaceRefList {
  return (
    typeof ref === 'object' &&
    ref !== null &&
    (ref as { kind?: unknown }).kind === 'faceRefList'
  );
}

/** Each branch owns its chain. Only groups need to copy the prefix for sibling results. */
function expandSegments(segments: FaceRefSegment[]): FaceRefSegment[][] {
  let chains: FaceRefSegment[][] = [[]];
  for (const segment of segments) {
    if (segment.kind !== 'group') {
      for (const chain of chains) chain.push(segment);
      continue;
    }
    const expanded: FaceRefSegment[][] = [];
    for (const chain of chains) {
      segment.options.forEach((value, index) => {
        expanded.push([
          ...chain,
          {
            kind: 'name',
            value,
            span: segment.memberSpans[index] ?? segment.span,
            expandedFrom: segment.delimiterSpan,
          },
        ]);
      });
    }
    chains = expanded;
  }
  return chains;
}
