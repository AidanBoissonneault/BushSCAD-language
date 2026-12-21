import type {
  IRAssert,
  IROp,
  IRPlacement,
  ResolvedSelectionTarget,
} from '@bushscad/ir';
import {
  staticOperationAccess,
  type OperationStaticAccess,
} from './operation-access-metadata.js';

export type OperationSelectionUsage = Readonly<{
  target: ResolvedSelectionTarget;
  placement?: IRPlacement;
}>;

export type OperationAccess = OperationStaticAccess &
  Readonly<{
    semanticInputs: readonly string[];
    semanticOutputs: readonly string[];
    schedulingInputs: readonly string[];
    schedulingOutputs: readonly string[];
    selections: readonly OperationSelectionUsage[];
  }>;

const SEMANTIC_OBJECT_OUTPUTS = new Set<IROp['kind']>([
  'extrude',
  'cut',
  'solid_cut',
  'revolve',
  'radial_extrude',
  'radial_cut',
  'loft',
  'shell',
  'sweep',
  'sweep_cut',
  'surfaceThicken',
  'solidPrimitive',
  'patternLinear',
  'patternRadial',
  'mirror',
  'transform',
]);
const SEMANTIC_NAME_OUTPUTS = new Set<IROp['kind']>([
  'sketch',
  'surface',
  'surfaceOffset',
  'importShape',
  'ref',
  'declareShape',
]);
const SEMANTIC_TARGET_OUTPUTS = new Set<IROp['kind']>([
  'fillet',
  'chamfer',
  'draft',
  'thread',
  'rotate',
  'heal',
  'defeature',
]);

/** Editor links need the authored dependencies without a second graph walk for worker scheduling. */
export function semanticAccess(op: IROp) {
  // Queries store resolved names only. Their owners enter scheduling below.
  if (op.kind === 'assert')
    return { semanticInputs: [], semanticOutputs: [], selections: [] };
  return {
    semanticInputs: semanticInputNames(op),
    semanticOutputs: semanticOutputNames(op),
    selections: selectionUsages(op),
  };
}

/** Workers must wait for implicit inputs such as placement owners even when the editor has no named link to them. */
export function operationAccess(op: IROp): OperationAccess {
  const { semanticInputs, semanticOutputs, selections } = semanticAccess(op);
  return {
    ...staticOperationAccess(op.kind),
    semanticInputs,
    semanticOutputs,
    schedulingInputs:
      op.kind === 'assert'
        ? unique(assertInputNames(op))
        : unique([
            ...semanticInputs,
            ...additionalInputNames(op),
            ...selections.map(({ target }) => rootName(target.ownerEntity)),
            ...placementOwnerNames(op),
          ]),
    schedulingOutputs: unique([
      ...semanticOutputs,
      ...additionalOutputNames(op),
    ]),
    selections,
  };
}

/** Mutations keep the original owner's identity, while aligned instances acquire a new name. */
function semanticOutputNames(op: IROp): string[] {
  if (op.kind === 'alignShape') return [op.instanceName];
  if (op.kind === 'fuse') return [...op.targets];
  const field = semanticOutputField(op.kind);
  if (!field) return [];
  const value: unknown = Reflect.get(op, field);
  if (typeof value !== 'string') return [];
  return [field === 'target' ? rootName(value) : value];
}

/** Only named producers contribute a link. Other operations may happen to carry the same fields. */
function semanticOutputField(kind: IROp['kind']) {
  if (SEMANTIC_OBJECT_OUTPUTS.has(kind)) return 'objName';
  if (SEMANTIC_NAME_OUTPUTS.has(kind)) return 'name';
  if (SEMANTIC_TARGET_OUTPUTS.has(kind)) return 'target';
  return undefined;
}

/** Input order contributes to stable effect IDs, including when an object reuses a sketch name. */
function semanticInputNames(op: IROp): string[] {
  const names: string[] = [];
  for (const key of [
    'target',
    'objName',
    'sketchName',
    'pathName',
    'surfaceName',
    'source',
    'baseName',
    'sourceRef',
  ]) {
    const value: unknown = Reflect.get(op, key);
    if (typeof value === 'string' && value.length > 0)
      names.push(rootName(value));
  }
  for (const key of ['targets', 'sketchNames']) {
    const value: unknown = Reflect.get(op, key);
    if (Array.isArray(value))
      names.push(
        ...value.filter((name): name is string => typeof name === 'string'),
      );
  }
  if (op.kind === 'solid_cut' && op.tool.kind === 'object')
    names.push(op.tool.objName);
  return unique(names);
}

/** Scheduling also depends on references hidden inside tools and support planes. */
function additionalInputNames(op: IROp): readonly string[] {
  switch (op.kind) {
    case 'mirror':
      return mirrorPlaneInputNames(op);
    case 'solid_cut':
      return op.tool.kind === 'operation'
        ? operationAccess(op.tool.operation).schedulingInputs
        : [];

    default:
      return directInputNames(op);
  }
}

/** These names enforce build order without adding links to editor selections. */
function directInputNames(op: IROp): string[] {
  switch (op.kind) {
    case 'joint':
      return [rootName(op.sideA), rootName(op.sideB)];
    case 'patternRadial':
      return [rootName(op.aroundRef)];
    case 'cut':
    case 'sweep_cut':
      return op.throughTarget ? [rootName(op.throughTarget)] : [];
    case 'fit':
      return [rootName(op.targetName)];
    case 'alignShape':
      return [rootName(op.name)];
    case 'surface':
      return [rootName(op.boundary)];
    default:
      return [];
  }
}

function mirrorPlaneInputNames(
  op: Extract<IROp, { kind: 'mirror' }>,
): string[] {
  if (op.across.kind === 'named') return [rootName(op.across.name)];
  if (op.across.kind === 'faceRef') return [rootName(op.across.ref)];
  return [];
}

/** A query in either branch of an assertion must wait for the bodies it measures. */
function assertInputNames(op: IRAssert): string[] {
  const names: string[] = [];
  const pending = [op.right, op.left];
  while (pending.length > 0) {
    const expression = pending.pop()!;
    if (expression.kind === 'query') {
      for (const arg of expression.args) names.push(rootName(arg));
    } else if (expression.kind === 'binary') {
      pending.push(expression.right, expression.left);
    }
  }
  return names;
}

/** Scheduler-only names must remain available to later operations without creating editor entities. */
function additionalOutputNames(op: IROp): string[] {
  if (op.kind === 'path' || op.kind === 'hardware_visual')
    return [op.kind === 'path' ? op.name : op.objName];
  if (op.kind === 'joint') return [op.name];
  if (op.kind === 'fit') return [op.fitName];
  return [];
}

/** Spans, parameter literals, materials and evaluated shapes contain no
 * placements or selectors. Traversing their coordinate arrays would tie
 * dependency analysis to sketch complexity. */
function referenceChild(
  record: Record<string, unknown>,
  field: string,
): object | undefined {
  if (!Object.hasOwn(record, field)) return;
  const child = record[field];
  if (!child || typeof child !== 'object') return;
  switch (field) {
    case 'primitive':
    case 'shape':
    case 'material':
    case 'paramSpans':
    case 'span':
      return;
    default:
      return child;
  }
}

/** Scheduling needs raw face references even for placements that lack a
 * selection. The stack retains the scheduler's reverse field order. */
function placementOwnerNames(op: IROp): string[] {
  const names: string[] = [];
  const seen = new Set<object>();
  const pending: object[] = [op];
  while (pending.length > 0) {
    const value = pending.pop()!;
    if (seen.has(value)) continue;
    seen.add(value);
    const record = value as Record<string, unknown>;
    if (typeof record.faceRef === 'string')
      names.push(rootName(record.faceRef));
    for (const key in record) {
      // Selection owners have already been recorded in semantic order.
      if (key === 'selection') continue;
      const child = referenceChild(record, key);
      if (child) pending.push(child);
    }
  }
  return names;
}

/** Editor links use the first occurrence of a shared target and its closest
 * placement. Keep their source order independent of scheduling dependencies. */
function selectionUsages(op: IROp): OperationSelectionUsage[] {
  const usages: OperationSelectionUsage[] = [];
  const seen = new Set<object>();
  const visit = (value: object, placement?: IRPlacement): void => {
    if (seen.has(value)) return;
    seen.add(value);
    if (isSelectionTarget(value)) {
      usages.push({ target: value, ...(placement ? { placement } : {}) });
      return;
    }
    const currentPlacement = isPlacement(value) ? value : placement;
    const record = value as Record<string, unknown>;
    for (const key in record) {
      const child = referenceChild(record, key);
      if (child) visit(child, currentPlacement);
    }
  };
  visit(op);
  return usages;
}

function isPlacement(value: object): value is IRPlacement {
  const placement = value as Partial<IRPlacement>;
  return (
    typeof placement.faceRef === 'string' &&
    typeof placement.selection === 'object'
  );
}

function isSelectionTarget(value: object): value is ResolvedSelectionTarget {
  const target = value as Partial<ResolvedSelectionTarget>;
  return (
    typeof target.id === 'string' &&
    typeof target.label === 'string' &&
    typeof target.ownerEntity === 'string' &&
    typeof target.selectorKind === 'string' &&
    typeof target.topologyKind === 'string' &&
    typeof target.source === 'object'
  );
}

function rootName(value: string): string {
  const dot = value.indexOf('.');
  return dot < 0 ? value : value.slice(0, dot);
}

function unique(values: string[]): string[] {
  if (values.length <= 1) return values[0] === '' ? [] : values;
  const seen = new Set(values);
  seen.delete('');
  return [...seen];
}
