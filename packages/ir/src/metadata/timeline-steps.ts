import type { IROp, IRProgram, SourceSpan } from '../shared/ir.js';
import {
  TIMELINE_FA_ICON,
  timelineSpanKey,
  timelineOperationName,
  type EditableTimelineParam,
  type TimelineIcon,
  type TimelineStep,
  type TimelineStepKind,
} from './timeline-types.js';

type StepBuildState = {
  steps: TimelineStep[];
  idCounter: number;
  pendingSketchIdx: number | null;
  pendingSketchName: string;
  currentPartName: string | null;
};

/** Retain operation indices so UI edits and rollback address the original program. */
export function buildTimelineSteps(ir: IRProgram): TimelineStep[] {
  const state: StepBuildState = {
    steps: [],
    idCounter: 0,
    pendingSketchIdx: null,
    pendingSketchName: '',
    currentPartName: null,
  };
  ir.ops.forEach((op, index) => addTimelineOpStep(state, op, index));
  return state.steps;
}

/** A sketch stays pending until the feature that consumes it supplies the timeline row. */
function addTimelineOpStep(
  state: StepBuildState,
  op: IROp,
  index: number,
): void {
  if (op.kind === 'part') addPartStep(state, op, index);
  else if (op.kind === 'sketch') {
    state.pendingSketchIdx = index;
    state.pendingSketchName = op.name;
  } else if (isFeatureOp(op)) addFeatureStep(state, op, index);
  else if (isDetailOp(op)) addDetailStep(state, op, index);
}

function addPartStep(
  state: StepBuildState,
  op: Extract<IROp, { kind: 'part' }>,
  index: number,
): void {
  state.currentPartName = op.name;
  const step = makeStep(
    state,
    'part-boundary',
    op.name,
    'part',
    [index],
    index,
    op.span,
    [],
    [],
  );
  state.steps.push(step);
}

/** A paired sketch must roll back with its feature and cannot be reused by the next row. */
function addFeatureStep(
  state: StepBuildState,
  op: FeatureOp,
  index: number,
): void {
  const indices =
    state.pendingSketchIdx === null ? [index] : [state.pendingSketchIdx, index];
  state.steps.push(
    makeStep(
      state,
      'feature',
      featureLabel(op, state.pendingSketchName),
      featureIcon(op),
      indices,
      index,
      op.span,
      timelineObjectsTouchedBy(op),
      editableParamsFor(op),
    ),
  );
  state.pendingSketchIdx = null;
  state.pendingSketchName = '';
}

function addDetailStep(
  state: StepBuildState,
  op: DetailOp,
  index: number,
): void {
  state.steps.push(
    makeStep(
      state,
      'detail',
      timelineOperationName(op.kind),
      op.kind,
      [index],
      index,
      op.span,
      timelineObjectsTouchedBy(op),
      editableParamsFor(op),
    ),
  );
}

/** Step IDs follow source order even when adjacent rows later collapse. */
function makeStep(
  state: StepBuildState,
  kind: TimelineStepKind,
  label: string,
  icon: TimelineIcon,
  opIndices: number[],
  lastOpIndex: number,
  span: SourceSpan,
  objs: string[],
  editableParams: EditableTimelineParam[],
): TimelineStep {
  return {
    id: `step-${++state.idCounter}`,
    kind,
    label,
    icon,
    faIcon: TIMELINE_FA_ICON[icon],
    opIndices,
    lastOpIndex,
    span,
    spanKey: timelineSpanKey(span),
    errors: [],
    validations: [],
    partName: state.currentPartName,
    loopCount: 1,
    editableParams,
    objs,
  };
}

const featureKinds = [
  'extrude',
  'cut',
  'solid_cut',
  'solidPrimitive',
  'revolve',
  'radial_extrude',
  'radial_cut',
  'loft',
] as const;

type FeatureOp = Extract<IROp, { kind: (typeof featureKinds)[number] }>;

function isFeatureOp(op: IROp): op is FeatureOp {
  return (featureKinds as readonly string[]).includes(op.kind);
}

function featureLabel(op: FeatureOp, sketchName: string): string {
  if (op.kind === 'loft') return 'Loft';
  if (op.kind === 'solidPrimitive') return `Primitive ${op.objName}`;
  return `${timelineOperationName(featureIcon(op))} ${sketchName}`;
}

function featureIcon(op: FeatureOp): TimelineIcon {
  if (op.kind === 'solid_cut') return 'cut';
  if (op.kind === 'solidPrimitive') return 'extrude';
  return op.kind;
}

type DetailOp = Extract<
  IROp,
  { kind: 'fillet' | 'chamfer' | 'shell' | 'draft' | 'rotate' }
>;

function isDetailOp(op: IROp): op is DetailOp {
  return ['fillet', 'chamfer', 'shell', 'draft', 'rotate'].includes(op.kind);
}

/** Only literal spans can be replaced without rewriting an expression. */
function editableParamsFor(op: IROp): EditableTimelineParam[] {
  const spans = (
    op as { paramSpans?: Record<string, { span: SourceSpan; literal: string }> }
  ).paramSpans;
  return spans
    ? Object.entries(spans).map(([name, entry]) => ({ name, ...entry }))
    : [];
}

const OBJECT_NAME_OPS = new Set<IROp['kind']>([
  ...featureKinds,
  'sweep',
  'sweep_cut',
  'shell',
  'patternLinear',
  'patternRadial',
  'mirror',
  'transform',
]);
const TARGET_OPS = new Set<IROp['kind']>([
  'fillet',
  'chamfer',
  'draft',
  'rotate',
  'thread',
]);

/** Reordering must account for the object behind a face selector as well as named outputs. */
export function timelineObjectsTouchedBy(op: IROp): string[] {
  if (OBJECT_NAME_OPS.has(op.kind))
    return [(op as Extract<IROp, { objName: string }>).objName];
  if (!TARGET_OPS.has(op.kind)) return [];
  return [(op as Extract<IROp, { target: string }>).target.split('.')[0]];
}
