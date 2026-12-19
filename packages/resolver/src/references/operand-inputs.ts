import type {
  ObjectInput,
  PathInput,
  PathPrimitive,
  SketchInput,
  ThroughTarget,
} from '@bushscad/ir';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';
import { addError } from '../core/errors.js';
import { resolveExpr } from './expressions.js';
import { resolveSketch } from '../sketch/sketch.js';

/**
 * Resolves a sketch operand by validating either the named sketch or all
 * expressions inside an inline sketch primitive.
 */
export function resolveSketchInput(
  input: SketchInput,
  scope: Scope,
  state: State,
  context: string,
  supportsBodySelection = false,
): void {
  if (
    input.kind === 'namedSketch' ||
    input.kind === 'namedSketchBody' ||
    input.kind === 'sketchBodyList'
  ) {
    const name = input.kind === 'namedSketch' ? input.name : input.sketchName;
    if (scope.lookup(name) === null)
      addError(state, `Undefined sketch '${name}' in ${context}`, input.span);
    if (input.kind !== 'namedSketch' && !supportsBodySelection) {
      addError(
        state,
        `Sketch body selection is not supported in ${context}`,
        input.span,
      );
    }
    return;
  }
  if (input.kind === 'sketchList') {
    for (const item of input.items)
      resolveSketchInput(item, scope, state, context, supportsBodySelection);
    return;
  }
  resolveSketch(
    {
      kind: 'sketch',
      name: '__inline_sketch__',
      primitive: input.primitive,
      span: input.span,
    },
    scope,
    state,
  );
}

/** Resolves a path operand by name or inline path primitive expressions. */
export function resolvePathInput(
  input: PathInput,
  scope: Scope,
  state: State,
  context: string,
): void {
  if (input.kind === 'namedPath') {
    if (scope.lookup(input.name) !== 'path') {
      addError(
        state,
        `Undefined path '${input.name}' in ${context}`,
        input.span,
      );
    }
    return;
  }
  resolvePathPoints(input.primitive, scope, state);
}

/** Inline and named paths resolve coordinates in the same x, y, z order. */
export function resolvePathPoints(
  primitive: PathPrimitive,
  scope: Scope,
  state: State,
): void {
  for (const point of primitive.points) {
    resolveExpr(point.x, scope, state);
    resolveExpr(point.y, scope, state);
    resolveExpr(point.z, scope, state);
  }
}

/** Named tools and through targets must be objects. Inferred targets have
 * no binding to check, and inline tools are resolved by the cut operation. */
export function resolveObjectInput(
  input: ObjectInput | ThroughTarget,
  scope: Scope,
  state: State,
  context: string,
): void {
  if (input?.kind !== 'namedObject' && input?.kind !== 'namedThrough') return;
  if (scope.lookup(input.name) !== 'obj')
    addError(
      state,
      `Undefined object '${input.name}' in ${context}`,
      input.span,
    );
}
