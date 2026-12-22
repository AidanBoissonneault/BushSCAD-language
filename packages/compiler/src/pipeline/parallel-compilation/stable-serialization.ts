/** Serializes JSON-compatible data with recursively sorted object keys. */
export function stableStringify(value: unknown, indentation = 0): string {
  try {
    return JSON.stringify(canonicalValue(value), null, indentation);
  } catch (error) {
    // Graph diagnostics embed recipe text as a string. Only the compact
    // representation walks the recursive primitive tree itself.
    if (!(error instanceof RangeError) || indentation !== 0) throw error;
    return deepRecipeJson(value, error);
  }
}

/** Produces a deterministic non-secret digest for graph IDs and redacted keys. */
export function stableDigest(value: unknown): string {
  const text = typeof value === 'string' ? value : stableStringify(value);
  let first = 0x811c9dc5;
  let second = 0x9e3779b9;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    first = Math.imul(first ^ code, 0x01000193);
    second = Math.imul(second ^ code, 0x85ebca6b);
    second ^= second >>> 13;
  }
  return `${hex(first)}${hex(second)}`;
}

/** A canonical snapshot keeps recipe identities and diagnostic bytes stable
 * even when different producers construct equivalent records in different orders. */
function canonicalValue(value: unknown): unknown {
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(canonicalValue);
  return sortedRecord(value, true);
}

/** Both paths must agree on key order before JSON assigns integer indices. */
function sortedRecord(
  value: object,
  recursive: boolean,
): Record<string, unknown> {
  const record = value as Record<string, unknown>;
  // Preserve __proto__ as a data property instead of invoking its inherited setter.
  const result: Record<string, unknown> = Object.hasOwn(record, '__proto__')
    ? Object.create(null)
    : {};
  for (const key of Object.keys(record).sort(compareKeys)) {
    const child = record[key];
    if (child !== undefined)
      result[key] = recursive ? canonicalValue(child) : child;
  }
  return result;
}

function compareKeys(left: string, right: string): number {
  return left.localeCompare(right);
}

type RecipeToken = string | { value: unknown } | { close: object };

/** Compact recipes can contain thousands of nested sketch operands. Keep
 * ancestors only while their contents are pending so shared leaves are legal. */
function deepRecipeJson(root: unknown, overflow: RangeError): string {
  const pending: RecipeToken[] = [{ value: root }];
  const active = new Set<object>();
  const text: string[] = [];
  while (pending.length) {
    const token = pending.pop()!;
    if (typeof token === 'string') {
      text.push(token);
      continue;
    }
    if ('close' in token) {
      active.delete(token.close);
      text.push(Array.isArray(token.close) ? ']' : '}');
      continue;
    }
    const { value } = token;
    if (!value || typeof value !== 'object') {
      text.push(JSON.stringify(value) ?? 'null');
      continue;
    }
    if (active.has(value)) throw overflow;
    active.add(value);
    pending.push({ close: value });
    queueFields(value, pending);
  }
  return text.join('');
}

/** Queue fields backwards so the stack emits canonical keys in JSON order.
 * Array holes still occupy a slot. Undefined object properties do not. */
function queueFields(value: object, pending: RecipeToken[]): void {
  if (Array.isArray(value)) {
    for (let i = value.length - 1; i >= 0; i--) {
      pending.push({ value: value[i] });
      if (i > 0) pending.push(',');
    }
    pending.push('[');
    return;
  }
  // Enumerating the sorted record again puts integer keys in native JSON order.
  const fields = Object.entries(sortedRecord(value, false));
  for (let i = fields.length - 1; i >= 0; i--) {
    const [key, child] = fields[i];
    pending.push({ value: child }, JSON.stringify(key) + ':');
    if (i > 0) pending.push(',');
  }
  pending.push('{');
}

function hex(value: number): string {
  return (value >>> 0).toString(16).padStart(8, '0');
}
