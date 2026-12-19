import type { PathEmbeddedPrimitive, PathSketchPrimitive } from '@bushscad/ir';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';
import { resolveExpr } from '../references/expressions.js';
import { collectPathSegmentNames } from './path-segment-names.js';
import { resolvePathBodyExpressions } from './resolve-path-body-expressions.js';
import { resolveSketchPoint } from './resolve-points.js';
import { resolveSketchAnnotations } from './resolve-sketch-annotations.js';

/** Segment labels are visible throughout the path. Publish the validated
 * set after local expressions and annotations, even for an empty path. */
export function resolvePathSketch(
  primitive: PathSketchPrimitive,
  sketchName: string,
  scope: Scope,
  state: State,
): void {
  const names = collectPathSegmentNames(primitive.items);
  for (const item of primitive.items) resolvePathItem(item, scope, state);
  resolvePathBodyExpressions(primitive, names, scope, state);
  resolveSketchAnnotations(primitive, names, scope, state);
  state.profileSketchSegments.set(sketchName, names);
}

/** An inferred segment starts at the cursor. Only an explicit start
 * has source expressions to resolve before the endpoint. */
function resolvePathItem(
  item: PathSketchPrimitive['items'][number],
  scope: Scope,
  state: State,
): void {
  if (item.kind === 'primitive') {
    resolvePathPrimitive(item.primitive, scope, state);
    return;
  }
  const segment = item.segment;
  if (segment.kind === 'close') return;
  if (segment.start) resolveSketchPoint(segment.start, scope, state);
  resolveSketchPoint(segment.end, scope, state);
  if (segment.kind === 'arc' && segment.radius)
    resolveExpr(segment.radius, scope, state);
}

/** Resolve the embedded shape before the coordinates that position it. */
function resolvePathPrimitive(
  primitive: PathEmbeddedPrimitive,
  scope: Scope,
  state: State,
): void {
  if (primitive.kind === 'sketchAt') {
    resolvePathPrimitive(primitive.primitive, scope, state);
    resolveExpr(primitive.x, scope, state);
    resolveExpr(primitive.y, scope, state);
    return;
  }
  if (primitive.kind === 'rect') {
    resolveExpr(primitive.width, scope, state);
    resolveExpr(primitive.height, scope, state);
    if (primitive.cornerRadius)
      resolveExpr(primitive.cornerRadius, scope, state);
    return;
  }
  if (primitive.kind === 'circle') {
    resolveExpr(primitive.diameter, scope, state);
    return;
  }
  resolveExpr(primitive.width, scope, state);
  resolveExpr(primitive.height, scope, state);
}
