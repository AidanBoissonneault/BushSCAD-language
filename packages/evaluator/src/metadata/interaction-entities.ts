import {
  interactionId,
  interactionSpanKey,
  type IROp,
  type InteractionEffect,
  type InteractionEntity,
  type InteractionEntityKind,
} from '@bushscad/ir';
import type { InteractionDeclarationSource } from './interaction-declarations.js';

export type MutableInteractionEntity = Omit<
  InteractionEntity,
  'effectIds' | 'instancePath' | 'kind'
> & {
  kind: InteractionEntityKind;
  effectIds: string[];
  instancePath?: string;
};

/** A sketch and its resulting solid can share a name without sharing an identity. */
export function ensureInteractionEntity(
  entities: MutableInteractionEntity[],
  byName: Map<string, MutableInteractionEntity>,
  entrypoint: string,
  name: string,
  kind: InteractionEntityKind,
  source: InteractionDeclarationSource,
  ownerId?: string,
): MutableInteractionEntity {
  const key = scopedName(ownerId, name);
  const existing = byName.get(key);
  if (existing?.kind === kind) return existing;
  const entity: MutableInteractionEntity = {
    id: interactionId('entity', entrypoint, source.span, name, name),
    kind,
    name,
    ...(ownerId ? { ownerId } : {}),
    declarationSpan: source.span,
    ...(source.linkSpan ? { linkSpan: source.linkSpan } : {}),
    effectIds: [],
    instancePath: source.name ?? name,
    rendered: false,
  };
  entities.push(entity);
  byName.set(key, entity);
  return entity;
}

/** Part-local names shadow global declarations. */
export function lookupInteractionEntity(
  entities: Map<string, MutableInteractionEntity>,
  name: string,
  ownerId?: string,
): MutableInteractionEntity | undefined {
  return entities.get(scopedName(ownerId, name)) ?? entities.get(name);
}

/** An effect's stable path includes every output in operation order, even
 * repeated fuse targets. Each entity still receives one link per effect. */
export function connectInteractionEffect(
  entrypoint: string,
  op: IROp,
  dependencies: MutableInteractionEntity[],
  outputs: MutableInteractionEntity[],
): InteractionEffect {
  const inputs = distinctEntities(dependencies);
  const affected = [...inputs, ...outputs];
  const id = interactionId(
    'effect',
    entrypoint,
    op.span,
    op.kind,
    affected.map((entity) => entity.name).join(','),
  );
  for (const entity of distinctEntities(affected)) entity.effectIds.push(id);
  return {
    id,
    kind: op.kind,
    span: op.span,
    inputEntityIds: inputs.map((entity) => entity.id),
    outputEntityIds: distinctEntities(outputs).map((entity) => entity.id),
  };
}

/** Name and selector references can point to the same entity. Most operations
 * have at most one input and one output, so avoid a set for those pairs. */
function distinctEntities(
  entities: MutableInteractionEntity[],
): MutableInteractionEntity[] {
  if (entities.length < 2) return entities;
  if (entities.length === 2)
    return entities[0].id === entities[1].id ? [entities[0]] : entities;
  const seen = new Set<string>();
  return entities.filter(({ id }) => {
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

/** Unrolled objects share a declaration but need distinct selection paths. */
export function markGeneratedInteractionInstances(
  entities: MutableInteractionEntity[],
): void {
  const groups = new Map<string, MutableInteractionEntity[]>();
  for (const entity of entities) {
    if (entity.kind !== 'object') continue;
    const key = interactionSpanKey(entity.declarationSpan);
    const group = groups.get(key) ?? [];
    group.push(entity);
    groups.set(key, group);
  }
  for (const group of groups.values()) {
    if (group.length <= 1) continue;
    group.forEach((entity, index) => {
      entity.kind = 'generated-instance';
      entity.instancePath = `${entity.instancePath ?? entity.name}[${index}]`;
    });
  }
}

function scopedName(ownerId: string | undefined, name: string): string {
  return ownerId ? `${ownerId}::${name}` : name;
}
