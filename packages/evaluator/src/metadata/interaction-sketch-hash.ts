import type { IRPrimitive } from '@bushscad/ir';

const OFFSET_BASIS = 2166136261;

/** The editor persists these base-36 FNV-1a signatures. Feed it exactly the
 * JSON text of a primitive or the already serialized placement key. */
export function sketchHash(value: IRPrimitive | string): string {
  const hash =
    typeof value === 'string'
      ? append(OFFSET_BASIS, value)
      : hashPrimitive(value);
  return (hash >>> 0).toString(36);
}

function append(hash: number, text: string): number {
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash;
}

/** Native serialization is faster on ordinary sketches. Some runtimes run
 * out of stack on a long chain of additions before producing any text. */
function hashPrimitive(root: IRPrimitive): number {
  try {
    return append(OFFSET_BASIS, JSON.stringify(root));
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return hashDeepSketch(root);
  }
}

/** Only Boolean, alias and placement nodes contain nested primitives.
 * Preserve their property order and let JSON handle all scalars and leaves,
 * including escaped labels, numeric formatting and optional fields. */
function hashDeepSketch(root: IRPrimitive): number {
  let hash = OFFSET_BASIS;
  const pending: Array<IRPrimitive | string> = [root];
  while (pending.length) {
    const item = pending.pop()!;
    if (typeof item === 'string') {
      hash = append(hash, item);
    } else if (
      item.kind === 'sketchBoolean' ||
      item.kind === 'sketchAlias' ||
      item.kind === 'sketchAt'
    ) {
      pushCompoundFields(item, pending);
    } else {
      hash = append(hash, JSON.stringify(item));
    }
  }
  return hash;
}

/** A stack consumes the last item first, so queue fields back to front
 * with each property name immediately above its value. */
function pushCompoundFields(
  item: Extract<
    IRPrimitive,
    { kind: 'sketchBoolean' | 'sketchAlias' | 'sketchAt' }
  >,
  pending: Array<IRPrimitive | string>,
): void {
  const fields = Object.entries<IRPrimitive | string | number>(item);
  pending.push('}');
  for (let index = fields.length - 1; index >= 0; index--) {
    const [key, value] = fields[index];
    const prefix = index === 0 ? '{' : ',';
    pending.push(
      typeof value === 'object' ? value : JSON.stringify(value),
      prefix + JSON.stringify(key) + ':',
    );
  }
}
