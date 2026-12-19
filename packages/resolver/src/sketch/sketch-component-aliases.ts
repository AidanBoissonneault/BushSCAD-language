import type { SketchPrimitive } from '@bushscad/ir';
import { addError } from '../core/errors.js';
import type { State } from '../core/types.js';
import { visitProfile } from './sketch-segment-names.js';

/** Only report conflicts across branches here. Each nested boolean checks its own siblings. */
export function validateBooleanComponentAliases(
  primitive: Extract<SketchPrimitive, { kind: 'sketchBoolean' }>,
  state: State,
): void {
  const left = new Set<string>();
  visitProfile(primitive.left, '', (node, path) => {
    if (node.kind === 'sketchAlias') left.add(path);
  });
  if (!left.size) return;
  visitProfile(primitive.right, '', (node, path) => {
    if (node.kind === 'sketchAlias' && left.has(path))
      addError(
        state,
        `Duplicate sketch component alias '${path}'`,
        node.nameSpan,
      );
  });
}
