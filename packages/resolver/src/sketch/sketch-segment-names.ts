import type {
  SketchPrimitive,
  RectPrimitive,
  PathSketchPrimitive,
} from '@bushscad/ir';
import { unwrapTransparentSketchPrimitive } from '@bushscad/ir';
import type { State } from '../core/types.js';
import { collectPathSegmentNames } from './path-segment-names.js';

const SIDES = ['bottom', 'right', 'top', 'left'];

export type SegmentKind = 'named' | 'rectangle' | undefined;
type Member = { node: RectPrimitive | PathSketchPrimitive; prefix: string };

/** Every path item has a generated or authored name. A bare rectangle
 * contributes built-in sides only under a component alias. */
function leafSegments(node: SketchPrimitive): SegmentKind {
  if (node.kind === 'pathSketch')
    return node.items.length ? 'named' : undefined;
  if (node.kind !== 'rect') return undefined;
  return node.sideNames && Object.keys(node.sideNames).length
    ? 'named'
    : 'rectangle';
}

/** Path validation already published its names. A rectangle with explicit
 * side names can hand its set directly to the next extrusion. */
export function registerLeafSegments(
  name: string,
  node: SketchPrimitive,
  state: State,
): SegmentKind {
  if (node.kind !== 'rect' || !node.sideNames) return leafSegments(node);
  const names = new Set(Object.values(node.sideNames));
  if (!names.size) return 'rectangle';
  state.profileSketchSegments.set(name, names);
  return 'named';
}

/** Empty operands must leave inherited names visible to subsequent expressions.
 * Keep only the information needed to decide when to replace a binding. */
export function combinedSegments(
  node: SketchPrimitive,
  left: SegmentKind,
  right: SegmentKind,
): SegmentKind {
  if (left === 'named' || right === 'named') return 'named';
  if (left || right) return node.kind === 'sketchAlias' ? 'named' : 'rectangle';
  return undefined;
}

/** Forward references need the whole profile, but most sketches are never
 * read before validation. Stop as soon as we know a binding is needed. */
export function registerSketchSegmentNames(
  name: string,
  root: SketchPrimitive,
  state: State,
): void {
  const node = unwrapTransparentSketchPrimitive(root);
  const hasNames =
    node.kind === 'sketchBoolean' || node.kind === 'sketchAlias'
      ? !members(node).next().done
      : leafSegments(node) === 'named';
  if (hasNames) state.profileSketchSegments.set(name, node);
}

/** Names are immutable snapshots. Their first consumer materializes the
 * set once, even when later operands replace the current sketch binding. */
export function getSketchSegmentNames(
  name: string,
  state: State,
): ReadonlySet<string> | undefined {
  const source = state.profileSketchSegments.get(name);
  if (!source || !('kind' in source)) return source;
  const names = collectSegments(unwrapTransparentSketchPrimitive(source));
  state.profileSketchSegments.set(name, names);
  return names;
}

/** Only compound profiles need to qualify and combine multiple sources. */
function collectSegments(source: SketchPrimitive): Set<string> {
  if (source.kind === 'pathSketch')
    return collectPathSegmentNames(source.items);
  if (source.kind === 'rect')
    return new Set(Object.values(source.sideNames ?? {}));
  const names = new Set<string>();
  for (const { node, prefix } of members(source)) {
    if (node.kind === 'rect') {
      addSides(node, prefix, names);
    } else {
      for (const name of collectPathSegmentNames(node.items))
        names.add(prefix + name);
    }
  }
  return names;
}

/** Preserve left-to-right insertion order without consuming the call stack
 * on a long chain of named components. */
function* members(root: SketchPrimitive): Generator<Member> {
  const pending: { node: SketchPrimitive; prefix: string }[] = [];
  let node = root;
  let prefix = '';
  while (true) {
    node = unwrapTransparentSketchPrimitive(node);
    if (node.kind === 'sketchBoolean') {
      pending.push({ node: node.right, prefix });
      node = node.left;
    } else if (node.kind === 'sketchAlias') {
      prefix += node.name + '.';
      node = node.primitive;
    } else {
      if (isMember(node, prefix)) yield { node, prefix };
      const next = pending.pop();
      if (!next) return;
      node = next.node;
      prefix = next.prefix;
    }
  }
}

function isMember(
  node: SketchPrimitive,
  prefix: string,
): node is Member['node'] {
  return (
    (node.kind === 'rect' && prefix !== '') || leafSegments(node) === 'named'
  );
}

function addSides(
  rect: RectPrimitive,
  prefix: string,
  names: Set<string>,
): void {
  if (prefix) for (const side of SIDES) names.add(prefix + side);
  if (rect.sideNames)
    for (const name of Object.values(rect.sideNames)) names.add(prefix + name);
}

/** Share immutable source names unless the destination needs their union. */
export function inheritSketchSegmentNames(
  targetSketch: string,
  sourceSketch: string,
  state: State,
): void {
  const sourceNames = getSketchSegmentNames(sourceSketch, state);
  if (!sourceNames) return;
  const targetNames = getSketchSegmentNames(targetSketch, state);
  if (sourceNames === targetNames) return;
  if (!targetNames?.size) {
    state.profileSketchSegments.set(targetSketch, sourceNames);
    return;
  }
  const names = new Set(targetNames);
  for (const name of sourceNames) names.add(name);
  state.profileSketchSegments.set(targetSketch, names);
}
