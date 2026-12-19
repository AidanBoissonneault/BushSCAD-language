import type { Expr } from '@bushscad/ir';

/** Both parent-face sizing and loop spacing must discover slots in the same order. */
export function exprChildren(e: Expr): Expr[] {
  switch (e.kind) {
    case 'binary':
      return [e.left, e.right];
    case 'unary':
      return [e.operand];
    case 'ternary':
      return [e.condition, e.then, e.else];
    case 'unit':
      return [e.value];
    case 'list':
      return e.items;
    case 'template':
      return e.parts.flatMap((part) =>
        part.kind === 'expression' ? [part.expression] : [],
      );
    case 'tuple':
      return [e.x, e.y];
    case 'call':
      return [...e.args, ...e.namedArgs.map((a) => a.value)];
    case 'pos':
      return posExprChildren(e);
    default:
      return [];
  }
}

function posExprChildren(e: Extract<Expr, { kind: 'pos' }>): Expr[] {
  const out: Expr[] = [];
  for (const x of [e.x, e.y, e.radius, e.angle, e.offset]) {
    if (x) out.push(x);
  }
  if (Array.isArray(e.anchor)) out.push(...e.anchor);
  return out;
}
