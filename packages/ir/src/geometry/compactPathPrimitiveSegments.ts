import type {
  PathItem,
  RectSide,
  RectSideNames,
} from '../ast/sketchPrimitives.js';
import type {
  IREllipsePrimitive,
  IRProfileSegment,
  IRRectPrimitive,
} from '../sketch/sketchIr.js';
import { ellipsePoint } from './ellipseGeometry.js';
import { rectangleSideEndpoints } from '../sketch/rectangleSides.js';
import { uniqueNameWithSuffix } from '../shared/uniqueNames.js';

const RECTANGLE_SIDES: RectSide[] = ['bottom', 'right', 'top', 'left'];

export type CompactPathPrimitiveNaming =
  | { kind: 'rect'; sideNames?: RectSideNames }
  | { kind: 'circle' }
  | { kind: 'ellipse' }
  | { kind: 'sketchAt'; primitive: CompactPathPrimitiveNaming };

export type EvaluatedCompactPathPrimitive =
  | IRRectPrimitive
  | { kind: 'circle'; diameter: number }
  | IREllipsePrimitive
  | {
      kind: 'sketchAt';
      primitive: EvaluatedCompactPathPrimitive;
      x: number;
      y: number;
    };

/** Resolver and editor need stable edge names before dimensions are available. */
export function compactPathPrimitiveSegmentBases(
  primitive: CompactPathPrimitiveNaming,
  shapeIndex: number,
): string[] {
  let base = primitive;
  while (base.kind === 'sketchAt') base = base.primitive;
  if (base.kind === 'circle') {
    const prefix = `circle_${shapeIndex}`;
    return [
      `${prefix}_q1`,
      `${prefix}_q2`,
      `${prefix}_q3`,
      `${prefix}_q4`,
      `${prefix}_radius`,
    ];
  }
  if (base.kind === 'ellipse') return [`ellipse_${shapeIndex}`];
  return RECTANGLE_SIDES.map(
    (side) =>
      base.sideNames?.[side] ??
      (shapeIndex === 1 ? side : `rect_${shapeIndex}_${side}`),
  );
}

/** Allocate in source order so anonymous segments and explicit names share collision suffixes. */
export function compactPathItemSegmentNames(items: PathItem[]): string[][] {
  const used = new Set<string>();
  let generatedCount = 0;
  let shapeIndex = 0;
  return items.map((item) => {
    const bases =
      item.kind === 'segment'
        ? [item.name ?? `segment_${++generatedCount}`]
        : compactPathPrimitiveSegmentBases(item.primitive, ++shapeIndex);
    return bases.map((base) => {
      const name = uniqueNameWithSuffix(base, used);
      used.add(name);
      return name;
    });
  });
}

/** Keep construction lines alongside profile edges so reimport can recover editable groups. */
export function compactPathPrimitiveSegments(
  primitive: EvaluatedCompactPathPrimitive,
  shapeIndex: number,
  nameFor: (base: string) => string = (base) => base,
): IRProfileSegment[] | null {
  const { primitive: base, x, y } = evaluatedBaseAndOffset(primitive);
  if (base.kind === 'rect' && (base.cornerRadius ?? 0) !== 0) return null;
  const names = compactPathPrimitiveSegmentBases(base, shapeIndex);
  if (base.kind === 'ellipse')
    return [ellipseSegment(base, nameFor(names[0]), x, y)];
  const segments =
    base.kind === 'rect'
      ? rectangleSegments(base, names, x, y)
      : circleSegments(base.diameter, names, x, y);
  for (const segment of segments) segment.name = nameFor(segment.name);
  return segments;
}

function ellipseSegment(
  primitive: IREllipsePrimitive,
  name: string,
  x: number,
  y: number,
): IRProfileSegment {
  const center: [number, number] = [x, y];
  const radiusX = primitive.width / 2;
  const radiusY = primitive.height / 2;
  const seam = ellipsePoint(center, radiusX, radiusY, 0);
  return {
    kind: 'ellipse',
    name,
    center,
    radiusX,
    radiusY,
    from: seam,
    to: seam,
    startAngle: 0,
    endAngle: Math.PI * 2,
    clockwise: false,
    full: true,
  };
}

function rectangleSegments(
  primitive: IRRectPrimitive,
  names: string[],
  x: number,
  y: number,
): IRProfileSegment[] {
  return RECTANGLE_SIDES.map((side, index) => {
    const [from, to] = rectangleSideEndpoints(
      primitive.width,
      primitive.height,
      side,
    );
    return {
      kind: 'line',
      name: names[index],
      from: translate(from, x, y),
      to: translate(to, x, y),
      plant: primitive.plant === side || undefined,
    };
  });
}

/** Four quadrants and a construction radius preserve the editable circle handles. */
function circleSegments(
  diameter: number,
  names: string[],
  x: number,
  y: number,
): IRProfileSegment[] {
  const radius = diameter / 2;
  const center: [number, number] = [x, y];
  const points: [number, number][] = [
    [x + radius, y],
    [x, y + radius],
    [x - radius, y],
    [x, y - radius],
  ];
  const arcs: IRProfileSegment[] = points.map((from, index) => ({
    kind: 'arc',
    name: names[index],
    from,
    to: points[(index + 1) % points.length],
    radius,
    clockwise: false,
  }));
  arcs.push({
    kind: 'line',
    name: names[4],
    from: center,
    to: points[0],
    construction: true,
  });
  return arcs;
}

/** Add offsets inside out to preserve rounding for nested placements. */
function evaluatedBaseAndOffset(primitive: EvaluatedCompactPathPrimitive): {
  primitive:
    IRRectPrimitive | { kind: 'circle'; diameter: number } | IREllipsePrimitive;
  x: number;
  y: number;
} {
  if (primitive.kind !== 'sketchAt') return { primitive, x: 0, y: 0 };
  const nested = evaluatedBaseAndOffset(primitive.primitive);
  return {
    primitive: nested.primitive,
    x: nested.x + primitive.x,
    y: nested.y + primitive.y,
  };
}

function translate(
  point: [number, number],
  x: number,
  y: number,
): [number, number] {
  return [point[0] + x, point[1] + y];
}
