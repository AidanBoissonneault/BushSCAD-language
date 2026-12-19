import type { SketchPrimitive } from './sketchPrimitives.js';

export type CompactDimensionPrimitive = Extract<
  SketchPrimitive,
  { kind: 'rect' | 'circle' | 'ellipse' | 'roundrect' }
>;

/** Placement and unary modifiers preserve member labels, but Boolean operations can change them. */
export function unwrapTransparentSketchPrimitive(
  primitive: SketchPrimitive,
): SketchPrimitive {
  while (
    primitive.kind === 'sketchAt' ||
    primitive.kind === 'sketchConstruction' ||
    primitive.kind === 'sketchOffset' ||
    primitive.kind === 'sketchFillet'
  ) {
    primitive = primitive.primitive;
  }
  return primitive;
}

/** Trailing dimensions are ambiguous when more than one primitive could own them. */
export function soleCompactDimensionPrimitive(
  primitive: SketchPrimitive,
): CompactDimensionPrimitive | null {
  const primitives = compactDimensionPrimitives(primitive);
  return primitives.length === 1 ? primitives[0] : null;
}

function ownsDimensions(node: SketchPrimitive): node is CompactDimensionPrimitive {
  return (
    node.kind === 'circle' ||
    node.kind === 'rect' ||
    node.kind === 'roundrect' ||
    node.kind === 'ellipse'
  );
}

/** Keep source order without copying every intermediate Boolean subtree. */
export function compactDimensionPrimitives(
  primitive: SketchPrimitive,
): CompactDimensionPrimitive[] {
  if (ownsDimensions(primitive)) return [primitive];

  const owners: CompactDimensionPrimitive[] = [];
  const pending: SketchPrimitive[] = [primitive];
  while (pending.length) {
    const node = pending.pop()!;
    switch (node.kind) {
      case 'sketchAt':
        pending.push(node.primitive);
        break;
      case 'sketchBoolean':
        pending.push(node.right, node.left);
        break;
      case 'pathSketch':
        for (let i = node.items.length - 1; i >= 0; i--) {
          const item = node.items[i];
          if (item.kind === 'primitive') pending.push(item.primitive);
        }
        break;
      default:
        if (ownsDimensions(node)) owners.push(node);
    }
  }
  return owners;
}

/** Custom rectangle side names must resolve alongside the built-in dimension names. */
export function compactDimensionPrimitiveOwnsReference(
  primitive: CompactDimensionPrimitive,
  reference: string,
): boolean {
  if (primitive.kind === 'circle') {
    return ['diameter', 'radius'].includes(reference);
  }
  if (primitive.kind === 'ellipse') {
    return ['width', 'height'].includes(reference);
  }
  if (primitive.kind === 'roundrect' && reference === 'radius') return true;
  if (primitive.kind !== 'rect' && primitive.kind !== 'roundrect') return false;
  return (['bottom', 'right', 'top', 'left'] as const).some(
    (side) =>
      reference === side ||
      (primitive.kind === 'rect' && primitive.sideNames?.[side] === reference),
  );
}
