import { parseAxisArguments } from './parse-axis-arguments.js';
import type {
  ASTSourceSpan,
  Expr,
  TransformOp,
  TransformStmt,
} from '@bushscad/ir';
import type { Parser } from '../../core/parser.js';
import {
  fixedCallArgs,
  tryParseNamedCallArg,
} from '../../expressions/parse-call-arguments.js';
import {
  expectName,
  parseObjectTargetName,
} from '../../expressions/parse-names.js';
import { parseAxisRef } from '../../references/parse-axis-ref.js';

/** Parse duplicates before reporting them so errors inside the value come first. */
function first<T>(
  p: Parser,
  current: T | null,
  value: T,
  span: ASTSourceSpan,
  call: string,
  slot: string,
): T {
  if (current === null) return value;
  p.addError(`${call}() got duplicate argument '${slot}'`, span);
  return current;
}

const parseTransformArgs = fixedCallArgs<
  Pick<TransformStmt, 'target' | 'operation'>
>('transform', {
  target: [parseObjectTargetName, 'target', 'object'],
  operation: [parseTransformOperation, 'operation', 'op'],
});

/** Keep the outer target independent of the nested operation's arguments. */
export function parseTransform(p: Parser): TransformStmt {
  const start = p.advance().span;
  p.expect('LPAREN', 'transform syntax is transform(target, operation)');
  const args = parseTransformArgs(p);
  p.expect('RPAREN');
  p.requireSemi();
  const span = p.spanFrom(start);
  if (!args.target) p.addError('transform() requires target', span);
  if (!args.operation) p.addError('transform() requires operation', span);
  return {
    kind: 'transform',
    target: args.target ?? '',
    operation: args.operation ?? {
      kind: 'translate',
      x: null,
      y: null,
      z: null,
    },
    span,
  };
}

/** The inner call owns its delimiters so a trailing comma cannot consume outer arguments. */
function parseTransformOperation(p: Parser): TransformOp {
  const name = expectName(p, 'Expected transform operation').value;
  p.expect('LPAREN');
  let op: TransformOp;
  switch (name) {
    case 'rotate':
      op = parseRotate(p);
      break;
    case 'translate':
      op = parseTranslate(p);
      break;
    case 'scale':
      op = parseScale(p);
      break;
    default:
      return p.fail(`Unknown transform operation '${name}'`, p.peek().span);
  }
  p.expect('RPAREN');
  return op;
}

type Rotation = {
  angle: Expr | null;
  around: ReturnType<typeof parseAxisRef> | null;
};

function around(span: ASTSourceSpan, p: Parser, args: Rotation): void {
  args.around = first(
    p,
    args.around,
    parseAxisRef(p),
    span,
    'rotate',
    'around',
  );
}
const rotationLabels = {
  around,
  axis: around,
  angle(span: ASTSourceSpan, p: Parser, args: Rotation) {
    args.angle = first(p, args.angle, p.parseExpr(), span, 'rotate', 'angle');
  },
};

/** Only a positional angle permits an inline axis. It competes with both axis labels. */
function parsePositionalRotation(p: Parser, args: Rotation): void {
  if (args.angle === null) {
    args.angle = p.parseExpr();
    if (p.eat('AROUND')) around(p.peek().span, p, args);
  } else if (args.around === null) args.around = parseAxisRef(p);
  else {
    const extra = p.parseExpr();
    p.addError('rotate() accepts at most 2 positional arguments', extra.span);
  }
}

/** Missing components default to zero degrees or the Z axis so later diagnostics still have a complete operation. */
function parseRotate(p: Parser): TransformOp {
  const args: Rotation = { angle: null, around: null };
  while (!p.check('RPAREN', 'EOF')) {
    if (!tryParseNamedCallArg(p, 'rotate', rotationLabels, p, args)) {
      parsePositionalRotation(p, args);
    }
    if (!p.eat('COMMA')) break;
  }
  const span = p.peek().span;
  if (!args.angle) p.addError('rotate() requires angle', span);
  if (!args.around) p.addError('rotate() requires around axis', span);
  return {
    kind: 'rotate',
    angle: args.angle ?? { kind: 'number', value: 0, span },
    around: args.around ?? 'z',
  };
}

/** Translation has no single-angle overload, so empty axes stay null. */
function parseTranslate(p: Parser): TransformOp {
  const op: Extract<TransformOp, { kind: 'translate' }> = {
    kind: 'translate',
    x: null,
    y: null,
    z: null,
  };
  parseAxisArguments(p, 'translate', op);
  return op;
}

type ScaleArgs = { factor: Expr | null };
const scaleLabels = {
  factor(span: ASTSourceSpan, p: Parser, args: ScaleArgs) {
    args.factor = first(p, args.factor, p.parseExpr(), span, 'scale', 'factor');
  },
};

/** Duplicate labels point at the label, while duplicate positional values highlight the expression. */
function parseScale(p: Parser): TransformOp {
  const args: ScaleArgs = { factor: null };
  while (!p.check('RPAREN', 'EOF')) {
    if (!tryParseNamedCallArg(p, 'scale', scaleLabels, p, args)) {
      const value = p.parseExpr();
      args.factor = first(p, args.factor, value, value.span, 'scale', 'factor');
    }
    if (!p.eat('COMMA')) break;
  }
  const span = p.peek().span;
  if (!args.factor) p.addError('scale() requires factor', span);
  return {
    kind: 'scale',
    factor: args.factor ?? { kind: 'number', value: 1, span },
  };
}
