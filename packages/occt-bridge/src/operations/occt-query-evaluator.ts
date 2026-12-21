import type {
  IRAssert,
  IRAssertExpr,
  IRProgram,
  ValidationResult,
} from '@bushscad/ir';
import { readShapeBounds } from '../drawing/drawing-projection.js';
import type { OC } from '../bridge/bridge-types.js';

type ArithmeticOp = Extract<IRAssertExpr, { kind: 'binary' }>['op'];

const COMPARISONS: Record<
  IRAssert['op'],
  (left: number, right: number) => boolean
> = {
  '>=': (left, right) => left >= right,
  '<=': (left, right) => left <= right,
  '>': (left, right) => left > right,
  '<': (left, right) => left < right,
  '==': (left, right) => left === right,
  '!=': (left, right) => left !== right,
};

/** A missing measurement or undefined quotient makes the result unknown. */
function arithmetic(
  op: ArithmeticOp,
  left: number | null,
  right: number | null,
): number | null {
  if (left === null || right === null) return null;
  switch (op) {
    case '+':
      return left + right;
    case '-':
      return left - right;
    case '*':
      return left * right;
    case '/':
      return right === 0 ? null : left / right;
    default:
      return null;
  }
}

/** The build owns the shapes and keeps them alive through validation. */
export class OcctQueryEvaluator {
  constructor(private readonly oc: OC) {}

  /** Keep validation order aligned with the authored assertions, including warnings. */
  validateAssertions(
    program: IRProgram,
    shapeMap: Map<string, OC>,
  ): ValidationResult[] {
    const results: ValidationResult[] = [];
    for (const op of program.ops) {
      if (op.kind !== 'assert') continue;
      const left = this.evalIRAssertExpr(op.left, shapeMap);
      const right = this.evalIRAssertExpr(op.right, shapeMap);
      // Failure requires a known comparison. A missing measurement cannot disprove the assertion.
      const passed =
        left === null ||
        right === null ||
        (COMPARISONS[op.op]?.(left, right) ?? false);
      results.push({
        passed,
        severity: op.severity,
        message:
          op.message ??
          (op.severity === 'warning'
            ? 'Assertion warning'
            : 'Assertion failed'),
        span: op.span,
      });
    }
    return results;
  }

  /** Visit both operands in source order, even if a measurement fails.
   * Postorder evaluation preserves grouping without consuming the call stack. */
  private evalIRAssertExpr(
    root: IRAssertExpr,
    shapeMap: Map<string, OC>,
  ): number | null {
    if (root.kind !== 'binary') return this.measure(root, shapeMap);
    const pending: (IRAssertExpr | ArithmeticOp)[] = [root];
    const values: (number | null)[] = [];
    while (pending.length > 0) {
      const expr = pending.pop()!;
      if (typeof expr === 'string') {
        const right = values.pop() ?? null;
        const left = values.pop() ?? null;
        values.push(arithmetic(expr, left, right));
      } else if (expr.kind === 'binary') {
        pending.push(expr.op, expr.right, expr.left);
      } else {
        values.push(this.measure(expr, shapeMap));
      }
    }
    return values[0];
  }

  /** Native query failures leave just that measurement unknown. */
  private measure(
    expr: Exclude<IRAssertExpr, { kind: 'binary' }>,
    shapeMap: Map<string, OC>,
  ): number | null {
    if (expr.kind === 'literal') return expr.value;
    const { fn, args } = expr;
    try {
      if (fn === 'distance' || fn === 'clearance') {
        // Pair queries require two exact names. Only single measurements allow a face suffix.
        if (args.length < 2) return null;
        const first = shapeMap.get(args[0]);
        const second = shapeMap.get(args[1]);
        return first && second ? this.distance(first, second) : null;
      }
      const shape = resolveQueryShape(args, shapeMap);
      return shape ? this.measureShape(fn, shape) : null;
    } catch {
      return null;
    }
  }

  /** Scalar queries use the volume of the enclosing box for bounding_box.
   * The solid itself can occupy only a fraction of that volume. */
  private measureShape(fn: string, shape: OC): number | null {
    switch (fn) {
      case 'bounding_box': {
        const b = readShapeBounds(this.oc, shape);
        return (b.xMax - b.xMin) * (b.yMax - b.yMin) * (b.zMax - b.zMin);
      }
      case 'volume':
      case 'face_area':
        return this.mass(fn, shape);
      case 'wall_thickness':
        return this.wallThickness(shape);
      default:
        return null;
    }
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
  private wallThickness(shape: OC): number | null {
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
      return this.minimumSeparatedFaceDistance(faces);
    } finally {
      explorer.delete();
      for (const face of faces) face.delete();
    }
  }

  /** Touching faces share edges. Ignore separations at or below 0.0001 mm
   * and keep checking the other pairs if one solve fails. */
  private minimumSeparatedFaceDistance(faces: OC[]): number | null {
    let minimum = Infinity;
    for (let i = 0; i < faces.length; i++) {
      for (let j = i + 1; j < faces.length; j++) {
        const value = this.distance(faces[i], faces[j]);
        if (value !== null && value > 1e-4 && value < minimum) minimum = value;
      }
    }
    return minimum === Infinity ? null : minimum;
  }
}

/** Prefer a fully qualified shape before looking for its owning solid. */
function resolveQueryShape(
  args: string[],
  shapeMap: Map<string, OC>,
): OC | null {
  if (args.length === 0) return null;
  const name = args[0];
  if (shapeMap.has(name)) return shapeMap.get(name);
  const dot = name.indexOf('.');
  return dot < 0 ? null : (shapeMap.get(name.slice(0, dot)) ?? null);
}
