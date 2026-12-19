import type {
  ComponentBody,
  ComponentStatement,
  TopLevelStatement,
  Program,
  SourceSpan,
} from '@bushscad/ir';

const DECLARATION_KINDS = new Set<Statement['kind']>([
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

type Statement = ComponentStatement | TopLevelStatement;

/** Only statements introduce navigable declarations. Ignoring coordinates,
 * expression trees and source spans keeps metadata work independent of the
 * complexity of an individual sketch or calculation. */
export function collectInteractionDeclarationSpans(
  program: Program,
): InteractionDeclarationSource[] {
  const declarations: InteractionDeclarationSource[] = [];
  const pending: Statement[] = [];
  const seen = new Set<Statement>();
  pushStatements(program.statements, pending);
  while (pending.length) {
    const statement = pending.pop()!;
    if (!statement || typeof statement !== 'object' || seen.has(statement))
      continue;
    seen.add(statement);
    appendInteractionDeclaration(statement, declarations);
    pushNestedStatements(statement, pending);
  }
  return declarations;
}

/** Imports may share statement identities or form cycles. Visit the first
 * occurrence in depth-first order, with the then branch before the else. */
function pushNestedStatements(
  statement: Statement,
  pending: Statement[],
): void {
  if ('body' in statement) {
    pushStatements(statement.body, pending);
  } else if (statement.kind === 'if') {
    if (statement.else) pushStatements(statement.else, pending);
    pushStatements(statement.then, pending);
  } else if (statement.kind === 'export') {
    pending.push(statement.statement);
  } else if (statement.kind === 'import' && statement.resolved) {
    pushStatements(statement.resolved, pending);
  }
}

function pushStatements(
  source: ComponentBody | Statement[],
  pending: Statement[],
): void {
  const statements = Array.isArray(source) ? source : source.statements;
  for (let i = statements.length - 1; i >= 0; i--) pending.push(statements[i]);
}

/** Keep identifier spans separate so navigation selects only the name. */
function appendInteractionDeclaration(
  node: Statement,
  declarations: InteractionDeclarationSource[],
): void {
  if (!DECLARATION_KINDS.has(node.kind) || !isSpan(node.span)) return;
  declarations.push({
    span: node.span,
    ...('nameSpan' in node && isSpan(node.nameSpan)
      ? { linkSpan: node.nameSpan }
      : {}),
    ...('name' in node && typeof node.name === 'string'
      ? { name: node.name }
      : {}),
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
