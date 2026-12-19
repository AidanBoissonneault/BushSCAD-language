import type { IRFontRef, SourceSpan } from '../shared/ir.js';
import type { ConstraintKind } from '../ast/sketchAnnotations.js';
import type {
  RectSide,
  RectSideNames,
  WrapMode,
} from '../ast/sketchPrimitives.js';
import { rectangleSideEndpoints } from './rectangleSides.js';

export type IRConstraintState = {
  status: 'fully-constrained' | 'underconstrained' | 'no-convergence';
  dof?: number;
  freeNames?: string[];
  residual?: number;
};

export type IRRectPrimitive = {
  kind: 'rect';
  width: number;
  height: number;
  cornerRadius?: number;
  sideNames?: RectSideNames;
  plant?: RectSide;
  dimensions?: IRSketchDimension[];
};

export type IRCirclePrimitive = {
  kind: 'circle';
  diameter: number;
  dimensions?: IRSketchDimension[];
};

export type IREllipsePrimitive = {
  kind: 'ellipse';
  width: number;
  height: number;
  dimensions?: IRSketchDimension[];
};

export type IRPrimitive =
  | IRRectPrimitive
  | IRCirclePrimitive
  | IREllipsePrimitive
  | { kind: 'roundrect'; width: number; height: number; radius: number }
  | { kind: 'triangle'; base: number; height: number }
  | { kind: 'polygon'; points: [number, number][]; plant?: boolean }
  | {
      kind: 'profile';
      segments: IRProfileSegment[];
      closedBodies?: IRClosedBody[];
      bodySelections?: IRProfileBodySelection[];
      dimensions?: IRSketchDimension[];
      constraints?: IRSketchConstraint[];
      constraintState?: IRConstraintState;
      placementOrigin?: [number, number];
      wrap?: IRWrapMetadata;
    }
  | {
      kind: 'word';
      text: string;
      size: number;
      font: IRFontRef;
      align: 'center' | 'left' | 'right';
    }
  | IRSketchBoolean
  | IRSketchAlias
  | IRSketchAt
  | IRSketchRef;

export type IRSketchBoolean = {
  kind: 'sketchBoolean';
  op: 'add' | 'subtract';
  left: IRPrimitive;
  right: IRPrimitive;
};

/** A nested alias keeps its namespace so member paths remain selectable. */
export type IRSketchAlias = {
  kind: 'sketchAlias';
  name: string;
  primitive: IRPrimitive;
};

export type IRSketchAt = {
  kind: 'sketchAt';
  primitive: IRPrimitive;
  x: number;
  y: number;
};

export type IRSketchRef = {
  kind: 'sketchRef';
  name: string;
};

export type IRProfileSegment = IRLineSegment | IRArcSegment | IREllipseSegment;

export type IRWrapMetadata = {
  points: [number, number][];
  mode: WrapMode;
  options: {
    rounded?: number;
    tension?: number;
    tolerance?: number;
  };
};

export type IRClosedBody = {
  id: string;
  name?: string;
  segmentNames: string[];
  loopIds?: string[];
  excludedLoopIds?: string[];
  containsPoint?: [number, number];
  ignored?: boolean;
};

/** Maps a source body-expression name to its selected atomic profile bodies. */
export type IRProfileBodySelection = {
  name: string;
  bodyIds: string[];
};

export type IRSketchDimension = {
  name?: string;
  mode: 'driving' | 'reference';
  dimension: 'length' | 'distance' | 'angle' | 'radius' | 'diameter';
  target: string;
  property: string;
  ref?: string;
  axis?: 'x' | 'y';
  value?: number;
  label?: [number, number];
  /** Relative spacing from the automatically chosen exterior label position. */
  labelOffset?: number;
};

export type IRSketchConstraint = {
  name?: string;
  constraint: ConstraintKind;
  target: string;
  property?: string;
  ref?: string;
  axis?: 'x' | 'y';
  value?: number;
  label?: [number, number];
  span: SourceSpan;
};

export type IRLineSegment = {
  kind: 'line';
  name: string;
  from: [number, number];
  to: [number, number];
  plant?: boolean;
  construction?: boolean;
};

export type IRArcSegment = {
  kind: 'arc';
  name: string;
  from: [number, number];
  to: [number, number];
  radius: number;
  clockwise: boolean;
  construction?: boolean;
};

/** Coincident endpoints alone cannot distinguish a full ellipse from an empty trim. */
export type IREllipseSegment = {
  kind: 'ellipse';
  name: string;
  center: [number, number];
  radiusX: number;
  radiusY: number;
  from: [number, number];
  to: [number, number];
  startAngle: number;
  endAngle: number;
  clockwise: boolean;
  full: boolean;
  construction?: boolean;
};

/**
 * Compact rectangles do not store four explicit profile segments, while
 * placement and revolve code need the same directed-line anchor contract used
 * by path sketches. Translating through `sketchAt` keeps the returned midpoint
 * in the evaluated sketch's local coordinate system.
 */
export function findPlantLineSegment(prim: IRPrimitive): IRLineSegment | null {
  if (prim.kind === 'profile') {
    return (
      prim.segments.find(
        (seg): seg is IRLineSegment =>
          seg.kind === 'line' && seg.plant === true,
      ) ?? null
    );
  }
  if (prim.kind === 'rect') return plantedRectangleSide(prim);
  if (prim.kind === 'sketchAlias') return findPlantLineSegment(prim.primitive);
  if (prim.kind !== 'sketchAt') return null;
  const segment = findPlantLineSegment(prim.primitive);
  return segment ? translatePlantLine(segment, prim.x, prim.y) : null;
}

/** Counterclockwise ordering keeps the planted normal consistent with path sketches. */
function plantedRectangleSide(prim: IRRectPrimitive): IRLineSegment | null {
  if (!prim.plant) return null;
  const [from, to] = rectangleSideEndpoints(
    prim.width,
    prim.height,
    prim.plant,
  );
  return {
    kind: 'line',
    name: prim.sideNames?.[prim.plant] ?? prim.plant,
    from,
    to,
    plant: true,
  };
}

/** Nested placements must leave the original profile coordinates intact. */
function translatePlantLine(
  segment: IRLineSegment,
  x: number,
  y: number,
): IRLineSegment {
  return {
    ...segment,
    from: [segment.from[0] + x, segment.from[1] + y],
    to: [segment.to[0] + x, segment.to[1] + y],
  };
}
