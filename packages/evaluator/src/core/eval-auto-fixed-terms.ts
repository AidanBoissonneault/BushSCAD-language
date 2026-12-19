import type { AutoExpr, Expr } from '@bushscad/ir';
import { exprChildren } from './eval-auto-expression-walk.js';
import type { FixedTerm } from './eval-auto-types.js';

type OffsetRange = { start: number; end: number; term?: FixedTerm };

/** Slots under a shared offset must all reference the same term so parent-face
 * sizing can subtract it once. Keep outer offsets first for diagnostic order. */
export function autoFixedTermsIn(
  expr: Expr,
): { node: AutoExpr; fixed: FixedTerm[] }[] {
  const { nodes, fixed } = analyzeOffsets(expr);
  return nodes.map((node) => ({ node, fixed: fixed.get(node) ?? [] }));
}

/** Parent-face placement divides by occurrences but charges each fixed term
 * only once, in first attribution order even for shared AST nodes. */
export function autoDistribution(expr: Expr) {
  const { nodes, fixed } = analyzeOffsets(expr);
  const terms = new Set<FixedTerm>();
  for (const group of fixed.values()) for (const term of group) terms.add(term);
  return { count: nodes.length, terms };
}

/** Both forms of sizing need the same association between a slot and its offsets. */
function analyzeOffsets(expr: Expr) {
  const nodes: AutoExpr[] = [];
  const ranges: OffsetRange[] = [];
  collectOffsets(expr, nodes, ranges);
  const fixed = new Map<AutoExpr, FixedTerm[]>();
  for (const { start, end, term } of ranges) {
    if (!term) continue;
    for (let i = start; i < end; i++) {
      const node = nodes[i]!;
      const terms = fixed.get(node);
      if (terms) terms.push(term);
      else fixed.set(node, [term]);
    }
  }
  return { nodes, fixed };
}

/** The slot count at the operand boundary tells us which side is fixed
 * without rescanning either subtree. Only addition permits a fixed left side. */
function collectOffsets(
  expr: Expr,
  nodes: AutoExpr[],
  ranges: OffsetRange[],
): void {
  if (expr.kind === 'auto') {
    nodes.push(expr);
    return;
  }
  if (expr.kind !== 'binary' || (expr.op !== '+' && expr.op !== '-')) {
    for (const child of exprChildren(expr))
      collectOffsets(child, nodes, ranges);
    return;
  }
  const range: OffsetRange = { start: nodes.length, end: 0 };
  ranges.push(range);
  collectOffsets(expr.left, nodes, ranges);
  const middle = nodes.length;
  collectOffsets(expr.right, nodes, ranges);
  range.end = nodes.length;
  attachOffset(range, middle, expr);
}

/** Subtracting a fixed value reduces the offset. Subtracting a slot from
 * a fixed value does not contribute a distributable offset. */
function attachOffset(
  range: OffsetRange,
  middle: number,
  expr: Extract<Expr, { kind: 'binary' }>,
): void {
  if (range.start === range.end) return;
  if (middle === range.end)
    range.term = { expr: expr.right, sign: expr.op === '+' ? 1 : -1 };
  else if (middle === range.start && expr.op === '+')
    range.term = { expr: expr.left, sign: 1 };
}
