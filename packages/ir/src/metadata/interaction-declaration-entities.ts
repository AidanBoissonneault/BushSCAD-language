import type { InteractionEntity } from './interaction-provenance.js';

/** A shared declaration can emit several objects. Preserve all ties in source order. */
export function preferredDeclarationEntities(
  candidates: readonly InteractionEntity[],
): InteractionEntity[] {
  const preferred: InteractionEntity[] = [];
  let highest = -1;
  for (const entity of candidates) {
    const priority = declarationPriority(entity.kind);
    if (priority < highest) continue;
    if (priority > highest) preferred.length = 0;
    highest = priority;
    preferred.push(entity);
  }
  return preferred;
}

function declarationPriority(kind: InteractionEntity['kind']): number {
  if (
    kind === 'part' ||
    kind === 'object' ||
    kind === 'generated-instance' ||
    kind === 'surface' ||
    kind === 'imported'
  ) {
    return 2;
  }
  return kind === 'sketch' ? 1 : 0;
}
