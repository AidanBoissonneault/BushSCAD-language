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
  connectInteractionEffect,
  interactionEntityIndex,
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
  const effects: InteractionEffect[] = [];
  let currentPart: MutableInteractionEntity | undefined;
  const sourceFor = declarationLookup(
    ast ? collectInteractionDeclarationSpans(ast) : [],
  );

  const index = interactionEntityIndex(entrypoint, sourceFor);
  const { entities } = index;
  const references = interactionReferences(entrypoint, index);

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
      const entity = index.lookup(name, ownerId);
      if (entity) inputs.push(entity);
    }
    const outputs: MutableInteractionEntity[] = [];
    for (const name of semanticOutputs) {
      outputs.push(index.ensure(name, entityKind(op), op.span, ownerId));
    }
    for (const { target } of selections) {
      const entity = index.lookup(target.ownerEntity, ownerId);
      if (entity) inputs.push(entity);
    }
    return connectInteractionEffect(entrypoint, op, inputs, outputs);
  }

  for (const op of ops) {
    if (op.kind === 'part') {
      currentPart = index.ensure(op.name, 'part', op.span);
      continue;
    }
    const access = semanticAccess(op);
    if (!currentPart && access.semanticOutputs.length > 0) {
      currentPart = index.ensure('__default__', 'part', op.span);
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
