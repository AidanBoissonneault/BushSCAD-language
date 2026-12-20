import {
  interactionId,
  interactionSpanKey,
  type InteractionEffect,
  type InteractionEntityKind,
  type InteractionReference,
  type InteractionSnapshot,
  type IRPlacement,
  type IROp,
  type Program,
  type SourceSpan,
} from '@bushscad/ir';
import {
  semanticAccess,
  type OperationSelectionUsage,
} from '../pipeline/operation-access.js';
import {
  collectInteractionDeclarationSpans,
  declarationLookup,
} from './interaction-declarations.js';
import {
  ensureInteractionEntity,
  connectInteractionEffect,
  lookupInteractionEntity,
  markGeneratedInteractionInstances,
  type MutableInteractionEntity,
} from './interaction-entities.js';
import { buildInteractionSketchInstances } from './interaction-sketch-instances.js';
import { buildInteractionInvocations } from './interaction-invocations.js';
import type { InteractionInvocationTrace } from '../core/eval-types.js';

/** Editor selection needs links between unrolled effects and their authored names. */
export function buildInteractionProvenance(
  entrypoint: string,
  ops: readonly IROp[],
  ast?: Program,
  invocationTraces: readonly InteractionInvocationTrace[] = [],
): InteractionSnapshot {
  const entities: MutableInteractionEntity[] = [];
  const entityByName = new Map<string, MutableInteractionEntity>();
  const effects: InteractionEffect[] = [];
  const references = new Map<string, PendingReference>();
  let currentPart: MutableInteractionEntity | undefined;
  const sourceFor = declarationLookup(
    ast ? collectInteractionDeclarationSpans(ast) : [],
  );

  /** Bind named inputs before outputs replace them. Selectors refer to
   * the owner visible after the operation has taken effect. */
  function connectOperation(
    op: IROp,
    {
      semanticInputs,
      semanticOutputs,
      selections,
    }: ReturnType<typeof semanticAccess>,
    ownerId?: string,
  ): InteractionEffect {
    const inputs: MutableInteractionEntity[] = [];
    for (const name of semanticInputs) {
      const entity = lookupInteractionEntity(entityByName, name, ownerId);
      if (entity) inputs.push(entity);
    }
    const outputs: MutableInteractionEntity[] = [];
    for (const name of semanticOutputs) {
      outputs.push(
        ensureInteractionEntity(
          entities,
          entityByName,
          entrypoint,
          name,
          entityKind(op),
          sourceFor(op.span),
          ownerId,
        ),
      );
    }
    for (const { target } of selections) {
      const entity = lookupInteractionEntity(
        entityByName,
        target.ownerEntity,
        ownerId,
      );
      if (entity) inputs.push(entity);
    }
    return connectInteractionEffect(entrypoint, op, inputs, outputs);
  }

  for (const op of ops) {
    if (op.kind === 'part') {
      currentPart = ensureInteractionEntity(
        entities,
        entityByName,
        entrypoint,
        op.name,
        'part',
        sourceFor(op.span),
      );
      continue;
    }
    const access = semanticAccess(op);
    if (!currentPart && access.semanticOutputs.length > 0) {
      currentPart = ensureInteractionEntity(
        entities,
        entityByName,
        entrypoint,
        '__default__',
        'part',
        sourceFor(op.span),
      );
    }
    const ownerId = currentPart?.id;
    effects.push(connectOperation(op, access, ownerId));
    recordSelections(
      access.selections,
      entrypoint,
      entities,
      entityByName,
      references,
      ownerId,
    );
  }

  markGeneratedInteractionInstances(entities);
  const sketches = buildInteractionSketchInstances(
    entrypoint,
    ops,
    entities,
    sourceFor,
    ast?.workplane ?? 'XY',
  );
  const invocations = buildInteractionInvocations(
    entrypoint,
    invocationTraces,
    entities,
  );
  return {
    version: 1,
    entrypoint,
    entities,
    effects,
    invocations,
    references: Array.from(references.values(), finishReference),
    topology: [],
    sketchDefinitions: sketches.definitions,
    sketchInstances: sketches.instances,
  };
}

/** Face and edge selections must remain distinct from their owning solid. */
function recordSelections(
  selections: readonly OperationSelectionUsage[],
  entrypoint: string,
  entities: MutableInteractionEntity[],
  byName: Map<string, MutableInteractionEntity>,
  references: Map<string, PendingReference>,
  ownerId?: string,
): void {
  for (const usage of selections) {
    const { target, placement } = usage;
    const owner = lookupInteractionEntity(byName, target.ownerEntity, ownerId);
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
    mergeReference(
      references,
      interactionId(
        'reference',
        entrypoint,
        target.source.selectorSpan,
        'selector',
      ),
      target.source.selectorSpan,
      target.source.segmentSpans.map((segment) => segment.span),
      targetId,
    );
  }
}

function interactionPlacement(placement: IRPlacement): IRPlacement {
  const { selection: _selection, ...resolved } = placement;
  return resolved;
}

type PendingSegment = { span: SourceSpan; targetIds: Set<string> };
type PendingReference = PendingSegment & {
  id: string;
  segments: PendingSegment[];
};

/** A selector inside a loop can accumulate thousands of placements. Keep
 * insertion order without rebuilding all previous target lists on each pass. */
function mergeReference(
  references: Map<string, PendingReference>,
  id: string,
  span: SourceSpan,
  segmentSpans: SourceSpan[],
  targetId: string,
): void {
  const existing = references.get(id);
  if (!existing) {
    references.set(id, {
      id,
      span,
      segments: segmentSpans.map((span) => ({
        span,
        targetIds: new Set([targetId]),
      })),
      targetIds: new Set([targetId]),
    });
    return;
  }
  existing.targetIds.add(targetId);
  for (const span of segmentSpans) {
    const key = interactionSpanKey(span);
    const segment = existing.segments.find(
      (item) => interactionSpanKey(item.span) === key,
    );
    if (segment) segment.targetIds.add(targetId);
    else existing.segments.push({ span, targetIds: new Set([targetId]) });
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
      targetIds: [...targetIds],
    })),
    targetIds: [...targetIds],
  };
}

function entityKind(op: IROp): InteractionEntityKind {
  if (op.kind === 'sketch') return 'sketch';
  if (op.kind === 'surface' || op.kind === 'surfaceOffset') return 'surface';
  if (op.kind === 'importShape') return 'imported';
  return 'object';
}

function selectionEntityKind(kind: string): InteractionEntityKind {
  if (kind === 'point') return 'point';
  if (kind === 'vertex') return 'corner';
  if (kind === 'edge' || kind === 'loop') return 'edge';
  if (kind === 'face') return 'face';
  return 'object';
}
