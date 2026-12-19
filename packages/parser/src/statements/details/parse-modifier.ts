import type {
  Expr,
  RepeatableFaceRef,
  FilletDetail,
  ChamferDetail,
  DraftDetail,
} from '@bushscad/ir';
import type { Parser } from '../../core/parser.js';
import { tryParseNamedCallArg } from '../../expressions/parse-call-arguments.js';

type DetailCallName = 'fillet' | 'chamfer' | 'draft';
type Args = { target?: RepeatableFaceRef; value?: Expr };

/** Bind each modifier's label and diagnostic once. Calls share grammar but produce distinct AST fields. */
function modifier(
  operation: DetailCallName,
  valueName: 'radius' | 'offset' | 'angle',
  usage: string,
) {
  function target(span: Expr['span'], p: Parser, args: Args) {
    const ref = parseModifierTarget(p, operation);
    if (args.target)
      p.addError(`${operation}() got duplicate argument 'target'`, span);
    else args.target = ref;
  }
  const handlers = {
    target,
    object: target,
    [valueName]: (span: Expr['span'], p: Parser, args: Args) => {
      const value = p.parseExpr();
      if (args.value)
        p.addError(
          `${operation}() got duplicate argument '${valueName}'`,
          span,
        );
      else args.value = value;
    },
  };
  function positional(p: Parser, args: Args): void {
    if (!args.target) args.target = parseModifierTarget(p, operation);
    else if (!args.value) args.value = p.parseExpr();
    else
      p.addError(
        `${operation}() accepts only a target and ${valueName}`,
        p.parseExpr().span,
      );
  }

  return (p: Parser): FilletDetail | ChamferDetail | DraftDetail => {
    const start = p.advance().span;
    p.expect('LPAREN', usage);
    const args: Args = {};
    while (!p.check('RPAREN', 'EOF')) {
      if (!tryParseNamedCallArg(p, operation, handlers, p, args))
        positional(p, args);
      if (!p.eat('COMMA')) break;
    }
    const at = p.peek().span;
    if (!args.target) {
      p.addError(`${operation}() requires a target`, at);
      args.target = { kind: 'faceRef', chain: [], span: at };
    }
    if (!args.value) {
      p.addError(`${operation}() requires ${valueName}`, at);
      args.value = { kind: 'number', value: 0, span: at };
    }
    p.expect('RPAREN');
    p.requireSemi();
    const span = p.spanFrom(start);
    if (operation === 'fillet')
      return { kind: operation, target: args.target, radius: args.value, span };
    if (operation === 'chamfer')
      return { kind: operation, target: args.target, offset: args.value, span };
    return { kind: operation, target: args.target, angle: args.value, span };
  };
}
export const parseFillet = modifier(
  'fillet',
  'radius',
  'Use fillet(@target, radius)',
);
export const parseChamfer = modifier(
  'chamfer',
  'offset',
  'Use chamfer(@target, offset)',
);
export const parseDraft = modifier(
  'draft',
  'angle',
  'Use draft(@target.face, angle)',
);

/** A placement offset cannot identify a feature. Keep the anchor for downstream diagnostics. */
function parseModifierTarget(
  p: Parser,
  modifierName: DetailCallName,
): RepeatableFaceRef {
  if (!p.check('AT_SIGN', 'LBRACKET')) {
    p.fail(`${modifierName}(...) expects an @ reference target`, p.peek().span);
  }
  const target = p.parsePlacement();
  if (target.kind === 'faceRef' || target.kind === 'faceRefList') return target;
  p.addError(
    `${modifierName}(...) target cannot include placement offsets`,
    target.span,
  );
  return Array.isArray(target.anchor)
    ? { kind: 'faceRef', chain: [], span: target.span }
    : target.anchor;
}
