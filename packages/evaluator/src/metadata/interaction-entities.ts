import {
  interactionId,
  interactionSpanKey,
  type IROp,
  type SourceSpan,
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

type Names = Map<string, MutableInteractionEntity>;

/** A part can be revisited after another part has used the same local names.
 * Keep separate tables so each lookup uses just the authored name. */
export function interactionEntityIndex(
  entrypoint: string,
  sourceFor: (span: SourceSpan) => InteractionDeclarationSource,
) {
  const entities: MutableInteractionEntity[] = [];
  const globals: Names = new Map();
  const parts = new Map<string, Names>();
  const sketchIds = new Map<string, Map<string, string[]>>();

  function namesFor(ownerId?: string): Names {
    if (!ownerId) return globals;
    let names = parts.get(ownerId);
    if (!names) {
      names = new Map();
      parts.set(ownerId, names);
    }
    return names;
  }

  /** A solid can replace a sketch in the live names. Retain every sketch
   * identity for the editor, including earlier bindings in this part. */
  function rememberSketch(ownerId: string, name: string, id: string): void {
    let byName = sketchIds.get(ownerId);
    if (!byName) {
      byName = new Map();
      sketchIds.set(ownerId, byName);
    }
    const ids = byName.get(name);
    if (ids) ids.push(id);
    else byName.set(name, [id]);
  }

  /** A sketch and its resulting solid can share a name without sharing an identity. */
  function ensure(
    name: string,
    kind: InteractionEntityKind,
    span: SourceSpan,
    ownerId?: string,
  ): MutableInteractionEntity {
    const names = namesFor(ownerId);
    const existing = names.get(name);
    if (existing?.kind === kind) return existing;
    const source = sourceFor(span);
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
    names.set(name, entity);
    if (kind === 'sketch' && ownerId) rememberSketch(ownerId, name, entity.id);
    return entity;
  }

  /** An unbound local name can still refer to a global part. */
  function lookup(
    name: string,
    ownerId?: string,
  ): MutableInteractionEntity | undefined {
    return (
      (ownerId ? parts.get(ownerId)?.get(name) : undefined) ?? globals.get(name)
    );
  }

  function partId(name: string): string {
    const part = globals.get(name);
    return part?.kind === 'part' ? part.id : 'unlinked-part:' + name;
  }

  return { entities, globals, ensure, lookup, partId, sketchIds };
}

export type InteractionEntityIndex = ReturnType<typeof interactionEntityIndex>;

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
