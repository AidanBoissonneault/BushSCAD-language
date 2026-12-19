import type {
  CompileError,
  IRProgram,
  SourceSpan,
  ValidationResult,
} from '../shared/ir.js';
import { buildTimelineSteps } from './timeline-steps.js';
import { timelineOperationName, timelineSpanKey, type TimelineStep } from './timeline-types.js';

export type {
  EditableTimelineParam,
  TimelineIcon,
  TimelineStep,
  TimelineStepKind,
} from './timeline-types.js';
export {
  buildTimelineSteps,
  timelineObjectsTouchedBy,
} from './timeline-steps.js';
export { TIMELINE_FA_ICON, timelineOperationName, timelineSpanKey } from './timeline-types.js';

/** Repeated loop operations share a timeline row and a single set of line diagnostics. */
export function groupOpsToTimelineSteps(
  ir: IRProgram,
  errors: CompileError[],
  validations: ValidationResult[] = [],
): TimelineStep[] {
  const steps: TimelineStep[] = [];
  for (const step of buildTimelineSteps(ir)) appendCollapsedStep(steps, step);
  for (const step of steps) {
    if (step.loopCount > 1) step.label = `${step.label} ×${step.loopCount}`;
  }
  if (errors.length || validations.length) attachDiagnostics(steps, errors, validations);
  return steps;
}

/** Multiple steps can share a line but each owns its mutable diagnostics. */
function attachDiagnostics(
  steps: TimelineStep[],
  errors: CompileError[],
  validations: ValidationResult[],
): void {
  const byLine = new Map<string, Pick<TimelineStep, 'errors' | 'validations'>>();
  function diagnosticsFor(span: SourceSpan) {
    const key = timelineSpanKey(span);
    let group = byLine.get(key);
    if (!group) {
      group = { errors: [], validations: [] };
      byLine.set(key, group);
    }
    return group;
  }

  for (const error of errors) diagnosticsFor(error.span).errors.push(error);
  for (const result of validations) {
    if (!result.passed) diagnosticsFor(result.span).validations.push(result);
  }
  if (!byLine.size) return;
  for (const step of steps) {
    const group = byLine.get(step.spanKey);
    if (!group) continue;
    step.errors = group.errors.slice();
    step.validations = group.validations.slice();
  }
}

/** Only adjacent features may collapse without changing rollback order. */
function appendCollapsedStep(
  collapsed: TimelineStep[],
  step: TimelineStep,
): void {
  const previous = collapsed.at(-1);
  if (
    previous?.kind !== 'feature' ||
    step.kind !== 'feature' ||
    previous.spanKey !== step.spanKey
  ) {
    collapsed.push(step);
    return;
  }
  previous.loopCount += 1;
  previous.opIndices.push(...step.opIndices);
  previous.lastOpIndex = step.lastOpIndex;
  for (const object of step.objs)
    if (!previous.objs.includes(object)) previous.objs.push(object);
}

/** Generated instance suffixes would obscure the original object name. */
export function readableTimelineName(value: string): string {
  return value
    .replace(/\s*(?:\u00d7|x)\d+\s*$/i, '')
    .replace(/_\d+$/, '')
    .replace(/_/g, ' ')
    .trim();
}

/** Steps without a named object still need a target for the timeline subtitle. */
export function timelineTargetName(step: TimelineStep): string {
  if (step.kind === 'part-boundary') return step.partName || step.label;
  const objectName = step.objs.at(-1);
  if (objectName) return objectName;
  const operation = timelineOperationName(step.icon);
  const label = step.label.startsWith(`${operation} `)
    ? step.label.slice(operation.length).trim()
    : step.label;
  return label || step.partName || 'Model';
}

/** The saved latest sentinel needs a position beyond the last editable step. */
export function timelineDisplayPosition(
  cursorIndex: number,
  stepCount: number,
): number {
  return cursorIndex < 0 ? stepCount : Math.min(cursorIndex, stepCount);
}

/** Persist latest independently of how many steps future edits add. */
export function timelineStoredCursor(
  position: number,
  stepCount: number,
): number {
  return position >= stepCount ? -1 : Math.max(0, position);
}

/** Pointer scrubbing must handle unequal distances between step centers. */
export function nearestTimelinePosition(
  pointerX: number,
  centers: readonly number[],
): number {
  let nearest = 0;
  let distance = Number.POSITIVE_INFINITY;
  centers.forEach((center, position) => {
    const candidate = Math.abs(center - pointerX);
    if (candidate < distance) {
      distance = candidate;
      nearest = position;
    }
  });
  return nearest;
}

/** Moving details across part boundaries or shared objects can change the model. */
export function timelineReorderBlockReason(
  steps: TimelineStep[],
  fromIndex: number,
  toIndex: number,
): string | null {
  if (fromIndex === toIndex) return null;
  const moving = steps[fromIndex];
  if (!moving || moving.kind !== 'detail')
    return 'Only detail steps can be reordered';
  for (
    let index = Math.min(fromIndex, toIndex);
    index <= Math.max(fromIndex, toIndex);
    index += 1
  ) {
    if (index === fromIndex) continue;
    const other = steps[index];
    if (other.kind === 'part-boundary')
      return `Can't move ${moving.label} across part boundary`;
    const conflict = other.objs.find((object) => moving.objs.includes(object));
    if (conflict)
      return `Can't move: ${moving.label} and ${other.label} both modify ${conflict}`;
  }
  return null;
}

/** Rollback hides later operations and the sketches paired with them in the active file. */
export function excludedTimelineSourceSpans(
  program: IRProgram | null,
  steps: readonly TimelineStep[],
  cursorIndex: number,
  file: string,
): SourceSpan[] {
  if (!program || cursorIndex < 0 || cursorIndex >= steps.length - 1) return [];
  const activeFile = normalizePath(file);
  const spans = new Map<string, SourceSpan>();
  for (const step of steps.slice(cursorIndex + 1)) {
    addWholeLineSpan(spans, step.span, activeFile);
    for (const opIndex of step.opIndices) {
      const op = program.ops[opIndex];
      if (op) addWholeLineSpan(spans, op.span, activeFile);
    }
  }
  return [...spans.values()].sort(
    (left, right) => left.line - right.line || left.col - right.col,
  );
}

function addWholeLineSpan(
  spans: Map<string, SourceSpan>,
  source: SourceSpan,
  activeFile: string,
): void {
  if (normalizePath(source.file) !== activeFile) return;
  const span = {
    file: source.file,
    line: source.line,
    col: 1,
    endLine: source.endLine ?? source.line,
  };
  spans.set(`${span.line}:${span.endLine}`, span);
}

function normalizePath(path: string): string {
  return path.replace(/\\/g, '/').toLowerCase();
}
