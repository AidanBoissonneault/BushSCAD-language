import type { FaceRef, RepeatableFaceRef } from '@bushscad/ir';

/** Keep the authored chain visible before resolution changes selector semantics. */
export function faceChain(ref: FaceRef | RepeatableFaceRef): string {
  if (ref.kind === 'faceRefList') return '<list>';
  return ref.chain.map(faceRefSegment).join('.');
}

function faceRefSegment(
  segment: Exclude<
    FaceRef | RepeatableFaceRef,
    { kind: 'faceRefList' }
  >['chain'][number],
): string {
  if (segment.kind === 'call') return `${segment.name}(${segment.arg})`;
  if (segment.kind === 'edgeIntersection') {
    const suffix = segment.index === undefined ? '' : `[${segment.index}]`;
    return `(${segment.edges.join(',')})${suffix}`;
  }
  if (segment.kind === 'group') return `[${segment.options.join(',')}]`;
  if (segment.kind === 'wildcard') return '*';
  return String(segment.value);
}
