import type { Expr, WordPrimitive } from '@bushscad/ir';
import type { Parser } from '../core/parser.js';
import {
  isBareOriginToken,
  parseBareOrigin,
  parseOriginExpr,
} from './parse-sketch-origin.js';

type WordOptions = Partial<
  Pick<WordPrimitive, 'size' | 'font' | 'origin' | 'placement' | 'align'>
>;
type Alignment = NonNullable<WordPrimitive['align']>;

/** Apply defaults after binding so explicitly supplied defaults still reserve their slots. */
export function parseWord(p: Parser): WordPrimitive {
  const start = p.advance().span;
  p.expect('LPAREN');
  const text = p.parseExpr();
  const state: WordOptions = {};
  while (p.eat('COMMA') && !p.check('RPAREN', 'EOF')) parseWordArg(p, state);
  p.expect('RPAREN');
  return {
    kind: 'word',
    text,
    size: state.size ?? { kind: 'number', value: 8, span: start },
    font: state.font,
    align: state.align ?? 'center',
    origin: state.origin,
    placement: state.placement,
    span: p.spanFrom(start),
  };
}

/** Bare center denotes the origin before alignment. Labels remove that ambiguity. */
function parseWordArg(p: Parser, state: WordOptions): void {
  const arg = p.parseNamedExprArg();
  if (arg) {
    const [name, value] = arg;
    const bind = WORD_LABELS[name];
    if (bind) bind(p, state, value);
    else p.addError(`word() does not accept argument '${name}'`, value.span);
  } else if (isBareOriginToken(p)) {
    const span = p.peek().span;
    const origin = parseBareOrigin(p);
    if (state.origin)
      p.addError("word() got duplicate argument 'origin'", span);
    else state.origin = origin;
  } else if (p.check('AT_SIGN')) {
    const face = p.parseSpatialRef();
    if (state.placement)
      p.addError("word() got duplicate argument 'placement'", face.span);
    else state.placement = { mode: 'on', face };
  } else parseWordValue(p, state);
}

/** Alignment keywords never consume the positional size or font slots. */
function parseWordValue(p: Parser, state: WordOptions): void {
  const token = p.peek();
  if (
    token.kind === 'IDENT' &&
    (token.value === 'left' || token.value === 'right')
  ) {
    p.advance();
    assignWordAlign(p, state, token.value, p.peek().span);
    return;
  }
  const value = p.parseExpr();
  if (!state.size) state.size = value;
  else if (!state.font) state.font = value;
  else
    p.addError(
      'word() accepts text, optional size, font, alignment, origin, and placement',
      value.span,
    );
}

type WordBinder = (p: Parser, state: WordOptions, value: Expr) => void;
const WORD_LABELS: Record<string, WordBinder> = {
  size(p, state, value) {
    if (state.size)
      p.addError("word() got duplicate argument 'size'", value.span);
    else state.size = value;
  },
  font(p, state, value) {
    if (state.font)
      p.addError("word() got duplicate argument 'font'", value.span);
    else state.font = value;
  },
  origin(p, state, value) {
    if (state.origin)
      p.addError("word() got duplicate argument 'origin'", value.span);
    else state.origin = parseOriginExpr(p, 'word', value);
  },
  align(p, state, value) {
    assignWordAlign(
      p,
      state,
      parseWordAlign(p, value, state.align ?? 'center'),
      value.span,
    );
  },
};

/** Validate a repeated alignment before reporting the duplicate, preserving diagnostic order. */
function assignWordAlign(
  p: Parser,
  state: WordOptions,
  value: Alignment,
  span: Expr['span'],
): void {
  if (state.align) p.addError("word() got duplicate argument 'align'", span);
  else state.align = value;
}

function parseWordAlign(p: Parser, val: Expr, fallback: Alignment): Alignment {
  const value =
    val.kind === 'identifier'
      ? val.name
      : val.kind === 'string'
        ? val.value
        : '';
  if (value === 'center' || value === 'left' || value === 'right') return value;
  p.addError("word() align must be 'center', 'left', or 'right'", val.span);
  return fallback;
}
