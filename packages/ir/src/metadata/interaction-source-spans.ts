import type { SourceSpan } from '../shared/ir-core.js';
import type { InteractionSourceLink } from './interaction-source-links.js';

/** Half-open ranges keep the next token selectable at a shared boundary. */
export function positionInInteractionSpan(
  file: string,
  line: number,
  col: number,
  span: SourceSpan,
): boolean {
  const endLine = span.endLine ?? span.line;
  const endCol = span.endCol ?? span.col;
  return (
    compare(line, col, span.line, span.col) >= 0 &&
    compare(line, col, endLine, endCol) < 0 &&
    sameInteractionFile(file, span.file)
  );
}

export function sameInteractionSpan(
  left: SourceSpan,
  right: SourceSpan,
): boolean {
  return (
    sameInteractionFile(left.file, right.file) &&
    left.line === right.line &&
    left.col === right.col &&
    left.endLine === right.endLine &&
    left.endCol === right.endCol
  );
}

/** Equal-sized spans retain the first authored candidate. */
export function narrowestInteractionSpan<T>(
  values: readonly T[],
  span: (value: T) => SourceSpan,
): T | undefined {
  let best: T | undefined;
  let size = Infinity;
  for (const value of values) {
    const current = spanSize(span(value));
    if (current < size) {
      best = value;
      size = current;
    }
  }
  return best;
}

/** Unrolled iterations share a source range but must retain every selectable target. */
export function deduplicateInteractionLinks(
  links: InteractionSourceLink[],
): InteractionSourceLink[] {
  const merged = new Map<string, InteractionSourceLink>();
  for (const link of links) {
    const span = link.span;
    const key = `${normalizePath(span.file)}:${span.line}:${span.col}:${span.endLine}:${span.endCol}`;
    const existing = merged.get(key);
    merged.set(
      key,
      existing
        ? {
            kind: link.kind,
            span,
            entityIds: [...new Set([...existing.entityIds, ...link.entityIds])],
            topologyIds: [
              ...new Set([...existing.topologyIds, ...link.topologyIds]),
            ],
          }
        : link,
    );
  }
  return [...merged.values()];
}

/** Editor URIs and compiler-relative paths can refer to the same file. */
export function sameInteractionFile(left: string, right: string): boolean {
  if (left === right) return true;
  const a = normalizePath(left);
  const b = normalizePath(right);
  return a === b || a.endsWith(`/${b}`) || b.endsWith(`/${a}`);
}

function normalizePath(path: string): string {
  return path
    .replace(/\\/g, '/')
    .replace(/^file:\/\//, '')
    .toLowerCase();
}

function compare(
  leftLine: number,
  leftCol: number,
  rightLine: number,
  rightCol: number,
): number {
  return leftLine === rightLine ? leftCol - rightCol : leftLine - rightLine;
}

function spanSize(span: SourceSpan): number {
  return (
    ((span.endLine ?? span.line) - span.line) * 100_000 +
    (span.endCol ?? span.col) -
    span.col
  );
}
