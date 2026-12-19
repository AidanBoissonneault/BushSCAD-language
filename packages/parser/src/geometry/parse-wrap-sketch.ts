import type { Expr, WrapMode, WrapSketchPrimitive } from '@bushscad/ir';
import type { Parser } from '../core/parser.js';

const WRAP_MODES = ['ordered', 'convex', 'concave', 'smooth'] as const;
const WRAP_POSITIONAL_OPTIONS = ['rounded', 'tension', 'tolerance'] as const;

/** Only the first argument after points can reserve a bare word as a mode. */
export function parseWrapSketch(p: Parser): WrapSketchPrimitive {
  const start = p.advance().span;
  p.expect('LPAREN');
  const points = p.parseExpr();
  let mode: WrapMode = 'ordered';
  const options: { name: string; value: Expr }[] = [];

  let first = true;
  while (p.eat('COMMA') && !p.check('RPAREN', 'EOF')) {
    const named = p.parseNamedExprArg();
    if (named) addNamedWrapOption(p, options, ...named);
    else if (first) mode = parseWrapModeOrOption(p, options);
    else addPositionalWrapOption(p, options);
    first = false;
  }

  p.expect('RPAREN');
  return { kind: 'wrapSketch', points, mode, options, span: p.spanFrom(start) };
}

function parseWrapModeOrOption(
  p: Parser,
  options: { name: string; value: Expr }[],
): WrapMode {
  const modeToken = p.peek();
  const mode = WRAP_MODES.find((candidate) => candidate === modeToken.value);
  if (mode) {
    p.advance();
    return mode;
  }
  if (modeToken.kind === 'IDENT') {
    p.addError(
      `Unknown wrap mode '${modeToken.value}'. Expected ordered, convex, concave, or smooth.`,
      modeToken.span,
    );
    p.advance();
    return 'ordered';
  }
  addPositionalWrapOption(p, options);
  return 'ordered';
}

/** Reject invalid labels before they can occupy positional slots. */
function addNamedWrapOption(
  p: Parser,
  options: { name: string; value: Expr }[],
  name: string,
  value: Expr,
): void {
  if (
    !WRAP_POSITIONAL_OPTIONS.includes(
      name as (typeof WRAP_POSITIONAL_OPTIONS)[number],
    )
  ) {
    p.addError(
      `wrap() does not accept option '${name}'. Expected rounded, tension, or tolerance.`,
      value.span,
    );
    return;
  }
  if (options.some((option) => option.name === name)) {
    p.addError(`wrap() got duplicate argument '${name}'`, value.span);
    return;
  }
  options.push({ name, value });
}

/** Named options may already occupy any of the three slots. */
function addPositionalWrapOption(
  p: Parser,
  options: { name: string; value: Expr }[],
): void {
  const value = p.parseExpr();
  const name = WRAP_POSITIONAL_OPTIONS.find(
    (candidate) => !options.some((option) => option.name === candidate),
  );
  if (!name) {
    p.addError(
      'wrap() accepts rounded, tension, and tolerance options',
      value.span,
    );
    return;
  }
  options.push({ name, value });
}
