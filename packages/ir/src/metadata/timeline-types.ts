import type {
  CompileError,
  SourceSpan,
  ValidationResult,
} from '../shared/ir.js';

export type TimelineStepKind = 'feature' | 'detail' | 'part-boundary';

export type TimelineIcon =
  | 'extrude'
  | 'cut'
  | 'revolve'
  | 'radial_extrude'
  | 'radial_cut'
  | 'loft'
  | 'fillet'
  | 'chamfer'
  | 'shell'
  | 'draft'
  | 'rotate'
  | 'part';

export const TIMELINE_FA_ICON: Record<TimelineIcon, string> = {
  extrude: 'cube',
  cut: 'scissors',
  revolve: 'rotate',
  radial_extrude: 'circle-notch',
  radial_cut: 'circle-half-stroke',
  loft: 'layer-group',
  fillet: 'bezier-curve',
  chamfer: 'vector-square',
  shell: 'box-open',
  draft: 'angles-up',
  rotate: 'rotate-right',
  part: 'shapes',
};

export type EditableTimelineParam = {
  name: string;
  literal: string;
  span: SourceSpan;
};

export type TimelineStep = {
  id: string;
  kind: TimelineStepKind;
  label: string;
  icon: TimelineIcon;
  faIcon: string;
  opIndices: number[];
  lastOpIndex: number;
  span: SourceSpan;
  spanKey: string;
  errors: CompileError[];
  validations: ValidationResult[];
  partName: string | null;
  loopCount: number;
  editableParams: EditableTimelineParam[];
  objs: string[];
};

/** All operations on a source line share diagnostics regardless of column. */
export function timelineSpanKey(span: SourceSpan): string {
  return `${span.file}:${span.line}`;
}

const OPERATION_NAMES: Record<TimelineIcon, string> = {
  extrude: 'Extrude',
  cut: 'Cut',
  revolve: 'Revolve',
  radial_extrude: 'Radial extrude',
  radial_cut: 'Radial cut',
  loft: 'Loft',
  fillet: 'Fillet',
  chamfer: 'Chamfer',
  shell: 'Shell',
  draft: 'Draft',
  rotate: 'Rotate',
  part: 'Part',
};

/** Generated identifiers must not change the operation title. */
export function timelineOperationName(icon: TimelineIcon): string {
  return OPERATION_NAMES[icon];
}
