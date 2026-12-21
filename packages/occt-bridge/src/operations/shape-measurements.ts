import type { IRAssertExpr } from '@bushscad/ir';
import type { OC } from '../bridge/bridge-types.js';
import { readShapeBounds } from '../core/shape-bounds.js';

type Measurements = {
  volume?: number;
  face_area?: number;
  bounding_box?: number;
  wall_thickness?: number;
  distances?: Map<unknown, number>;
};

/**
 * The builder keeps shapes fixed during one validation pass. Key measurements
 * by handle so aliases share a result, and discard the map before the next build.
 */
export class ShapeMeasurements {
  private readonly measured = new Map<unknown, Measurements>();

  constructor(
    private readonly oc: OC,
    private readonly shapes: ReadonlyMap<string, OC>,
  ) {}

  /** Native failures leave one measurement unknown. Later queries may retry it. */
  value(expr: Exclude<IRAssertExpr, { kind: 'binary' }>): number | null {
    if (expr.kind === 'literal') return expr.value;
    const { fn, args } = expr;
    try {
      if (fn === 'distance' || fn === 'clearance')
        return this.pairDistance(args);
      const shape = resolveQueryShape(args, this.shapes);
      return shape ? this.measureShape(fn, shape) : null;
    } catch {
      return null;
    }
  }

  private measurements(shape: OC): Measurements {
    let values = this.measured.get(shape);
    if (!values) {
      values = {};
      this.measured.set(shape, values);
    }
    return values;
  }

  /** Both names must match exactly. Preserve operand order for native solves,
   * and keep temporary wall faces out of this build-wide map. */
  private pairDistance(args: string[]): number | null {
    if (args.length < 2) return null;
    const first = this.shapes.get(args[0]);
    const second = this.shapes.get(args[1]);
    if (!first || !second) return null;
    const values = this.measurements(first);
    const distances = (values.distances ??= new Map<unknown, number>());
    const stored = distances.get(second);
    if (stored !== undefined) return stored;
    const value = this.distance(first, second);
    if (value !== null) distances.set(second, value);
    return value;
  }

  /** The enclosing box and the solid can have different volumes. */
  private measureShape(fn: string, shape: OC): number | null {
    const values = this.measurements(shape);
    switch (fn) {
      case 'bounding_box':
        return (values.bounding_box ??= this.boxVolume(shape));
      case 'volume':
      case 'face_area':
        return (values[fn] ??= this.mass(fn, shape));
      case 'wall_thickness':
        return values.wall_thickness ?? this.wallThickness(shape, values);
      default:
        return null;
    }
  }

  private boxVolume(shape: OC): number {
    const b = readShapeBounds(this.oc, shape);
    return (b.xMax - b.xMin) * (b.yMax - b.yMin) * (b.zMax - b.zMin);
  }

  /** GProp reports either volume or area as mass. Keep the same integration
   * tolerance for both and release the accumulator even if integration fails. */
  private mass(fn: 'volume' | 'face_area', shape: OC): number {
    const props = new this.oc.GProp_GProps_1();
    try {
      if (fn === 'volume')
        this.oc.BRepGProp.VolumeProperties_1(shape, props, 1e-3, false, false);
      else this.oc.BRepGProp.SurfaceProperties_1(shape, props, 1e-3, false);
      return props.Mass();
    } finally {
      props.delete();
    }
  }

  /** An unfinished solve has no distance. Its native workspace still needs releasing. */
  private distance(first: OC, second: OC): number | null {
    const oc = this.oc;
    let dist: OC;
    try {
      dist = new oc.BRepExtrema_DistShapeShape_2(
        first,
        second,
        oc.Extrema_ExtFlag.Extrema_ExtFlag_MIN,
        oc.Extrema_ExtAlgo.Extrema_ExtAlgo_Grad,
      );
      return dist.IsDone() ? dist.Value() : null;
    } catch {
      return null;
    } finally {
      dist?.delete();
    }
  }

  /** Current() returns owned shape handles. Retain them through the pair scan
   * and release even a partially collected set if the explorer fails. */
  private wallThickness(shape: OC, values: Measurements): number | null {
    const faces: OC[] = [];
    const explorer = new this.oc.TopExp_Explorer_2(
      shape,
      this.oc.TopAbs_ShapeEnum.TopAbs_FACE,
      this.oc.TopAbs_ShapeEnum.TopAbs_SHAPE,
    );
    try {
      while (explorer.More()) {
        faces.push(explorer.Current());
        explorer.Next();
      }
      const { distance, complete } = this.minimumSeparatedFaceDistance(faces);
      // A partial scan can answer this assertion but must not prevent a retry.
      if (complete && distance !== null) values.wall_thickness = distance;
      return distance;
    } finally {
      explorer.delete();
      for (const face of faces) face.delete();
    }
  }

  /** Touching faces share edges. Ignore separations at or below 0.0001 mm
   * and keep checking the other pairs if one solve fails. */
  private minimumSeparatedFaceDistance(faces: OC[]) {
    let complete = true;
    let minimum = Infinity;
    for (let i = 0; i < faces.length; i++) {
      for (let j = i + 1; j < faces.length; j++) {
        const value = this.distance(faces[i], faces[j]);
        if (value === null) complete = false;
        else if (value > 1e-4) minimum = Math.min(value, minimum);
      }
    }
    return { distance: minimum === Infinity ? null : minimum, complete };
  }
}

/** Prefer a fully qualified shape before looking for its owning solid. */
function resolveQueryShape(
  args: string[],
  shapeMap: ReadonlyMap<string, OC>,
): OC | null {
  if (args.length === 0) return null;
  const name = args[0];
  if (shapeMap.has(name)) return shapeMap.get(name);
  const dot = name.indexOf('.');
  return dot < 0 ? null : (shapeMap.get(name.slice(0, dot)) ?? null);
}
