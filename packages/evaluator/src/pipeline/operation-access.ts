import type { IROp, IRPlacement, ResolvedSelectionTarget } from '@bushscad/ir';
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
    schedulingInputs: unique([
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

/** Scheduling also depends on references hidden inside queries, tools and support planes. */
function additionalInputNames(op: IROp): readonly string[] {
  switch (op.kind) {
    case 'assert':
      return assertInputNames(op.left, op.right);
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
function assertInputNames(
  ...expressions: readonly (
    Extract<IROp, { kind: 'assert' }>['left'] | undefined
  )[]
): string[] {
  const names: string[] = [];
  const visit = (expression: (typeof expressions)[number]): void => {
    if (!expression) return;
    if (expression.kind === 'query') {
      names.push(...expression.args.map(rootName));
    } else if (expression.kind === 'binary') {
      visit(expression.left);
      visit(expression.right);
    }
  };
  expressions.forEach(visit);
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

/** Nested placements may lack selector metadata, so scheduling also needs raw face references. */
function placementOwnerNames(op: IROp): string[] {
  const names: string[] = [];
  const seen = new Set<unknown>();
  const pending: unknown[] = [op];
  while (pending.length > 0) {
    const value = pending.pop();
    if (!value || typeof value !== 'object' || seen.has(value)) continue;
    seen.add(value);
    const record = value as Record<string, unknown>;
    if (typeof record.faceRef === 'string')
      names.push(rootName(record.faceRef));
    pending.push(...Object.values(record));
  }
  return unique(names);
}

/** Keep the closest placement so repeated references can be selected independently in the editor. */
function selectionUsages(op: IROp): OperationSelectionUsage[] {
  const usages: OperationSelectionUsage[] = [];
  const seen = new Set<unknown>();
  const visit = (value: unknown, placement?: IRPlacement): void => {
    if (!value || typeof value !== 'object' || seen.has(value)) return;
    seen.add(value);
    if (isSelectionTarget(value)) {
      usages.push({ target: value, ...(placement ? { placement } : {}) });
      return;
    }
    const currentPlacement = isPlacement(value) ? value : placement;
    for (const nested of Object.values(value)) visit(nested, currentPlacement);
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

function unique(values: readonly string[]): string[] {
  return [...new Set(values.filter((value) => value.length > 0))];
}
