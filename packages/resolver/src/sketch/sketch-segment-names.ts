import type { SketchDecl, SketchPrimitive } from '@bushscad/ir';
import type { State } from '../core/types.js';
import { collectPathSegmentNames } from './path-segment-names.js';

const SIDES = ['bottom', 'right', 'top', 'left'];

/** Empty profiles must not erase inherited names. Forward collection and validation
 * use the same spelling and insertion order as the geometry selectors. */
export function registerSketchSegmentNames(
  sketch: SketchDecl,
  state: State,
): void {
  const names = new Set<string>();
  visitProfile(sketch.primitive, '', (primitive, prefix) => {
    if (primitive.kind === 'pathSketch') {
      for (const name of collectPathSegmentNames(primitive.items))
        names.add(prefix + name);
    } else if (primitive.kind === 'rect') {
      if (prefix) for (const side of SIDES) names.add(prefix + side);
      if (primitive.sideNames)
        for (const name of Object.values(primitive.sideNames))
          names.add(prefix + name);
    }
  });
  if (names.size) state.profileSketchSegments.set(sketch.name, names);
}

/** Report aliases before their descendants and left operands before right ones.
 * Both selector registration and duplicate diagnostics depend on this order. */
export function visitProfile(
  primitive: SketchPrimitive,
  prefix: string,
  visit: (node: SketchPrimitive, prefix: string) => void,
): void {
  switch (primitive.kind) {
    case 'sketchAlias': {
      const path = prefix + primitive.name;
      visit(primitive, path);
      return visitProfile(primitive.primitive, path + '.', visit);
    }
    case 'sketchAt':
    case 'sketchConstruction':
    case 'sketchOffset':
    case 'sketchFillet':
      return visitProfile(primitive.primitive, prefix, visit);
    case 'sketchBoolean':
      visitProfile(primitive.left, prefix, visit);
      return visitProfile(primitive.right, prefix, visit);
    default:
      visit(primitive, prefix);
  }
}
