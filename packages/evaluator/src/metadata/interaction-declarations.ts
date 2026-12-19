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

type Interval = {
  source: InteractionDeclarationSource;
  order: number;
  size: number;
  furthest: SourceSpan;
  left?: Interval;
  right?: Interval;
};

/** Authored declarations can share a line or cover thousands of lines.
 * Index ranges per source file so neither case requires a full scan for
 * every emitted operation. Unrolled instances can share a cached lookup. */
export function declarationLookup(
  declarations: readonly InteractionDeclarationSource[],
) {
  const files = new Map<string, Interval[]>();
  declarations.forEach((source, order) => {
    const { span } = source;
    const interval = { source, order, size: spanSize(span), furthest: span };
    const entries = files.get(span.file);
    if (entries) entries.push(interval);
    else files.set(span.file, [interval]);
  });
  const roots = new Map<string, Interval>();
  for (const [file, entries] of files) {
    entries.sort((a, b) => compareStart(a.source.span, b.source.span));
    roots.set(file, buildIndex(entries, 0, entries.length));
  }
  const cache = new Map<SourceSpan, InteractionDeclarationSource>();
  return (span: SourceSpan): InteractionDeclarationSource => {
    const cached = cache.get(span);
    if (cached) return cached;
    const source = closest(roots.get(span.file), span)?.source ?? { span };
    cache.set(span, source);
    return source;
  };
}

/** Choose medians to bound tree depth. Each subtree records the furthest
 * inclusive end among its declarations, including enclosing parts. */
function buildIndex(entries: Interval[], start: number, end: number): Interval {
  const middle = Math.floor((start + end) / 2);
  const root = entries[middle];
  if (start < middle) {
    root.left = buildIndex(entries, start, middle);
    if (compareEnd(root.left.furthest, root.furthest) > 0)
      root.furthest = root.left.furthest;
  }
  if (middle + 1 < end) {
    root.right = buildIndex(entries, middle + 1, end);
    if (compareEnd(root.right.furthest, root.furthest) > 0)
      root.furthest = root.right.furthest;
  }
  return root;
}

/** Prune only ranges that cannot contain the entire operation. An equal
 * width still favors the first authored declaration regardless of tree order. */
function closest(
  node: Interval | undefined,
  span: SourceSpan,
  best?: Interval,
): Interval | undefined {
  if (!node || compareEnd(node.furthest, span) < 0) return best;
  if (compareStart(node.source.span, span) <= 0) {
    if (compareEnd(node.source.span, span) >= 0 && precedes(node, best))
      best = node;
    best = closest(node.right, span, best);
  }
  return closest(node.left, span, best);
}

function precedes(candidate: Interval, best?: Interval): boolean {
  return (
    !best ||
    candidate.size < best.size ||
    (candidate.size === best.size && candidate.order < best.order)
  );
}

function compareStart(a: SourceSpan, b: SourceSpan): number {
  return a.line - b.line || a.col - b.col;
}

function compareEnd(a: SourceSpan, b: SourceSpan): number {
  return (
    (a.endLine ?? a.line) - (b.endLine ?? b.line) ||
    (a.endCol ?? a.col) - (b.endCol ?? b.col)
  );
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

function spanSize(span: SourceSpan): number {
  return (
    ((span.endLine ?? span.line) - span.line) * 100_000 +
    (span.endCol ?? span.col) -
    span.col
  );
}
