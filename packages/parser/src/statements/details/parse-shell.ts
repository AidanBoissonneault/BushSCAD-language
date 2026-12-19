import type { Expr, ShellDetail } from '@bushscad/ir';
import type { Parser } from '../../core/parser.js';
import { parseObjectTargetName } from '../../expressions/parse-names.js';
import { tryParseNamedCallArg } from '../../expressions/parse-call-arguments.js';

type Args = Partial<Pick<ShellDetail, 'target' | 'thickness' | 'openFaces'>>;

/** An empty face list still reserves the open slot. Only an omitted argument can be filled later. */
export function parseShell(p: Parser): ShellDetail {
  const start = p.advance().span;
  p.expect('LPAREN', 'Use shell(target, thickness, open: face)');
  const args: Args = {};
  while (!p.check('RPAREN', 'EOF')) {
    if (!tryParseNamedCallArg(p, 'shell', handlers, p, args))
      positional(p, args);
    if (!p.eat('COMMA')) break;
  }
  const at = p.peek().span;
  if (args.target === undefined) p.addError('shell() requires a target', at);
  if (!args.thickness) p.addError('shell() requires thickness', at);
  p.expect('RPAREN');
  p.requireSemi();
  return {
    kind: 'shell',
    target: args.target ?? '',
    thickness: args.thickness ?? { kind: 'number', value: 0, span: at },
    openFaces: args.openFaces ?? [],
    span: p.spanFrom(start),
  };
}

function positional(p: Parser, args: Args): void {
  if (args.target === undefined) args.target = parseObjectTargetName(p);
  else if (!args.thickness) args.thickness = p.parseExpr();
  else if (!args.openFaces)
    args.openFaces = parseOpenFaceNames(p, p.parseExpr());
  else
    p.addError(
      'shell() accepts a target, thickness, and optional open faces',
      p.parseExpr().span,
    );
}

function target(span: Expr['span'], p: Parser, args: Args) {
  const name = parseObjectTargetName(p);
  if (args.target !== undefined)
    p.addError("shell() got duplicate argument 'target'", span);
  else args.target = name;
}

/** Consume duplicate expressions but validate face labels only for the accepted list. */
function open(span: Expr['span'], p: Parser, args: Args) {
  const value = p.parseExpr();
  if (args.openFaces) p.addError("shell() got duplicate argument 'open'", span);
  else args.openFaces = parseOpenFaceNames(p, value);
}
const handlers = {
  target,
  object: target,
  open,
  faces: open,
  thickness(span: Expr['span'], p: Parser, args: Args) {
    const value = p.parseExpr();
    if (args.thickness)
      p.addError("shell() got duplicate argument 'thickness'", span);
    else args.thickness = value;
  },
};

function parseOpenFaceNames(p: Parser, value: Expr): string[] {
  const values = value.kind === 'list' ? value.items : [value];
  const faces: string[] = [];
  for (const item of values) {
    if (item.kind === 'identifier') faces.push(item.name);
    else if (item.kind === 'string') faces.push(item.value);
    else p.addError('shell() open faces must be face labels', item.span);
  }
  return faces;
}
