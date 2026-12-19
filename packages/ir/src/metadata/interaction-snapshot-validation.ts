import type { InteractionSnapshot } from './interaction-provenance.js';

/** A damaged interaction snapshot must not invalidate a usable mesh or export. */
export function interactionSnapshotIssues(
  snapshot: InteractionSnapshot,
): string[] {
  const issues: string[] = [];
  const entityIds = collectEntityIds(snapshot, issues);
  checkSelectionCounts(snapshot, issues);
  checkReferences(snapshot, entityIds, issues);
  checkTopology(snapshot, entityIds, issues);
  checkPlacementRealization(snapshot, issues);
  return [...new Set(issues)];
}

/** Invalid cardinalities could cause hover to allocate unbounded preview rows. */
function checkSelectionCounts(
  snapshot: InteractionSnapshot,
  issues: string[],
): void {
  for (const entity of snapshot.entities) {
    const count = entity.collectionValueCount;
    if (count !== undefined && (!Number.isSafeInteger(count) || count < 0)) {
      issues.push(`selector ${entity.id} has invalid collection value count`);
    }
    if (entity.collectionValues?.some((value) => value.trim().length === 0)) {
      issues.push(`selector ${entity.id} has an empty collection value`);
    }
    if (
      count !== undefined &&
      entity.collectionValues &&
      entity.collectionValues.length !== count
    ) {
      issues.push(`selector ${entity.id} has mismatched collection values`);
    }
  }
}

/** Placement selectors represent a single reference point, never physical edges or faces. */
function checkPlacementRealization(
  snapshot: InteractionSnapshot,
  issues: string[],
): void {
  const placements = placementCounts(snapshot);
  for (const [id, { pointCount, hasNonPointTarget }] of placements) {
    if (hasNonPointTarget) {
      issues.push(`placement selector ${id} owns non-point topology`);
    }
    if (pointCount > 1) {
      issues.push(
        `placement selector ${id} has ${pointCount} reference points`,
      );
    }
  }
}

/** Count each placement in one mesh pass even when several selectors share a point. */
function placementCounts(snapshot: InteractionSnapshot) {
  const placements = new Map<
    string,
    { pointCount: number; hasNonPointTarget: boolean; lastPoint: number }
  >();
  let ordinal = 0;
  for (const entity of snapshot.entities) {
    if (entity.placement) {
      placements.set(entity.id, {
        pointCount: 0,
        hasNonPointTarget: false,
        lastPoint: 0,
      });
    }
  }
  if (!placements.size) return placements;
  for (const mesh of snapshot.topology) {
    for (const face of mesh.faces) record(face.semanticTargetIds, false);
    for (const edge of mesh.edges) record(edge.semanticTargetIds, false);
    for (const corner of mesh.corners)
      record(corner.semanticTargetIds, corner.role === 'reference-point');
  }
  return placements;

  // Repeated semantic IDs on one point still describe a single realization.
  function record(ids: readonly string[], point: boolean) {
    ordinal++;
    for (const id of ids) {
      const placement = placements.get(id);
      if (!placement) continue;
      if (!point) placement.hasNonPointTarget = true;
      else if (placement.lastPoint !== ordinal) {
        placement.lastPoint = ordinal;
        placement.pointCount++;
      }
    }
  }
}

function collectEntityIds(
  snapshot: InteractionSnapshot,
  issues: string[],
): Set<string> {
  const entityIds = new Set<string>();
  for (const entity of snapshot.entities) {
    if (entityIds.has(entity.id))
      issues.push(`duplicate entity ID ${entity.id}`);
    entityIds.add(entity.id);
  }
  return entityIds;
}

/** An intact reference group can still contain a broken member link. */
function checkReferences(
  snapshot: InteractionSnapshot,
  entityIds: ReadonlySet<string>,
  issues: string[],
): void {
  for (const reference of snapshot.references) {
    checkEntityIds(
      issues,
      entityIds,
      reference.targetIds,
      `reference ${reference.id}`,
    );
    for (const segment of reference.segments) {
      checkEntityIds(
        issues,
        entityIds,
        segment.targetIds,
        `reference segment ${reference.id}`,
      );
    }
  }
}

/** Viewport picking needs both a valid mesh owner and valid per-target geometry. */
function checkTopology(
  snapshot: InteractionSnapshot,
  entityIds: ReadonlySet<string>,
  issues: string[],
): void {
  for (const topology of snapshot.topology) {
    checkEntityIds(
      issues,
      entityIds,
      [topology.partEntityId, topology.objectEntityId].filter(
        (id): id is string => Boolean(id),
      ),
      `mesh ${topology.meshIndex}`,
    );
    checkFaces(topology.faces, entityIds, issues);
    checkEdges(topology.edges, entityIds, issues);
    checkCorners(topology.corners, entityIds, issues);
  }
}

/** Empty or negative ranges cannot identify a selectable triangle. */
function checkFaces(
  faces: InteractionSnapshot['topology'][number]['faces'],
  entityIds: ReadonlySet<string>,
  issues: string[],
): void {
  for (const face of faces) {
    checkTarget(issues, entityIds, face, `face ${face.id}`);
    if (face.triangleStart < 0 || face.triangleCount <= 0) {
      issues.push(`face ${face.id} has an invalid triangle range`);
    }
  }
}

/** A polyline needs at least two complete XYZ triples. */
function checkEdges(
  edges: InteractionSnapshot['topology'][number]['edges'],
  entityIds: ReadonlySet<string>,
  issues: string[],
): void {
  for (const edge of edges) {
    checkTarget(issues, entityIds, edge, `edge ${edge.id}`);
    if (edge.points.length < 6 || edge.points.length % 3 !== 0) {
      issues.push(`edge ${edge.id} has an invalid point buffer`);
    }
  }
}

/** Nonfinite coordinates would corrupt viewport projection. */
function checkCorners(
  corners: InteractionSnapshot['topology'][number]['corners'],
  entityIds: ReadonlySet<string>,
  issues: string[],
): void {
  for (const corner of corners) {
    checkTarget(issues, entityIds, corner, `corner ${corner.id}`);
    if (!corner.point.every(Number.isFinite)) {
      issues.push(`corner ${corner.id} has invalid coordinates`);
    }
  }
}

/** Owner defects precede semantic-link defects in transport diagnostics. */
function checkTarget(
  issues: string[],
  known: ReadonlySet<string>,
  target: { ownerEntityId: string; semanticTargetIds: readonly string[] },
  owner: string,
): void {
  if (!known.has(target.ownerEntityId)) {
    issues.push(`${owner} references missing entity ${target.ownerEntityId}`);
  }
  checkEntityIds(issues, known, target.semanticTargetIds, owner);
}

function checkEntityIds(
  issues: string[],
  known: ReadonlySet<string>,
  ids: readonly string[],
  owner: string,
): void {
  for (const id of ids) {
    if (!known.has(id)) issues.push(`${owner} references missing entity ${id}`);
  }
}
