import {
  interactionId,
  type InteractionSketchDefinition,
  type InteractionSketchInstance,
  type IROp,
  type IRPlacement,
  type IRSketch,
  type Workplane,
} from '@bushscad/ir';
import type { InteractionDeclarationSource } from './interaction-declarations.js';
import type { MutableInteractionEntity } from './interaction-entities.js';

type PendingDefinition = Omit<InteractionSketchDefinition, 'entityIds'> & {
  entityIds: string[];
};

type SketchRecord = {
  definition: InteractionSketchDefinition;
  op: IRSketch;
  defaultUsed: boolean;
  entityCount: number;
  snapshot?: readonly string[];
};

/** The live symbol table loses sketches when an object reuses their name. */
function indexSketchOwners(entities: readonly MutableInteractionEntity[]) {
  const parts = new Map<string, string>();
  const sketchIds = new Map<string, string[]>();
  for (const entity of entities) {
    if (entity.kind === 'part' && !parts.has(entity.name))
      parts.set(entity.name, entity.id);
    if (entity.kind !== 'sketch' || entity.ownerId === undefined) continue;
    const key = scoped(entity.ownerId, entity.name);
    const ids = sketchIds.get(key);
    if (ids) ids.push(entity.id);
    else sketchIds.set(key, [entity.id]);
  }
  const partId = (name: string) => parts.get(name) ?? 'unlinked-part:' + name;
  return { partId, sketchIds };
}

/** Consumers can share one definition while placing it on different faces. */
export function buildInteractionSketchInstances(
  entrypoint: string,
  ops: readonly IROp[],
  entities: readonly MutableInteractionEntity[],
  sourceFor: (span: IRSketch['span']) => InteractionDeclarationSource,
  workplane: Workplane,
): {
  definitions: InteractionSketchDefinition[];
  instances: InteractionSketchInstance[];
} {
  const definitions = new Map<string, PendingDefinition>();
  const repeatedIds = new Map<string, Set<string>>();
  const instances = new Map<string, InteractionSketchInstance>();
  const sketches = new Map<string, SketchRecord>();
  const { partId, sketchIds } = indexSketchOwners(entities);
  let partName = '__default__';
  let partEntityId = partId(partName);

  /** The same source can produce different profiles when loop parameters change. */
  function registerSketch(op: IRSketch): SketchRecord {
    const source = sourceFor(op.span);
    const entityIds = sketchIds.get(scoped(partEntityId, op.name)) ?? [];
    const signature = primitiveHash(op.primitive);
    const id = interactionId(
      'sketch-definition',
      entrypoint,
      source.span,
      'sketch',
      signature,
    );
    const existing = definitions.get(id);
    const definition = existing ?? {
      id,
      entityIds,
      name: op.name,
      sourceSpan: source.span,
      revision: 1,
      primitive: op.primitive,
    };
    if (existing) mergeSketchIds(existing, entityIds, repeatedIds);
    else definitions.set(id, definition);
    return {
      definition,
      op,
      defaultUsed: false,
      entityCount: definition.entityIds.length,
      snapshot: existing ? undefined : entityIds,
    };
  }

  /** A zero-offset consumer at the authored placement already claims the
   * fallback key. Preserve that first consumer's source and wrap status. */
  function recordUses(op: IROp): void {
    for (const use of sketchUses(op)) {
      const sketch = sketches.get(scoped(partName, use.name));
      if (!sketch) continue;
      const placement = use.placement ?? sketch.op.placement;
      if (placement === sketch.op.placement && (use.localOffsetZ ?? 0) === 0) {
        if (sketch.defaultUsed) continue;
        sketch.defaultUsed = true;
      }
      addInstance(instances, entrypoint, sketch, {
        partName,
        partEntityId,
        sourceSpan: op.span,
        placement,
        workplane,
        localOffsetZ: use.localOffsetZ,
        unsupportedReason: sketchUnsupportedReason(sketch.op, op),
      });
    }
  }

  for (const op of ops) {
    if (op.kind === 'part') {
      partName = op.name;
      partEntityId = partId(partName);
      continue;
    }
    if (op.kind === 'sketch') {
      sketches.set(scoped(partName, op.name), registerSketch(op));
      continue;
    }

    recordUses(op);
  }

  for (const [key, sketch] of sketches) {
    if (sketch.defaultUsed) continue;
    const owner = key.slice(0, key.indexOf('\u0000'));
    addInstance(instances, entrypoint, sketch, {
      partName: owner,
      partEntityId: partId(owner),
      sourceSpan: sketch.op.span,
      placement: sketch.op.placement,
      workplane,
      unsupportedReason: sketchUnsupportedReason(sketch.op),
    });
  }

  return {
    definitions: [...definitions.values()],
    instances: [...instances.values()],
  };
}

type InstanceInput = Omit<
  InteractionSketchInstance,
  'id' | 'definitionId' | 'entityIds'
>;

/** Equivalent placements can come from separate references or sketches.
 * Preserve the first consumer even when the placement objects differ. */
function addInstance(
  instances: Map<string, InteractionSketchInstance>,
  entrypoint: string,
  sketch: SketchRecord,
  input: InstanceInput,
): void {
  const placementKey = JSON.stringify([
    input.partName,
    input.placement,
    input.localOffsetZ ?? 0,
  ]);
  const key = `${sketch.definition.id}:${placementKey}`;
  if (instances.has(key)) return;
  // A consumer can appear after later declarations extend the same definition.
  // Materialize its original prefix only for a placement that survives deduplication.
  sketch.snapshot ??= sketch.definition.entityIds.slice(0, sketch.entityCount);
  instances.set(key, {
    ...input,
    id: interactionId(
      'sketch-instance',
      entrypoint,
      input.sourceSpan,
      sketch.definition.name,
      primitiveHash(placementKey),
    ),
    definitionId: sketch.definition.id,
    entityIds: sketch.snapshot,
  });
}

/** Loft profiles need distinct offsets even without explicit placements. */
function sketchUses(op: IROp): Array<{
  name: string;
  placement?: IRPlacement | null;
  localOffsetZ?: number;
}> {
  switch (op.kind) {
    case 'extrude':
    case 'radial_extrude':
    case 'cut':
    case 'radial_cut':
    case 'sweep_cut':
      return [{ name: op.sketchName, placement: op.from }];
    case 'revolve':
    case 'sweep':
      return [{ name: op.sketchName }];
    case 'loft': {
      const divisor = Math.max(1, op.sketchNames.length - 1);
      return op.sketchNames.map((name, index) => ({
        name,
        localOffsetZ: (op.height * index) / divisor,
      }));
    }
    default:
      return [];
  }
}

/** Planar overlays would misrepresent wrapped surfaces. */
function sketchUnsupportedReason(
  sketch: IRSketch,
  consumer?: IROp,
): string | undefined {
  const placement = sketch.surfaceBound ?? sketch.placement;
  const wrapped =
    (consumer && 'wrap' in consumer && consumer.wrap === true) ||
    placement?.surfaceAngleDeg !== undefined ||
    placement?.faceRef.includes('.curved');
  return wrapped
    ? 'Wrapped curved-surface sketch overlays are not yet represented exactly.'
    : undefined;
}

function scoped(partName: string, sketchName: string): string {
  return `${partName}\u0000${sketchName}`;
}

/** Selections need reproducible identities across evaluations. */
function primitiveHash(value: unknown): string {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  let hash = 2166136261;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

/** Keep the first declaration's links untouched, including any duplicate
 * names. Later declarations share an append-only list of unique IDs so
 * revisiting a definition doesn't copy every earlier link. */
function mergeSketchIds(
  definition: PendingDefinition,
  incoming: string[],
  repeatedIds: Map<string, Set<string>>,
): void {
  let seen = repeatedIds.get(definition.id);
  if (!seen) {
    seen = new Set(definition.entityIds);
    definition.entityIds = [...seen];
    repeatedIds.set(definition.id, seen);
  }
  for (const id of incoming) {
    if (seen.has(id)) continue;
    seen.add(id);
    definition.entityIds.push(id);
  }
}
