import type { Expr, SketchDecl } from '@bushscad/ir';
import { addError } from '../core/errors.js';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';
import { resolveExpr } from '../references/expressions.js';
import { resolvePathSketch } from './resolve-path-sketch.js';
import { resolveSketchPoint } from './resolve-points.js';
import { validateBooleanComponentAliases } from './sketch-component-aliases.js';
import { inheritSketchSegmentNames } from './sketch-reference-segments.js';

type Primitive = SketchDecl['primitive'];

/** Visit operands in diagnostic order. Nested sketches re-enter the declaration
 * resolver so their dimensions, segment names and placement are processed too. */
export function resolveSketchPrimitive(
  stmt: SketchDecl,
  scope: Scope,
  state: State,
  resolveNested: (primitive: Primitive) => void,
): void {
  const p = stmt.primitive;
  switch (p.kind) {
    case 'sketchBoolean':
      validateBooleanComponentAliases(p, state);
      resolveNested(p.left);
      return resolveNested(p.right);
    case 'sketchAlias':
    case 'sketchConstruction':
      return resolveNested(p.primitive);
    case 'sketchAt':
      resolveNested(p.primitive);
      return resolveSketchPoint([p.x, p.y], scope, state);
    case 'sketchFillet':
    case 'sketchOffset':
      resolveNested(p.primitive);
      return resolveExpr(
        p.kind === 'sketchFillet' ? p.radius : p.distance,
        scope,
        state,
      );
    case 'sketchRef':
      if (scope.lookup(p.name) !== 'sketch') {
        addError(
          state,
          `Undefined sketch '${p.name}' in sketch expression`,
          p.span,
        );
        return;
      }
      return inheritSketchSegmentNames(stmt.name, p.name, state);
    case 'pathSketch':
      return resolvePathSketch(p, stmt.name, scope, state);
    case 'splineSketch':
    case 'polygon':
      for (const point of p.points) resolveSketchPoint(point, scope, state);
      return;
    case 'wrapSketch':
      resolveExpr(p.points, scope, state);
      for (const option of p.options) resolveExpr(option.value, scope, state);
      return;
    case 'unsupportedSketch':
      return; // The evaluator owns unsupported syntax diagnostics.
    default:
      for (const expr of dimensions(p)) {
        if (expr) resolveExpr(expr, scope, state);
      }
  }
}

/** Collect scalar inputs in source order, keeping optional dimensions in place. */
function dimensions(
  p: Extract<
    Primitive,
    {
      kind:
        | 'rect'
        | 'roundrect'
        | 'ellipse'
        | 'triangle'
        | 'circle'
        | 'word'
        | 'inset';
    }
  >,
): (Expr | undefined | null)[] {
  switch (p.kind) {
    case 'rect':
      return [p.width, p.height, p.cornerRadius];
    case 'roundrect':
      return [p.width, p.height, p.radius];
    case 'ellipse':
      return [p.width, p.height];
    case 'triangle':
      return [p.base, p.height];
    case 'circle':
      return [p.diameter];
    case 'word':
      return [p.text, p.size, p.font];
    case 'inset':
      return [p.all, p.x, p.y, p.top, p.bottom, p.sides];
  }
}
