import type { Program, SourceSpan } from '@bushscad/ir';

const DECLARATION_KINDS = new Set([
  'part',
  'sketch',
  'surface',
  'obj',
  'objCall',
  'refObj',
  'refPart',
  'shapeImport',
  'place',
]);

export type InteractionDeclarationSource = {
  readonly span: SourceSpan;
  readonly linkSpan?: SourceSpan;
  readonly name?: string;
};

/** Source links must survive loop expansion. */
export function collectInteractionDeclarationSpans(
  program: Program,
): InteractionDeclarationSource[] {
  const declarations: InteractionDeclarationSource[] = [];
  const seen = new Set<object>();
  visitInteractionValue(program, declarations, seen);
  return declarations;
}

/** Imports can share nodes or form cycles, so visit each object once. */
function visitInteractionValue(
  value: unknown,
  declarations: InteractionDeclarationSource[],
  seen: Set<object>,
): void {
  if (!value || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  const node = value as Record<string, unknown>;
  appendInteractionDeclaration(node, declarations);
  for (const child of Object.values(node)) {
    visitInteractionValue(child, declarations, seen);
  }
}

/** Keep identifier spans separate so navigation selects only the name. */
function appendInteractionDeclaration(
  node: Record<string, unknown>,
  declarations: InteractionDeclarationSource[],
): void {
  if (typeof node.kind !== 'string' || !DECLARATION_KINDS.has(node.kind))
    return;
  if (!isSpan(node.span)) return;
  declarations.push({
    span: node.span,
    ...(isSpan(node.nameSpan) ? { linkSpan: node.nameSpan } : {}),
    ...(typeof node.name === 'string' ? { name: node.name } : {}),
  });
}

/** Most objects occupy one line. Keep enclosing parts in a separate list so
 * a long part costs one entry regardless of its source length. */
export function declarationLookup(
  declarations: readonly InteractionDeclarationSource[],
) {
  const lines = new Map<number, number[]>();
  const multiline: number[] = [];
  declarations.forEach(({ span }, index) => {
    if ((span.endLine ?? span.line) !== span.line) {
      multiline.push(index);
      return;
    }
    const line = lines.get(span.line);
    if (line) line.push(index);
    else lines.set(span.line, [index]);
  });

  // Unrolled operations and the sketch pass revisit the same authored spans.
  const cache = new Map<SourceSpan, InteractionDeclarationSource>();
  return (span: SourceSpan): InteractionDeclarationSource => {
    const cached = cache.get(span);
    if (cached) return cached;
    const source = closestDeclaration(
      span,
      declarations,
      lines.get(span.line) ?? [],
      multiline,
    );
    cache.set(span, source);
    return source;
  };
}

/** Equal-size spans must still prefer the first authored declaration even
 * when the two candidates came from different buckets. */
function closestDeclaration(
  span: SourceSpan,
  declarations: readonly InteractionDeclarationSource[],
  local: number[],
  multiline: number[],
): InteractionDeclarationSource {
  let best = Infinity;
  let size = Infinity;
  for (const bucket of [local, multiline]) {
    for (const index of bucket) {
      const candidate = declarations[index]!;
      if (!contains(candidate.span, span)) continue;
      const current = spanSize(candidate.span);
      if (current < size || (current === size && index < best)) {
        best = index;
        size = current;
      }
    }
  }
  return declarations[best] ?? { span };
}

function isSpan(value: unknown): value is SourceSpan {
  if (!value || typeof value !== 'object') return false;
  const span = value as Partial<SourceSpan>;
  return (
    typeof span.file === 'string' &&
    typeof span.line === 'number' &&
    typeof span.col === 'number'
  );
}

function contains(outer: SourceSpan, inner: SourceSpan): boolean {
  return (
    outer.file === inner.file &&
    beforeOrEqual(outer.line, outer.col, inner.line, inner.col) &&
    beforeOrEqual(
      inner.endLine ?? inner.line,
      inner.endCol ?? inner.col,
      outer.endLine ?? outer.line,
      outer.endCol ?? outer.col,
    )
  );
}

/** Inclusive endpoints allow an operation to match its own declaration exactly. */
function beforeOrEqual(
  line: number,
  col: number,
  lastLine: number,
  lastCol: number,
): boolean {
  return line === lastLine ? col <= lastCol : line < lastLine;
}

function spanSize(span: SourceSpan): number {
  return (
    ((span.endLine ?? span.line) - span.line) * 100_000 +
    (span.endCol ?? span.col) -
    span.col
  );
}
