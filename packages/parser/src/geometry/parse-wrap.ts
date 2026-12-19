import type {
  FaceRef,
  FaceRefSegment,
  RepeatableSpatialRef,
} from '@bushscad/ir';

function emptyGroup(segment: FaceRefSegment): boolean {
  return segment.kind === 'group' && segment.options.length === 0;
}

function wrapped(face: FaceRef): boolean {
  return face.wrap === true && !face.chain.some(emptyGroup);
}

/** Expansion preserves wrap on every branch, but an empty selector leaves no branches. */
export function placementRequestsWrap(
  from: RepeatableSpatialRef | null,
): boolean {
  if (!from) return false;
  if (from.kind === 'faceRefList')
    return !from.suffix.some(emptyGroup) && from.items.some(wrapped);
  if (from.kind === 'faceRef') return wrapped(from);
  return !Array.isArray(from.anchor) && wrapped(from.anchor);
}
