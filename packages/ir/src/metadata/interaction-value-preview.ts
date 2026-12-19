import type {
  InteractionEntity,
  InteractionSnapshot,
} from './interaction-provenance.js';
import type { ResolvedSelectorKind } from '../references/resolved-selection.js';

import { interactionEntityMap } from './interaction-lookup/source-entities.js';

const DEFAULT_PREVIEW_LIMIT = 12;

export type InteractionValuePreview = {
  readonly total: number;
  readonly values: readonly string[];
  readonly omitted: number;
};

/** Hover text must disclose omitted members so a truncated list cannot imply a smaller selection. */
export function formatInteractionValuePreview(
  preview: InteractionValuePreview,
): string {
  const values = preview.values.map((value) => `- \`${value}\``).join('\n');
  const omitted = preview.omitted > 0 ? `\n- … ${preview.omitted} more` : '';
  return `Expanded values (${preview.total}):\n${values}${omitted}`;
}

/** One source selector can expand to many ordered values even when its geometry has been consumed. */
export function interactionValuePreview(
  snapshot: InteractionSnapshot,
  entityIds: readonly string[],
  topologyIds: readonly string[],
  limit = DEFAULT_PREVIEW_LIMIT,
): InteractionValuePreview | null {
  const entities = interactionEntityMap(snapshot);
  const linkedEntities = [...new Set(entityIds)]
    .map((id) => entities.get(id))
    .filter((entity) => entity !== undefined);
  const safeLimit = Math.max(1, Math.floor(limit));
  if (linkedEntities.length === 1) {
    const entity = linkedEntities[0];
    if (!entity.selectorKind || !COLLECTION_SELECTOR_KINDS.has(entity.selectorKind)) {
      return null;
    }
    return collectionPreview(entity, entities, topologyIds, safeLimit);
  }
  if (!linkedEntities.length) return null;
  const names = linkedEntities.map((entity) => displayName(entity, entities));
  return {
    total: names.length,
    values: disambiguatedEntityNames(names, safeLimit),
    omitted: Math.max(0, names.length - safeLimit),
  };
}

/** Execution-time membership survives later cuts. Generate only the visible fallback rows. */
function collectionPreview(
  entity: InteractionEntity,
  entities: ReadonlyMap<string, InteractionEntity>,
  topologyIds: readonly string[],
  limit: number,
): InteractionValuePreview | null {
  const count = entity.collectionValueCount ?? new Set(topologyIds).size;
  if (!(count > 1)) return null;
  const recorded = entity.collectionValues;
  const total = recorded?.length || Math.floor(count);
  if (total <= 1) return null;
  const name = displayName(entity, entities);
  const values = recorded?.length
    ? recorded.slice(0, limit)
    : Array.from(
        { length: Math.min(total, limit) },
        (_, index) => `${name}[${index}]`,
      );
  return { total, values, omitted: Math.max(0, total - limit) };
}

const COLLECTION_SELECTOR_KINDS = new Set<ResolvedSelectorKind>([
  'sketch-boundary',
  'face-perimeter',
  'face-edges',
  'edge-intersection',
  'object-perimeter',
  'object-edges',
]);

/** Instance paths distinguish generated objects that share an authored name. */
function displayName(
  entity: InteractionEntity,
  entities: ReadonlyMap<string, InteractionEntity>,
): string {
  if (entity.kind === 'generated-instance') {
    return entity.instancePath ?? entity.name;
  }
  const owner = entity.ownerId ? entities.get(entity.ownerId) : undefined;
  if (!owner?.instancePath || owner.instancePath === owner.name) {
    return entity.name;
  }
  return entity.name === owner.name
    ? owner.instancePath
    : entity.name.startsWith(`${owner.name}.`)
      ? `${owner.instancePath}${entity.name.slice(owner.name.length)}`
      : entity.name;
}

/** A visible name may collide with a member beyond the preview limit. */
function disambiguatedEntityNames(
  names: readonly string[],
  limit: number,
): string[] {
  const totals = new Map<string, number>();
  const seen = new Map<string, number>();
  for (const name of names) totals.set(name, (totals.get(name) ?? 0) + 1);
  return names.slice(0, limit).map((name) => {
    if ((totals.get(name) ?? 0) === 1) return name;
    const index = seen.get(name) ?? 0;
    seen.set(name, index + 1);
    return `${name}[${index}]`;
  });
}
