import type { ASTSourceSpan, Expr } from '@bushscad/ir';
import type { Parser } from '../../core/parser.js';

const AXES = ['x', 'y', 'z'] as const;
const OVERFLOW = {
  rotate: 'rotate() accepts at most 3 axis values',
  translate: 'translate() accepts at most 3 positional arguments',
};
type Command = keyof typeof OVERFLOW;
type Axes = Record<(typeof AXES)[number], Expr | null>;

/** A single positional rotation uses the default axis. Any label, even an invalid one,
 * commits the call to the explicit axes form, represented here by a null count. */
export function parseAxisArguments(
  p: Parser,
  command: Command,
  axes: Axes,
): number | null {
  let hasLabel = false;
  let next = 0;
  while (!p.check('RPAREN', 'EOF')) {
    const token = p.peek();
    const named = p.parseNamedExprArg();
    if (named) {
      hasLabel = true;
      bindNamedAxis(p, command, axes, named, token.span);
    } else {
      const value = p.parseExpr();
      while (next < AXES.length && axes[AXES[next]] !== null) next++;
      const axis = AXES[next++];
      if (axis) axes[axis] = value;
      else p.addError(OVERFLOW[command], value.span);
    }
    if (!p.eat('COMMA')) break;
  }
  return hasLabel ? null : next;
}

/** Rotation errors highlight the value, while translation errors highlight the label. */
function bindNamedAxis(
  p: Parser,
  command: Command,
  axes: Axes,
  named: [string, Expr],
  labelSpan: ASTSourceSpan,
): void {
  const [name, value] = named;
  const span = command === 'rotate' ? value.span : labelSpan;
  if (name !== 'x' && name !== 'y' && name !== 'z')
    p.addError(`Unknown ${command} axis '${name}'`, span);
  else if (axes[name] !== null)
    p.addError(`${command}() got duplicate argument '${name}'`, span);
  else axes[name] = value;
}
