import type { IRPrimitive } from '@bushscad/ir';

type Branch = Extract<
  IRPrimitive,
  { kind: 'sketchAlias' | 'sketchAt' | 'sketchBoolean' }
>;
type Leaf = Exclude<IRPrimitive, Branch>;

/** Named references and construction sketches both preserve the tree's
 * grouping and placement. Each occurrence gets its own copy, including
 * when the input shares a subtree between two Boolean operands. */
export function clonePrimitive(
  root: IRPrimitive,
  copyLeaf: (leaf: Leaf) => IRPrimitive = cloneLeaf,
): IRPrimitive {
  if (!isBranch(root)) return copyLeaf(root);
  const result = { ...root };
  const pending: Branch[] = [result];

  function copy(primitive: IRPrimitive): IRPrimitive {
    if (!isBranch(primitive)) return copyLeaf(primitive);
    const branch = { ...primitive };
    pending.push(branch);
    return branch;
  }

  // Only replace children on fresh copies. The source remains available to
  // other consumers regardless of how deeply nested the sketch is.
  while (pending.length) {
    const branch = pending.pop()!;
    if (branch.kind === 'sketchBoolean') {
      branch.left = copy(branch.left);
      branch.right = copy(branch.right);
    } else {
      branch.primitive = copy(branch.primitive);
    }
  }
  return result;
}

function isBranch(primitive: IRPrimitive): primitive is Branch {
  return (
    primitive.kind === 'sketchAt' ||
    primitive.kind === 'sketchAlias' ||
    primitive.kind === 'sketchBoolean'
  );
}

/** Copy the collections and side labels that later placement and naming
 * passes can change. Retain the existing sharing of segment coordinates. */
function cloneLeaf(primitive: Leaf): IRPrimitive {
  if (primitive.kind === 'rect' && primitive.sideNames) {
    return { ...primitive, sideNames: { ...primitive.sideNames } };
  }
  if (primitive.kind === 'polygon') {
    return { ...primitive, points: primitive.points.map(([x, y]) => [x, y]) };
  }
  if (primitive.kind === 'profile') {
    return {
      ...primitive,
      segments: primitive.segments.map((segment) => ({ ...segment })),
      placementOrigin: primitive.placementOrigin
        ? [...primitive.placementOrigin]
        : undefined,
    };
  }
  return { ...primitive };
}
