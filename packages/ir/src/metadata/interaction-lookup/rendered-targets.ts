import type { InteractionSnapshot } from '../interaction-provenance.js';

type Mesh = InteractionSnapshot['topology'][number];
type Target =
  Mesh['faces'][number] | Mesh['edges'][number] | Mesh['corners'][number];

/** Picking and file decorations need the same face, edge and corner order. */
function visitMeshTargets(
  snapshot: InteractionSnapshot,
  visit: (part: string, target: Target) => void,
) {
  for (const mesh of snapshot.topology) {
    for (const group of [mesh.faces, mesh.edges, mesh.corners]) {
      for (const target of group) visit(mesh.partEntityId, target);
    }
  }
}

/** Single selections need only one pass and must preserve the mesh ordering. */
export function renderedTargetsForEntity(
  snapshot: InteractionSnapshot,
  entityId: string,
): string[] {
  const targets: string[] = [];
  for (const definition of snapshot.sketchDefinitions ?? []) {
    if (!definition.entityIds.includes(entityId)) continue;
    targets.push(definition.id);
    for (const instance of snapshot.sketchInstances ?? []) {
      if (instance.definitionId === definition.id) targets.push(instance.id);
    }
  }
  visitMeshTargets(snapshot, (part, target) => {
    if (
      part === entityId ||
      target.ownerEntityId === entityId ||
      target.semanticTargetIds.includes(entityId)
    ) {
      targets.push(target.id);
    }
  });
  return targets;
}

/** Keeps consumed collection selectors navigable without inventing edge matches. */
export function renderedOrOwnerTargetsForEntity(
  snapshot: InteractionSnapshot,
  entityId: string,
): string[] {
  const direct = renderedTargetsForEntity(snapshot, entityId);
  if (direct.length > 0) return direct;
  const entity = snapshot.entities.find(
    (candidate) => candidate.id === entityId,
  );
  return entity?.collectionValueCount && entity.ownerId
    ? renderedTargetsForEntity(snapshot, entity.ownerId)
    : [];
}

/** File decorations reuse target order across many links. Keep the index local to one snapshot read. */
export function indexRenderedTargets(snapshot: InteractionSnapshot) {
  const targets = new Map<string, Set<string>>();
  function add(entityId: string, target: string) {
    const existing = targets.get(entityId);
    if (existing) existing.add(target);
    else targets.set(entityId, new Set([target]));
  }

  const instances = new Map<string, string[]>();
  for (const instance of snapshot.sketchInstances ?? []) {
    const ids = instances.get(instance.definitionId);
    if (ids) ids.push(instance.id);
    else instances.set(instance.definitionId, [instance.id]);
  }
  for (const definition of snapshot.sketchDefinitions ?? []) {
    const uses = instances.get(definition.id) ?? [];
    for (const id of definition.entityIds) {
      add(id, definition.id);
      for (const instance of uses) add(id, instance);
    }
  }
  visitMeshTargets(snapshot, (part, target) => {
    add(part, target.id);
    add(target.ownerEntityId, target.id);
    for (const id of target.semanticTargetIds) add(id, target.id);
  });
  return targets;
}
