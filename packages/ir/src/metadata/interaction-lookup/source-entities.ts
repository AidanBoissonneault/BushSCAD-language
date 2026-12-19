import type {
  InteractionEntity,
  InteractionSnapshot,
} from '../interaction-provenance.js';

/** Duplicate IDs retain the last entity, matching snapshot lookup semantics. */
export function interactionEntityMap(
  snapshot: InteractionSnapshot,
): ReadonlyMap<string, InteractionEntity> {
  const entities = new Map<string, InteractionEntity>();
  for (const entity of snapshot.entities) entities.set(entity.id, entity);
  return entities;
}

/** Selection priority follows the first matching face, edge or corner in each mesh. */
export function sourceEntitiesForTarget(
  snapshot: InteractionSnapshot,
  topologyId: string,
): InteractionEntity[] {
  const matches = (candidate: { id: string }) => candidate.id === topologyId;
  const ids = new Set<string>();
  const sketchInstance = (snapshot.sketchInstances ?? []).find(
    (candidate) => candidate.id === topologyId,
  );
  const sketchDefinition = (snapshot.sketchDefinitions ?? []).find(
    (candidate) =>
      candidate.id === topologyId ||
      candidate.id === sketchInstance?.definitionId,
  );
  sketchDefinition?.entityIds.forEach((id) => ids.add(id));
  for (const mesh of snapshot.topology) {
    const target =
      mesh.faces.find(matches) ??
      mesh.edges.find(matches) ??
      mesh.corners.find(matches);
    if (!target) continue;
    ids.add(target.ownerEntityId);
    for (const id of target.semanticTargetIds) ids.add(id);
  }
  if (!ids.size) return [];
  // Later entries override duplicate IDs, while the target controls result order.
  const entities = new Map<string, InteractionEntity>();
  for (const entity of snapshot.entities) {
    if (ids.has(entity.id)) entities.set(entity.id, entity);
  }
  return [...ids]
    .map((id) => entities.get(id))
    .filter((entity): entity is InteractionEntity => entity !== undefined);
}
