import type {
  CompactSketchDimensionDecl,
  CompactDimensionPrimitive,
  CompactSketchParameter,
  Expr,
  RectSide,
  SketchPrimitive,
} from '@bushscad/ir';
import {
  compactDimensionPrimitiveOwnsReference,
  compactDimensionPrimitives,
} from '@bushscad/ir';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';
import { addError } from '../core/errors.js';
import { resolveExpr } from '../references/expressions.js';

type Rectangle = Extract<
  CompactDimensionPrimitive,
  { kind: 'rect' | 'roundrect' }
>;

const sides: readonly RectSide[] = ['bottom', 'right', 'top', 'left'];

/** A plain primitive has no binding work. Only placements, Booleans and
 * mixed paths can carry assignments on behalf of a nested owner. Returning
 * false lets those children skip a scan already known to be empty. */
export function resolveCompactSketchDimensions(
  primitive: SketchPrimitive,
  scope: Scope,
  state: State,
): boolean {
  if (
    primitive.kind === 'sketchAt' ||
    primitive.kind === 'sketchBoolean' ||
    primitive.kind === 'pathSketch'
  ) {
    let active = false;
    for (const owner of compactDimensionPrimitives(primitive)) {
      if (!owner.dimensionPlaceholders && !owner.compactDimensions?.length)
        continue;
      resolvePrimitiveDimensions(owner, scope, state);
      active = true;
    }
    return active;
  } else if (
    'dimensionPlaceholders' in primitive ||
    'compactDimensions' in primitive
  ) {
    resolvePrimitiveDimensions(primitive, scope, state);
  }
  return false;
}

/** A placeholder transfers its assignment to the primitive. Ordinary
 * measurements still resolve in place, including any exterior offset. */
function resolvePrimitiveDimensions(
  primitive: CompactDimensionPrimitive,
  scope: Scope,
  state: State,
): void {
  const { dimensionPlaceholders: placeholders, compactDimensions: dimensions } =
    primitive;
  if (!placeholders && !dimensions?.length) return;
  const bound = placeholders ? new Set<CompactSketchParameter>() : undefined;
  if (dimensions) {
    for (const dimension of dimensions) {
      resolvePrimitiveDimension(primitive, dimension, bound, scope, state);
    }
  }
  if (bound) validateBoundPlaceholders(primitive, bound, state);
}

/** A second assignment must not overwrite the original bound expression
 * or introduce additional errors from its discarded value. */
function resolvePrimitiveDimension(
  primitive: CompactDimensionPrimitive,
  dimension: CompactSketchDimensionDecl,
  bound: Set<CompactSketchParameter> | undefined,
  scope: Scope,
  state: State,
): void {
  validateReference(primitive, dimension.target, dimension, state);
  if (dimension.ref)
    validateReference(primitive, dimension.ref, dimension, state);
  if (dimension.offset) resolveExpr(dimension.offset, scope, state);
  const parameter = bound && dimensionParameter(primitive, dimension);
  if (!bound || !parameter || !primitive.dimensionPlaceholders?.[parameter]) {
    resolveExpr(dimension.value, scope, state);
    return;
  }
  if (bound.has(parameter)) {
    addError(
      state,
      `Compact primitive parameter '${parameter}' has more than one dimension assignment`,
      dimension.span,
    );
    return;
  }
  assignParameter(primitive, parameter, dimension.value);
  dimension.parameter = parameter;
  bound.add(parameter);
}

/** Report missing assignments at the original underscores, in source order. */
function validateBoundPlaceholders(
  primitive: CompactDimensionPrimitive,
  bound: Set<CompactSketchParameter>,
  state: State,
): void {
  const placeholders = primitive.dimensionPlaceholders!;
  for (const parameter of Object.keys(
    placeholders,
  ) as CompactSketchParameter[]) {
    if (!bound.has(parameter)) {
      addError(
        state,
        `Compact primitive '_' for '${parameter}' requires a following @ dimension assignment`,
        placeholders[parameter]!,
      );
    }
  }
}

/** A circle's radius can be displayed but only a diameter can fill its slot. */
function dimensionParameter(
  primitive: CompactDimensionPrimitive,
  { target, ref }: CompactSketchDimensionDecl,
): CompactSketchParameter | undefined {
  if (primitive.kind === 'circle') {
    return !ref && target === 'diameter' ? 'diameter' : undefined;
  }
  if (primitive.kind === 'ellipse') {
    return !ref && (target === 'width' || target === 'height')
      ? target
      : undefined;
  }
  return rectangleParameter(primitive, target, ref);
}

/** A single side measures its own length. Two opposite sides measure
 * the gap between them, which uses the other axis. */
function rectangleParameter(
  primitive: Rectangle,
  target: string,
  ref: string | undefined,
): CompactSketchParameter | undefined {
  if (primitive.kind === 'roundrect' && target === 'radius' && !ref)
    return 'radius';
  const side = rectangleSide(primitive, target);
  if (!side) return undefined;
  if (!ref) return side === 'bottom' || side === 'top' ? 'width' : 'height';
  return separationAxis(side, rectangleSide(primitive, ref));
}

function separationAxis(
  first: RectSide,
  second: RectSide | undefined,
): CompactSketchParameter | undefined {
  if (
    (first === 'left' && second === 'right') ||
    (first === 'right' && second === 'left')
  )
    return 'width';
  if (
    (first === 'bottom' && second === 'top') ||
    (first === 'top' && second === 'bottom')
  )
    return 'height';
  return undefined;
}

/** An origin reference is global. All other references must belong to
 * this primitive, including the second endpoint of a distance. */
function validateReference(
  primitive: CompactDimensionPrimitive,
  reference: string,
  dimension: CompactSketchDimensionDecl,
  state: State,
): void {
  if (!reference || reference === 'origin' || reference.startsWith('origin.'))
    return;
  if (!compactDimensionPrimitiveOwnsReference(primitive, reference)) {
    addError(
      state,
      `Unknown compact ${primitive.kind} dimension reference '${reference}'`,
      dimension.span,
    );
  }
}

/** Match aliases in the same order as the built-in side names. */
function rectangleSide(
  primitive: Rectangle,
  reference: string,
): RectSide | undefined {
  return sides.find(
    (side) =>
      reference === side ||
      (primitive.kind === 'rect' && primitive.sideNames?.[side] === reference),
  );
}

/** Preserve the expression and its span for the normal evaluation path. */
function assignParameter(
  primitive: CompactDimensionPrimitive,
  parameter: CompactSketchParameter,
  value: Expr,
): void {
  if (parameter === 'diameter' && primitive.kind === 'circle')
    primitive.diameter = value;
  else if (parameter === 'width' && 'width' in primitive)
    primitive.width = value;
  else if (parameter === 'height' && 'height' in primitive)
    primitive.height = value;
  else if (parameter === 'radius' && primitive.kind === 'roundrect')
    primitive.radius = value;
}
