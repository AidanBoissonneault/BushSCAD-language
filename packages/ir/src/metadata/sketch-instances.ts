import type { IRPrimitive } from '../sketch/sketchIr.js';
import type { IRPlacement, SourceSpan, Workplane } from '../shared/ir-core.js';

export type SketchInstanceTransform = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

/** Equal instances can share local geometry while retaining separate placements. */
export type InteractionSketchDefinition = {
  readonly id: string;
  readonly entityIds: readonly string[];
  readonly name: string;
  readonly sourceSpan: SourceSpan;
  readonly revision: number;
  readonly primitive: IRPrimitive;
};

export type InteractionSketchInstance = {
  readonly id: string;
  readonly definitionId: string;
  readonly entityIds: readonly string[];
  readonly partEntityId: string;
  readonly partName: string;
  readonly sourceSpan: SourceSpan;
  readonly placement: IRPlacement | null;
  readonly workplane: Workplane;
  readonly localOffsetZ?: number;
  readonly transform?: SketchInstanceTransform;
  readonly unsupportedReason?: string;
};
