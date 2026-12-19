import { renderedTargetsForEntity } from './interaction-lookup/rendered-targets.js';
import type { InteractionSnapshot } from './interaction-provenance.js';

/** A consumed input can still lead to selectable geometry through later effects. */
export function finalRenderedEntityIdsForEffect(
  snapshot: InteractionSnapshot,
  effectId: string,
): string[] {
  const effect = snapshot.effects.find(
    (candidate) => candidate.id === effectId,
  );
  if (!effect) return [];
  return downstreamEntityIds(snapshot, [
    ...effect.inputEntityIds,
    ...effect.outputEntityIds,
  ]).filter((id) => renderedTargetsForEntity(snapshot, id).length > 0);
}

/** Direct effect selection must exclude downstream replacements. */
export function renderedResultEntityIdsForEffect(
  snapshot: InteractionSnapshot,
  effectId: string,
): string[] {
  const effect = snapshot.effects.find(
    (candidate) => candidate.id === effectId,
  );
  return effect
    ? [...new Set(effect.outputEntityIds)].filter(
        (id) => renderedTargetsForEntity(snapshot, id).length > 0,
      )
    : [];
}

/** Revisit earlier effects when a later output unlocks them, preserving discovery order. */
export function downstreamEntityIds(
  snapshot: InteractionSnapshot,
  seedIds: readonly string[],
): string[] {
  const affected = new Set(seedIds);
  let changed = true;
  while (changed) {
    changed = false;
    for (const candidate of snapshot.effects) {
      if (!candidate.inputEntityIds.some((id) => affected.has(id))) continue;
      for (const id of candidate.outputEntityIds) {
        if (affected.has(id)) continue;
        affected.add(id);
        changed = true;
      }
    }
  }
  return [...affected];
}
