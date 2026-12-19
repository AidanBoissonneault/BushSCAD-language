/** Reuse the first available suffix because callers can remove or reserve names between calls. */
export function uniqueNameWithSuffix(
  base: string,
  used: ReadonlySet<string>,
): string {
  if (!used.has(base)) return base;
  for (let index = 2; ; index += 1) {
    const candidate = `${base}_${index}`;
    if (!used.has(candidate)) return candidate;
  }
}
