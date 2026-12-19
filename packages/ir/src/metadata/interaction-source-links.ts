import type { SourceSpan } from '../shared/ir-core.js';
import {
  downstreamEntityIds,
  renderedResultEntityIdsForEffect,
} from './interaction-effect-results.js';
export {
  finalRenderedEntityIdsForEffect,
  renderedResultEntityIdsForEffect,
} from './interaction-effect-results.js';
import {
  indexRenderedTargets,
  renderedOrOwnerTargetsForEntity,
  renderedTargetsForEntity,
} from './interaction-lookup/rendered-targets.js';
export {
  renderedOrOwnerTargetsForEntity,
  renderedTargetsForEntity,
} from './interaction-lookup/rendered-targets.js';
import type {
  InteractionEffect,
  InteractionSnapshot,
} from './interaction-provenance.js';
import {
  deduplicateInteractionLinks,
  narrowestInteractionSpan as narrowestContaining,
  positionInInteractionSpan as positionInSpan,
  sameInteractionFile as sameFile,
  sameInteractionSpan as sameSpan,
} from './interaction-source-spans.js';
import { preferredDeclarationEntities } from './interaction-declaration-entities.js';

export type InteractionSourceLinkKind =
  'reference-member' | 'declaration' | 'invocation' | 'effect';

export type InteractionSourceLink = {
  readonly kind: InteractionSourceLinkKind;
  readonly span: SourceSpan;
  readonly entityIds: readonly string[];
  readonly topologyIds: readonly string[];
};

/** A call can generate multiple instances. Select all invocations at the narrowest matching range. */
function invocationAt(
  snapshot: InteractionSnapshot,
  file: string,
  line: number,
  col: number,
  range: 'span' | 'linkSpan',
): InteractionSourceLink | null {
  const candidates = snapshot.invocations?.filter((candidate) =>
    positionInSpan(file, line, col, candidate[range]),
  );
  if (!candidates?.length) return null;
  const span = narrowestContaining(
    candidates,
    (candidate) => candidate[range],
  )![range];
  const ids = candidates
    .filter((candidate) => sameSpan(candidate[range], span))
    .flatMap((candidate) => candidate.entityIds);
  return sourceLink(snapshot, 'invocation', span, ids);
}

/** Member selections take precedence over the surrounding invocation or declaration. */
export function interactionSourceLinkAt(
  snapshot: InteractionSnapshot,
  file: string,
  line: number,
  col: number,
): InteractionSourceLink | null {
  const reference = narrowestContaining(
    snapshot.references.filter((candidate) =>
      positionInSpan(file, line, col, candidate.groupSpan),
    ),
    (candidate) => candidate.groupSpan,
  );
  if (reference) {
    const member = narrowestContaining(
      reference.segments.filter((segment) =>
        positionInSpan(file, line, col, segment.span),
      ),
      (segment) => segment.span,
    );
    return member
      ? sourceLink(snapshot, 'reference-member', member.span, member.targetIds)
      : null;
  }

  const invocation = invocationAt(snapshot, file, line, col, 'linkSpan');
  if (invocation) return invocation;

  const entityCandidates = snapshot.entities.filter(
    (candidate) =>
      candidate.linkSpan && positionInSpan(file, line, col, candidate.linkSpan),
  );
  const entity = narrowestContaining(
    entityCandidates,
    (candidate) => candidate.linkSpan!,
  );
  const span = entity?.linkSpan;
  if (!span) return null;
  const preferred = preferredDeclarationEntities(
    entityCandidates.filter((candidate) => sameSpan(candidate.linkSpan!, span)),
  );
  return declarationSourceLink(
    snapshot,
    span,
    preferred.map((candidate) => candidate.id),
  );
}

/** Object actions need the enclosing effect even when the cursor touches a reference. */
export function interactionObjectContextAt(
  snapshot: InteractionSnapshot,
  file: string,
  line: number,
  col: number,
): InteractionSourceLink | null {
  const invocation = invocationAt(snapshot, file, line, col, 'span');
  if (invocation) return invocation;
  const effectCandidates = snapshot.effects.filter((candidate) =>
    positionInSpan(file, line, col, candidate.span),
  );
  const effect = narrowestContaining(
    effectCandidates,
    (candidate) => candidate.span,
  );
  if (effect) {
    return effectsSourceLink(
      snapshot,
      effectCandidates.filter((candidate) =>
        sameSpan(candidate.span, effect.span),
      ),
    );
  }

  const entity = narrowestContaining(
    snapshot.entities.filter(
      (candidate) =>
        objectContextKind(candidate.kind) &&
        positionInSpan(file, line, col, candidate.declarationSpan),
    ),
    (candidate) => candidate.declarationSpan,
  );
  return entity
    ? sourceLink(snapshot, 'declaration', entity.declarationSpan, [entity.id])
    : null;
}

/** File decorations share one index. Later link kinds win ties at a shared span. */
export function interactionLinkedSpans(
  snapshot: InteractionSnapshot,
  file: string,
): InteractionSourceLink[] {
  const links: InteractionSourceLink[] = [];
  const lookup = fileTargetLookup(snapshot);
  function append(
    kind: InteractionSourceLinkKind,
    span: SourceSpan,
    ids: readonly string[],
  ) {
    const topologyIds = lookup(kind, ids);
    if (topologyIds.length)
      links.push({ kind, span, entityIds: [...new Set(ids)], topologyIds });
  }

  for (const entity of snapshot.entities) {
    if (entity.linkSpan && sameFile(file, entity.linkSpan.file)) {
      append('declaration', entity.linkSpan, [entity.id]);
    }
  }
  for (const invocation of snapshot.invocations ?? []) {
    if (sameFile(file, invocation.linkSpan.file)) {
      append('invocation', invocation.linkSpan, invocation.entityIds);
    }
  }
  for (const reference of snapshot.references) {
    if (!sameFile(file, reference.groupSpan.file)) continue;
    for (const segment of reference.segments) {
      append('reference-member', segment.span, segment.targetIds);
    }
  }
  return deduplicateInteractionLinks(links);
}

/** Consumed collections fall back to their owner. Solid declarations follow effects instead. */
function fileTargetLookup(snapshot: InteractionSnapshot) {
  const first = new Map<string, InteractionSnapshot['entities'][number]>();
  const nonSketch = new Set<string>();
  for (const entity of snapshot.entities) {
    if (entity.kind !== 'sketch') nonSketch.add(entity.id);
    if (!first.has(entity.id)) first.set(entity.id, entity);
  }

  let targets: ReturnType<typeof indexRenderedTargets> | undefined;
  return (kind: InteractionSourceLinkKind, ids: readonly string[]) => {
    targets ??= indexRenderedTargets(snapshot);
    const downstream = kind === 'declaration' && nonSketch.has(ids[0]);
    const resolved = downstream ? downstreamEntityIds(snapshot, ids) : ids;
    const topology = new Set<string>();
    for (const id of resolved) {
      const matches =
        targets.get(id) ?? ownerTargets(first.get(id), targets, downstream);
      if (matches) for (const target of matches) topology.add(target);
    }
    return [...topology];
  };
}

function ownerTargets(
  entity: InteractionSnapshot['entities'][number] | undefined,
  targets: Map<string, Set<string>>,
  downstream: boolean,
) {
  if (!downstream && entity?.collectionValueCount && entity.ownerId)
    return targets.get(entity.ownerId);
}

/** Sketch declarations stay tied to their profile while solids follow downstream replacements. */
function declarationSourceLink(
  snapshot: InteractionSnapshot,
  span: SourceSpan,
  entityIds: readonly string[],
): InteractionSourceLink {
  const entities = snapshot.entities.filter((candidate) =>
    entityIds.includes(candidate.id),
  );
  if (entities.every((entity) => entity.kind === 'sketch')) {
    return sourceLink(snapshot, 'declaration', span, entityIds);
  }
  const renderedIds = downstreamEntityIds(snapshot, entityIds);
  return {
    kind: 'declaration',
    span,
    entityIds: [...new Set(entityIds)],
    topologyIds: [
      ...new Set(
        renderedIds.flatMap((id) => renderedTargetsForEntity(snapshot, id)),
      ),
    ],
  };
}

/** Repeated executions at one span contribute all their rendered outputs. */
function effectsSourceLink(
  snapshot: InteractionSnapshot,
  effects: readonly InteractionEffect[],
): InteractionSourceLink {
  const effect = effects[0]!;
  return sourceLink(
    snapshot,
    'effect',
    effect.span,
    effects.flatMap((candidate) =>
      renderedResultEntityIdsForEffect(snapshot, candidate.id),
    ),
  );
}

/** Repeated references must collapse without changing selection order. */
function sourceLink(
  snapshot: InteractionSnapshot,
  kind: InteractionSourceLinkKind,
  span: SourceSpan,
  entityIds: readonly string[],
): InteractionSourceLink {
  const uniqueEntityIds = [...new Set(entityIds)];
  return {
    kind,
    span,
    entityIds: uniqueEntityIds,
    topologyIds: [
      ...new Set(
        uniqueEntityIds.flatMap((id) =>
          renderedOrOwnerTargetsForEntity(snapshot, id),
        ),
      ),
    ],
  };
}

function objectContextKind(kind: string): boolean {
  return (
    kind === 'object' || kind === 'generated-instance' || kind === 'imported'
  );
}
