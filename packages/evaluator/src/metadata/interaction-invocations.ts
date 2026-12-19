import {
  interactionId,
  type InteractionEntity,
  type InteractionInvocation,
} from '@bushscad/ir';
import type { InteractionInvocationTrace } from '../core/eval-types.js';

/** Unrolled outputs need a single selection link per call site, in first-use order. */
export function buildInteractionInvocations(
  entrypoint: string,
  traces: readonly InteractionInvocationTrace[],
  entities: readonly InteractionEntity[],
): InteractionInvocation[] {
  if (!traces.length) return [];
  // A later solid can reuse its profile's name and must win the lookup.
  const byName = new Map<string, string>();
  for (const entity of entities) byName.set(entity.name, entity.id);
  const invocations: InteractionInvocation[] = [];
  for (const { name, span, linkSpan, outputNames } of traces) {
    const ids = new Set<string>();
    for (const output of outputNames) {
      const id = byName.get(output);
      if (id !== undefined) ids.add(id);
    }
    if (!ids.size) continue;
    const entityIds = [...ids];
    invocations.push({
      id: interactionId(
        'invocation',
        entrypoint,
        linkSpan,
        name,
        entityIds.join(','),
      ),
      name,
      span,
      linkSpan,
      entityIds,
    });
  }
  return invocations;
}
