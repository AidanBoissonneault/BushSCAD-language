import type {
  ConstraintDecl,
  PathSketchPrimitive,
  SketchDimensionDecl,
} from '@bushscad/ir';
import { addError } from '../core/errors.js';
import { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';
import { resolveExpr } from '../references/expressions.js';
import { reportDimensionCycles } from './dimension-cycles.js';
import { resolveSketchPoint } from './resolve-points.js';

type Annotation = ConstraintDecl | SketchDimensionDecl;

/** Driving expressions see all named dimensions, regardless of order.
 * Label coordinates resolve in the enclosing scope, outside those bindings. */
export function resolveSketchAnnotations(
  path: PathSketchPrimitive,
  segments: ReadonlySet<string>,
  scope: Scope,
  state: State,
): void {
  if (!path.constraints.length && !path.dimensions.length) return;
  const names = new Set<string>();
  collectNames(path.constraints, names, scope, state);
  collectNames(path.dimensions, names, scope, state);
  const local = names.size ? new Scope(scope) : scope;
  for (const name of names) local.define(name, 'binding');

  for (const constraint of path.constraints) {
    validateTargets(constraint, segments, state);
    if (constraint.constraint === 'midpoint')
      validateMidpoint(constraint, segments, state);
    else validateAxisAlignment(constraint, segments, state);
    if (constraint.value) resolveExpr(constraint.value, local, state);
    if (constraint.label) resolveSketchPoint(constraint.label, scope, state);
  }
  for (const dimension of path.dimensions) {
    validateTargets(dimension, segments, state);
    resolveSketchPoint(dimension.label, scope, state);
  }
  if (names.size) reportDimensionCycles(path.constraints, names, state);
}

/** A misspelled endpoint must not become valid merely because its suffix
 * looks like a point. Test the owner without building two keys per segment. */
function isEndpoint(name: string, segments: ReadonlySet<string>): boolean {
  if (name.endsWith('.start')) return segments.has(name.slice(0, -6));
  return name.endsWith('.end') && segments.has(name.slice(0, -4));
}

function isKnownTarget(name: string, segments: ReadonlySet<string>): boolean {
  return (
    segments.has(name) ||
    name === 'origin' ||
    name === 'origin.x_axis' ||
    name === 'origin.y_axis' ||
    isEndpoint(name, segments)
  );
}

/** Report both unknown names before checking the constraint's point or segment roles. */
function validateTargets(
  { kind, target, ref, span }: Annotation,
  segments: ReadonlySet<string>,
  state: State,
): void {
  const label = kind === 'constraint' ? 'Constraint' : 'Dimension';
  if (!isKnownTarget(target, segments))
    addError(state, `${label} target '${target}' not found in path`, span);
  if (ref && !isKnownTarget(ref, segments))
    addError(state, `${label} reference '${ref}' not found in path`, span);
}

/** Unary alignment orients one segment. A point pair can include the
 * origin but neither axis is itself a point. */
function validateAxisAlignment(
  { constraint, target, ref, span }: ConstraintDecl,
  segments: ReadonlySet<string>,
  state: State,
): void {
  if (constraint !== 'horizontal' && constraint !== 'vertical') return;
  const label = constraint === 'horizontal' ? 'Horizontal' : 'Vertical';
  if (!ref) {
    if (!segments.has(target))
      addError(
        state,
        `${label} constraint target must be a segment when no reference is provided`,
        span,
      );
    return;
  }
  if (!isAlignmentPoint(target, segments))
    addError(
      state,
      `${label} point-pair target must be a named point or segment endpoint`,
      span,
    );
  if (!isAlignmentPoint(ref, segments))
    addError(
      state,
      `${label} point-pair reference must be a named point or segment endpoint`,
      span,
    );
}

function isAlignmentPoint(
  name: string,
  segments: ReadonlySet<string>,
): boolean {
  return name === 'origin' || isEndpoint(name, segments);
}

/** Midpoint constrains a segment endpoint to another segment, excluding the origin. */
function validateMidpoint(
  { target, ref, span }: ConstraintDecl,
  segments: ReadonlySet<string>,
  state: State,
): void {
  if (!isEndpoint(target, segments)) {
    addError(
      state,
      'Midpoint constraint target must be a named point or segment endpoint',
      span,
    );
  }
  if (!ref || !segments.has(ref))
    addError(state, 'Midpoint constraint reference must be a segment', span);
}

/** Driving and display dimensions share one namespace. An invalid declaration
 * must not hide an enclosing variable or claim the name from a later one. */
function collectNames(
  annotations: readonly Annotation[],
  names: Set<string>,
  scope: Scope,
  state: State,
): void {
  for (const annotation of annotations) {
    const { name, span } = annotation;
    if (!name) continue;
    if (annotation.kind === 'constraint' && !isDimensional(annotation)) {
      addError(
        state,
        'Only dimensional constraints can have a scalar name',
        span,
      );
    } else if (names.has(name)) {
      addError(state, `Duplicate sketch dimension name '${name}'`, span);
    } else if (scope.lookup(name) !== null) {
      addError(
        state,
        `Sketch dimension name '${name}' conflicts with a visible binding`,
        span,
      );
    } else {
      names.add(name);
    }
  }
}

function isDimensional(constraint: ConstraintDecl): boolean {
  return ['length', 'distance', 'angle', 'radius', 'diameter'].includes(
    constraint.constraint,
  );
}
