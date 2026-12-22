/** Serializes JSON-compatible data with recursively sorted object keys. */
export function stableStringify(value: unknown, indentation = 0): string {
  return JSON.stringify(canonicalValue(value), null, indentation);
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
  const record = value as Record<string, unknown>;
  // Preserve __proto__ as a data property instead of invoking its inherited setter.
  const result: Record<string, unknown> = Object.hasOwn(record, '__proto__')
    ? Object.create(null)
    : {};
  for (const key of Object.keys(record).sort(compareKeys)) {
    const child = record[key];
    if (child !== undefined) result[key] = canonicalValue(child);
  }
  return result;
}

function compareKeys(left: string, right: string): number {
  return left.localeCompare(right);
}

function hex(value: number): string {
  return (value >>> 0).toString(16).padStart(8, '0');
}
