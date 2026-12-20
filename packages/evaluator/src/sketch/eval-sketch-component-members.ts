import type { IRPrimitive } from '@bushscad/ir';

const RECTANGLE_MEMBERS = ['bottom', 'right', 'top', 'left'] as const;

/** Component aliases expose members in source order. Append directly to the
 * scope so each Boolean branch contributes its paths only once. */
export function recordSketchComponentMembers(
  root: IRPrimitive,
  members: Set<string>,
): void {
  if (
    root.kind !== 'sketchAlias' &&
    root.kind !== 'sketchBoolean' &&
    root.kind !== 'sketchAt'
  )
    return;
  const pending: Array<{ primitive: IRPrimitive; prefix: string }> = [
    { primitive: root, prefix: '' },
  ];
  while (pending.length > 0) {
    const { primitive, prefix } = pending.pop()!;
    switch (primitive.kind) {
      case 'sketchBoolean':
        pending.push(
          { primitive: primitive.right, prefix },
          { primitive: primitive.left, prefix },
        );
        break;
      case 'sketchAlias':
        pending.push({
          primitive: primitive.primitive,
          prefix: prefix + primitive.name + '.',
        });
        break;
      case 'sketchAt':
        pending.push({ primitive: primitive.primitive, prefix });
        break;
      default:
        if (prefix) recordMembers(primitive, prefix, members);
    }
  }
}

/** Canonical sides remain selectable alongside authored rectangle labels. */
function recordMembers(
  primitive: IRPrimitive,
  prefix: string,
  members: Set<string>,
): void {
  if (primitive.kind === 'rect') {
    for (const side of RECTANGLE_MEMBERS) members.add(prefix + side);
    if (primitive.sideNames) {
      for (const name of Object.values(primitive.sideNames))
        members.add(prefix + name);
    }
  } else if (primitive.kind === 'profile') {
    for (const segment of primitive.segments)
      members.add(prefix + segment.name);
  }
}
