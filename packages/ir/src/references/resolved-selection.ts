import type { ASTSourceSpan } from '../ast/sourceSpan.js';

export type ResolvedSelectorKind =
  | 'bare-object'
  | 'sketch-boundary'
  | 'face'
  | 'face-point'
  | 'face-perimeter'
  | 'face-edges'
  | 'named-edge'
  | 'edge-intersection'
  | 'named-corner'
  | 'object-perimeter'
  | 'object-edges'
  | 'expanded-selection';

export type ResolvedTopologyKind =
  'object' | 'face' | 'loop' | 'edge' | 'vertex' | 'point';

export type ResolvedLoopMembership = {
  scope: 'face' | 'object';
  includes: 'outer-only' | 'outer-and-inner';
};

export type ResolvedSelectionSourceSegment = {
  span: ASTSourceSpan;
  expandedFrom?: ASTSourceSpan;
};

export type ResolvedSelectionTarget = {
  id: string;
  label: string;
  ownerEntity: string;
  selectorKind: Exclude<ResolvedSelectorKind, 'expanded-selection'>;
  topologyKind: ResolvedTopologyKind;
  loopMembership?: ResolvedLoopMembership;
  edgeIntersection?: {
    edgeLabels: readonly [string, string];
    index?: number;
  };
  sketchComponent?: {
    componentPath: readonly string[];
    member: string;
  };
  source: {
    selectorSpan: ASTSourceSpan;
    segmentSpans: ResolvedSelectionSourceSegment[];
  };
};

/**
 * Plain-data selector result transported between compiler and geometry layers.
 *
 * Compatibility labels remain on targets for legacy OCCT APIs, while stable
 * IDs, topology intent, loop semantics, and source provenance prevent those
 * APIs from silently widening a requested edge or loop back to its parent face.
 */
export type ResolvedSelection = {
  requestedKind: ResolvedSelectorKind;
  ownerEntity: string;
  targets: ResolvedSelectionTarget[];
  sourceSpan: ASTSourceSpan;
};

/** Keep point, edge and loop requests distinct so consumers cannot widen them to faces. */
export function topologyKindForSelector(
  kind: Exclude<ResolvedSelectorKind, 'expanded-selection'>,
): ResolvedTopologyKind {
  switch (kind) {
    case 'bare-object':
      return 'object';
    case 'sketch-boundary':
    case 'face-perimeter':
    case 'object-perimeter':
      return 'loop';
    case 'face':
      return 'face';
    case 'face-point':
      return 'point';
    case 'face-edges':
    case 'named-edge':
    case 'edge-intersection':
    case 'object-edges':
      return 'edge';
    case 'named-corner':
      return 'vertex';
  }
}
