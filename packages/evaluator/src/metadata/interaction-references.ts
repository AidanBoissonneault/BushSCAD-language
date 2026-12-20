import {
  interactionId,
  interactionSpanKey,
  type InteractionEntityKind,
  type InteractionReference,
  type IRPlacement,
  type ResolvedSelectionTarget,
  type SourceSpan,
} from '@bushscad/ir';
import type { OperationSelectionUsage } from '../pipeline/operation-access.js';
import {
  lookupInteractionEntity,
  type MutableInteractionEntity,
} from './interaction-entities.js';

/** Face and edge selections must remain distinct from their owning solid. */
export function interactionReferences(
  entrypoint: string,
  entities: MutableInteractionEntity[],
  byName: Map<string, MutableInteractionEntity>,
) {
  const references = new Map<string, PendingReference>();

  function record(
    selections: readonly OperationSelectionUsage[],
    ownerId?: string,
  ): void {
    for (const usage of selections) {
      const { target, placement } = usage;
      const kind = selectionEntityKind(target.topologyKind);
      const resolvedPlacement = placement
        ? interactionPlacement(placement)
        : undefined;
      const targetId = interactionId(
        `selector-${kind}`,
        entrypoint,
        target.source.selectorSpan,
        target.id,
        resolvedPlacement
          ? `${target.label}:${JSON.stringify(resolvedPlacement)}`
          : target.label,
      );
      if (!byName.has(targetId)) {
        const owner = lookupInteractionEntity(
          byName,
          target.ownerEntity,
          ownerId,
        );
        const entity: MutableInteractionEntity = {
          id: targetId,
          kind,
          name: target.label,
          ...(owner ? { ownerId: owner.id } : {}),
          declarationSpan: target.source.selectorSpan,
          effectIds: [],
          selectorKind: target.selectorKind,
          selectionId: target.id,
          ...(resolvedPlacement ? { placement: resolvedPlacement } : {}),
          rendered: false,
        };
        entities.push(entity);
        byName.set(targetId, entity);
      }
      mergeReference(references, entrypoint, target.source, targetId);
    }
  }
  return {
    record,
    finish: () => Array.from(references.values(), finishReference),
  };
}

function interactionPlacement(placement: IRPlacement): IRPlacement {
  const { selection: _selection, ...resolved } = placement;
  return resolved;
}

type PendingSegment = { span: SourceSpan; targetIds: string | Set<string> };

/** Most authored selectors resolve once. Allocate membership sets only when
 * distinct targets from expansions or loop iterations actually need them. */
function addTarget(segment: PendingSegment, targetId: string): void {
  const ids = segment.targetIds;
  if (typeof ids !== 'string') ids.add(targetId);
  else if (ids !== targetId) segment.targetIds = new Set([ids, targetId]);
}

function targetList(ids: PendingSegment['targetIds']): string[] {
  return typeof ids === 'string' ? [ids] : [...ids];
}

type PendingReference = PendingSegment & {
  id: string;
  segments: PendingSegment[];
  bySpan?: Map<string, PendingSegment>;
};

/** Only repeated selectors need an index. A single expansion may contain
 * duplicate spans. Keep those entries and extend the first match on reuse. */
function indexSegments(
  segments: PendingSegment[],
): Map<string, PendingSegment> {
  const bySpan = new Map<string, PendingSegment>();
  for (const segment of segments) {
    const key = interactionSpanKey(segment.span);
    if (!bySpan.has(key)) bySpan.set(key, segment);
  }
  return bySpan;
}

/** Entry point and selector category are constant throughout a snapshot.
 * Group by source location so loops encode the public reference ID once. */
function mergeReference(
  references: Map<string, PendingReference>,
  entrypoint: string,
  { selectorSpan: span, segmentSpans }: ResolvedSelectionTarget['source'],
  targetId: string,
): void {
  const key = interactionSpanKey(span);
  const existing = references.get(key);
  if (!existing) {
    references.set(key, {
      id: interactionId('reference', entrypoint, span, 'selector'),
      span,
      segments: segmentSpans.map(({ span }) => ({
        span,
        targetIds: targetId,
      })),
      targetIds: targetId,
    });
    return;
  }
  addTarget(existing, targetId);
  const bySpan = (existing.bySpan ??= indexSegments(existing.segments));
  for (const { span } of segmentSpans) {
    const segmentKey = interactionSpanKey(span);
    let segment = bySpan.get(segmentKey);
    if (!segment) {
      segment = { span, targetIds: targetId };
      existing.segments.push(segment);
      bySpan.set(segmentKey, segment);
    } else addTarget(segment, targetId);
  }
}

/** The editor consumes plain arrays so selection links survive JSON transport. */
function finishReference({
  id,
  span,
  segments,
  targetIds,
}: PendingReference): InteractionReference {
  return {
    id,
    span,
    groupSpan: span,
    segments: segments.map(({ span, targetIds }) => ({
      span,
      targetIds: targetList(targetIds),
    })),
    targetIds: targetList(targetIds),
  };
}

function selectionEntityKind(kind: string): InteractionEntityKind {
  if (kind === 'point') return 'point';
  if (kind === 'vertex') return 'corner';
  if (kind === 'edge' || kind === 'loop') return 'edge';
  if (kind === 'face') return 'face';
  return 'object';
}
