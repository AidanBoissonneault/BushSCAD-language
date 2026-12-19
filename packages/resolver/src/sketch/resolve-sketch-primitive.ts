import type { Expr, SketchPrimitive } from '@bushscad/ir';
import { addError } from '../core/errors.js';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';
import { resolveExpr } from '../references/expressions.js';
import { resolvePathSketch } from './resolve-path-sketch.js';
import { resolveSketchPoint } from './resolve-points.js';
import { inheritSketchSegmentNames } from './sketch-reference-segments.js';

export type CompoundSketch = Extract<
  SketchPrimitive,
  { primitive: SketchPrimitive } | { kind: 'sketchBoolean' }
>;

/** Modifier arguments follow the child profile in diagnostic order. */
export function resolveSketchModifier(
  p: CompoundSketch,
  scope: Scope,
  state: State,
): void {
  switch (p.kind) {
    case 'sketchAt':
      resolveExpr(p.x, scope, state);
      return resolveExpr(p.y, scope, state);
    case 'sketchFillet':
      return resolveExpr(p.radius, scope, state);
    case 'sketchOffset':
      return resolveExpr(p.distance, scope, state);
  }
}

/** A referenced profile inherits names without exposing its own binding.
 * Path primitives validate their own local names before registration. */
export function resolveSketchPrimitive(
  p: Exclude<SketchPrimitive, CompoundSketch>,
  name: string,
  scope: Scope,
  state: State,
): void {
  switch (p.kind) {
    case 'sketchRef':
      if (scope.lookup(p.name) !== 'sketch') {
        addError(
          state,
          `Undefined sketch '${p.name}' in sketch expression`,
          p.span,
        );
        return;
      }
      return inheritSketchSegmentNames(name, p.name, state);
    case 'pathSketch':
      return resolvePathSketch(p, name, scope, state);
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
    SketchPrimitive,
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
