import type {
  ASTSourceSpan,
  SketchBooleanPrimitive,
  SketchPrimitive,
} from '@bushscad/ir';
import { unwrapTransparentSketchPrimitive } from '@bushscad/ir';

type Conflict = { path: string; span: ASTSourceSpan };
export type AliasConflicts = Map<SketchBooleanPrimitive, Conflict[]>;

type Branch = {
  node: SketchBooleanPrimitive;
  prefix: string;
  start: number;
  middle: number;
  parent: Branch | undefined;
};

type Occurrence = { index: number; previous?: Occurrence };

/** Each Boolean must report its conflicts before resolving either child.
 * Index aliases in source order so a long sum never rescans its left side.
 * Only a repeated path needs to inspect the branches that contain it. */
export function sketchAliasConflicts(
  root: SketchBooleanPrimitive,
): AliasConflicts {
  let node: SketchPrimitive = root;
  const seen = new Map<string, Occurrence>();
  const pending: Branch[] = [];
  let parent: Branch | undefined;
  const conflicts: AliasConflicts = new Map();
  let prefix = '';
  let index = 0;
  while (true) {
    node = unwrapTransparentSketchPrimitive(node);
    if (node.kind === 'sketchBoolean') {
      pending.push({ node, prefix, start: index, middle: index, parent });
      node = node.left;
    } else if (node.kind === 'sketchAlias') {
      const path = prefix + node.name;
      const previous = seen.get(path);
      if (previous) {
        recordConflicts(conflicts, parent, previous, path, node.nameSpan);
      }
      seen.set(path, { index: index++, previous });
      prefix = path + '.';
      node = node.primitive;
    } else {
      const branch = pending.pop();
      if (!branch) return conflicts;
      branch.middle = index;
      parent = branch;
      node = branch.node.right;
      prefix = branch.prefix;
    }
  }
}

/** The left operands of enclosing right branches occupy disjoint ranges,
 * newest first. Each matching range contributes one error for this alias,
 * regardless of how many times it appeared on that left side. */
function recordConflicts(
  conflicts: AliasConflicts,
  branch: Branch | undefined,
  earlier: Occurrence | undefined,
  path: string,
  span: ASTSourceSpan,
): void {
  for (; branch && earlier; branch = branch.parent) {
    while (earlier && earlier.index >= branch.middle)
      earlier = earlier.previous;
    if (!earlier || earlier.index < branch.start) continue;
    const conflict = { path: path.slice(branch.prefix.length), span };
    const list = conflicts.get(branch.node);
    if (list) list.push(conflict);
    else conflicts.set(branch.node, [conflict]);
  }
}
