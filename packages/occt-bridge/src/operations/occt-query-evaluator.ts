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
      switch (fn) {
        case 'distance':
        case 'clearance':
          return this.evalDistanceQuery(args, shapeMap);
        case 'bounding_box':
          return this.evalBoundingBoxQuery(args, shapeMap);
        case 'volume':
          return this.evalVolumeQuery(args, shapeMap);
        case 'wall_thickness':
          return this.evalWallThicknessQuery(args, shapeMap);
        case 'face_area':
          return this.evalFaceAreaQuery(args, shapeMap);
        default:
          return null;
      }
    } catch {
      return null;
    }
  }

  /**
   * Evaluates distance query for the current OpenCascade build.
   */
  private evalDistanceQuery(
    args: string[],
    shapeMap: Map<string, OC>,
  ): number | null {
    if (args.length < 2) return null;
    const shapeA = shapeMap.get(args[0]);
    const shapeB = shapeMap.get(args[1]);
    if (!shapeA || !shapeB) return null;
    const oc = this.oc;
    const dist = new oc.BRepExtrema_DistShapeShape_2(
      shapeA,
      shapeB,
      oc.Extrema_ExtFlag.Extrema_ExtFlag_MIN,
      oc.Extrema_ExtAlgo.Extrema_ExtAlgo_Grad,
    );
    if (!dist.IsDone()) return null;
    const result = dist.Value();
    dist.delete();
    return result;
  }

  /**
   * Evaluates bounding box query for the current OpenCascade build.
   */
  private evalBoundingBoxQuery(
    args: string[],
    shapeMap: Map<string, OC>,
  ): number | null {
    const shape = this.resolveSingleArgShape(args, shapeMap);
    if (!shape) return null;
    const b = readShapeBounds(this.oc, shape);
    return (b.xMax - b.xMin) * (b.yMax - b.yMin) * (b.zMax - b.zMin);
  }

  /**
   * Evaluates volume query for the current OpenCascade build.
   */
  private evalVolumeQuery(
    args: string[],
    shapeMap: Map<string, OC>,
  ): number | null {
    return this.evalMassQuery(args, shapeMap, (shape, props) =>
      this.oc.BRepGProp.VolumeProperties_1(shape, props, 1e-3, false, false),
    );
  }

  /**
   * Evaluates wall thickness query for the current OpenCascade build.
   */
  private evalWallThicknessQuery(
    args: string[],
    shapeMap: Map<string, OC>,
  ): number | null {
    const shape = this.resolveSingleArgShape(args, shapeMap);
    return shape ? this.computeWallThickness(shape) : null;
  }

  /**
   * Evaluates face area query for the current OpenCascade build.
   */
  private evalFaceAreaQuery(
    args: string[],
    shapeMap: Map<string, OC>,
  ): number | null {
    return this.evalMassQuery(args, shapeMap, (shape, props) =>
      this.oc.BRepGProp.SurfaceProperties_1(shape, props, 1e-3, false),
    );
  }

  /**
   * Evaluates mass query for the current OpenCascade build.
   */
  private evalMassQuery(
    args: string[],
    shapeMap: Map<string, OC>,
    fill: (shape: OC, props: OC) => void,
  ): number | null {
    const shape = this.resolveSingleArgShape(args, shapeMap);
    if (!shape) return null;
    return this.gpropMass((props) => fill(shape, props));
  }

  /** Resolves the shape named by the first query argument, if present. */
  private resolveSingleArgShape(
    args: string[],
    shapeMap: Map<string, OC>,
  ): OC | null {
    if (args.length < 1) return null;
    return this.resolveArgShape(args[0], shapeMap);
  }

  /** Computes a GProp mass-based metric (volume or surface area) for a shape. */
  private gpropMass(fill: (props: OC) => void): number {
    const props = new this.oc.GProp_GProps_1();
    fill(props);
    const mass = props.Mass();
    props.delete();
    return mass;
  }

  /**
   * Resolves arg shape for the current OpenCascade build.
   */
  private resolveArgShape(arg: string, shapeMap: Map<string, OC>): OC | null {
    // Try direct lookup first (part name), then strip face suffix (obj.face → obj)
    if (shapeMap.has(arg)) return shapeMap.get(arg);
    const rootName = arg.split('.')[0];
    return shapeMap.get(rootName) ?? null;
  }

  /**
   * Computes wall thickness for the current OpenCascade build.
   */
  private computeWallThickness(shape: OC): number | null {
    const faces = this.shapeFaces(shape);
    if (faces.length < 2) return null;
    const minDist = this.minimumSeparatedFaceDistance(faces);
    return minDist === Infinity ? null : minDist;
  }

  /**
   * Returns shape data for faces using the supplied shape and operation state.
   */
  private shapeFaces(shape: OC): OC[] {
    const faces: OC[] = [];
    const explorer = new this.oc.TopExp_Explorer_2(
      shape,
      this.oc.TopAbs_ShapeEnum.TopAbs_FACE,
      this.oc.TopAbs_ShapeEnum.TopAbs_SHAPE,
    );
    while (explorer.More()) {
      faces.push(explorer.Current());
      explorer.Next();
    }
    explorer.delete();
    return faces;
  }

  /**
   * Coordinates minimum separated face distance as part of the OpenCascade build pipeline.
   */
  private minimumSeparatedFaceDistance(faces: OC[]): number {
    let minDist = Infinity;
    for (let i = 0; i < faces.length; i++) {
      for (let j = i + 1; j < faces.length; j++) {
        minDist = this.updateMinimumFaceDistance(minDist, faces[i], faces[j]);
      }
    }
    return minDist;
  }

  /**
   * Updates minimum face distance for the current OpenCascade build.
   */
  private updateMinimumFaceDistance(
    minDist: number,
    faceA: OC,
    faceB: OC,
  ): number {
    try {
      const dist = new this.oc.BRepExtrema_DistShapeShape_2(
        faceA,
        faceB,
        this.oc.Extrema_ExtFlag.Extrema_ExtFlag_MIN,
        this.oc.Extrema_ExtAlgo.Extrema_ExtAlgo_Grad,
      );
      const value = dist.IsDone() ? dist.Value() : null;
      dist.delete();
      return value !== null && value > 1e-4 && value < minDist
        ? value
        : minDist;
    } catch {
      return minDist;
    }
  }
}
