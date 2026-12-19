import type { ASTSourceSpan, Expr, InsetPrimitive } from '@bushscad/ir';
import type { Parser } from '../../core/parser.js';
import {
  isBareOriginToken,
  parseBareOrigin,
  parseOriginExpr,
} from '../parse-sketch-origin.js';

type InsetArgs = Partial<Omit<InsetPrimitive, 'kind' | 'base' | 'span'>>;
const SIDES = ['x', 'y', 'top', 'bottom', 'sides'] as const;

/** Wait for all labels before deciding whether a single amount is uniform or planar. */
export function parseRectInset(
  p: Parser,
  start: ASTSourceSpan,
): InsetPrimitive {
  p.expect('INSET');
  p.expect('LPAREN');
  const result: InsetArgs = {};
  const positional: Expr[] = [];
  while (!p.check('RPAREN', 'EOF')) {
    const value = parseRectInsetArg(p, result);
    if (value) positional.push(value);
    if (!p.eat('COMMA')) break;
  }
  applyRectInsetPositionalArgs(p, result, positional);
  p.expect('RPAREN');
  return { kind: 'inset', base: 'rect', ...result, span: p.spanFrom(start) };
}

/** Only unlabeled scalar values participate in uniform inset inference. */
function parseRectInsetArg(p: Parser, result: InsetArgs): Expr | null {
  const named = p.parseNamedExprArg();
  if (named) {
    applyRectInsetNamedArg(p, result, named[0], named[1]);
    return null;
  }
  if (isBareOriginToken(p)) {
    const origin = parseBareOrigin(p);
    if (result.origin)
      p.addError("rect inset got duplicate argument 'origin'", p.peek().span);
    else result.origin = origin;
    return null;
  }
  if (p.check('AT_SIGN')) {
    const placement = { mode: 'on' as const, face: p.parseSpatialRef() };
    if (result.placement)
      p.addError(
        "rect inset got duplicate argument 'placement'",
        placement.face.span,
      );
    else result.placement = placement;
    return null;
  }
  return p.parseExpr();
}

function applyRectInsetNamedArg(
  p: Parser,
  result: InsetArgs,
  name: string,
  val: Expr,
): void {
  const existing = result[name as keyof typeof result];
  if (existing !== undefined) {
    p.addError(`rect inset got duplicate argument '${name}'`, val.span);
    return;
  }
  const side = SIDES.find((key) => key === name);
  if (side) result[side] = val;
  else if (name === 'origin')
    result.origin = parseOriginExpr(p, 'rect inset', val);
  else p.addError(`rect inset does not accept argument '${name}'`, val.span);
}

/** Named sides reserve slots even when their labels follow positional values. */
function applyRectInsetPositionalArgs(
  p: Parser,
  result: InsetArgs,
  positional: Expr[],
): void {
  if (positional.length === 0) return;
  if (positional.length === 1 && !result.x && !result.y) {
    result.all = positional[0];
    return;
  }
  let next = 0;
  for (const value of positional) {
    while (next < SIDES.length && result[SIDES[next]] !== undefined) next++;
    const slot = SIDES[next++];
    if (!slot) {
      p.addError(
        'rect inset accepts at most five positional side values',
        value.span,
      );
      continue;
    }
    result[slot] = value;
  }
}
