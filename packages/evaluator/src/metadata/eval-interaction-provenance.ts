import type {
  InteractionEffect,
  InteractionEntityKind,
  InteractionSnapshot,
  IROp,
  Program,
} from '@bushscad/ir';
import { semanticAccess } from '../pipeline/operation-access.js';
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
import { interactionReferences } from './interaction-references.js';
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
  const references = interactionReferences(entrypoint, entities, entityByName);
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
    references.record(access.selections, ownerId);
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
    references: references.finish(),
    topology: [],
    sketchDefinitions: sketches.definitions,
    sketchInstances: sketches.instances,
  };
}

function entityKind(op: IROp): InteractionEntityKind {
  if (op.kind === 'sketch') return 'sketch';
  if (op.kind === 'surface' || op.kind === 'surfaceOffset') return 'surface';
  if (op.kind === 'importShape') return 'imported';
  return 'object';
}
