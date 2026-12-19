import type { Expr } from '@bushscad/ir';
import type { Parser } from '../core/parser.js';
import type { Token } from '../core/token-types.js';

type ParsedLinePoints =
  | { kind: 'explicit'; start: [Expr, Expr]; end: [Expr, Expr] }
  | { kind: 'inferred'; end: [Expr, Expr] }
  | { kind: 'invalid' };

/** Two scalar coordinates denote one endpoint. Two explicit endpoints require tuples. */
export function parseLinePoints(args: Expr[]): ParsedLinePoints {
  if (args.length === 1 && isPointExpr(args[0])) {
    return { kind: 'inferred', end: pointFromExpr(args[0]) };
  }
  if (args.length === 2 && isPointExpr(args[0]) && isPointExpr(args[1])) {
    return {
      kind: 'explicit',
      start: pointFromExpr(args[0]),
      end: pointFromExpr(args[1]),
    };
  }
  if (args.length === 2 && !args.some(isPointExpr)) {
    return { kind: 'inferred', end: [args[0], args[1]] };
  }
  return { kind: 'invalid' };
}

/** Four scalars usually mean the author omitted both endpoint tuple delimiters. */
export function linePointError(args: Expr[]): string {
  if (args.length === 4) {
    return 'line() with two points must use point tuples: line((x1, y1), (x2, y2)). Use line(x, y) or line((x, y)) for one cursor endpoint.';
  }
  return 'line() in path() expects line((x1, y1), (x2, y2)), line(x, y), or line((x, y)).';
}

/** Leave the closing token for callers that attach errors to it. */
export function parseExprList(p: Parser): Expr[] {
  const args: Expr[] = [];
  while (!p.check('RPAREN', 'EOF')) {
    args.push(p.parseExpr());
    if (!p.eat('COMMA')) break;
  }
  return args;
}

/** Invalid endpoints need a complete coordinate pair for later recovery. */
export function missingPoint(p: Parser): [Expr, Expr] {
  const span = p.peek().span;
  return [
    { kind: 'number', value: 0, span },
    { kind: 'number', value: 0, span },
  ];
}

type Point = [Expr, Expr];
type Direction = 'cw' | 'ccw';
type ArcValues = {
  start?: Expr;
  end?: Expr;
  radius?: Expr;
  direction?: Direction | null;
  tuples: Point[];
  values: Expr[];
};
type Endpoints = { start?: Point; end?: Point; radius?: Expr };

/** A late endpoint label can change which end a single positional tuple denotes. */
export function parseArcArgs(p: Parser) {
  const args: ArcValues = { tuples: [], values: [] };
  while (!p.check('RPAREN', 'EOF')) {
    parseArcValue(p, args);
    if (!p.eat('COMMA')) break;
  }
  const points = positionalPoints(args);
  if (!points) return null;
  const end = tuplePoint(args.end) ?? points.end;
  if (!end) return null;
  return {
    start: tuplePoint(args.start) ?? points.start,
    end,
    radius: args.radius ?? points.radius,
    direction: args.direction ?? 'ccw',
  };
}

/** Bare direction words take precedence over expression and label parsing. */
function parseArcValue(p: Parser, args: ArcValues): void {
  const token = p.peek();
  const direction = bareDirection(token);
  if (direction) {
    p.advance();
    setDirection(p, args, direction, token.span);
    return;
  }
  const named = p.parseNamedExprArg();
  if (named) {
    bindArcLabel(p, args, ...named);
    return;
  }
  const value = p.parseExpr();
  if (isPointExpr(value)) args.tuples.push(pointFromExpr(value));
  else args.values.push(value);
}

/** An invalid direction still occupies the slot, but recovery defaults to counterclockwise. */
function setDirection(
  p: Parser,
  args: ArcValues,
  direction: Direction | undefined,
  span: Token['span'],
): void {
  if (args.direction !== undefined) {
    p.addError("arc() got duplicate argument 'direction'", span);
    return;
  }
  if (!direction) p.addError("arc() direction must be 'cw' or 'ccw'", span);
  args.direction = direction ?? null;
}

/** Canonical labels make aliases compete for the same first value. */
function bindArcLabel(
  p: Parser,
  args: ArcValues,
  name: string,
  expr: Expr,
): void {
  if (name === 'direction')
    return setDirection(p, args, directionExpr(expr), expr.span);
  const slot = canonicalArcArgName(name);
  if (!slot) p.addError(`arc() does not accept argument '${name}'`, expr.span);
  else if (args[slot])
    p.addError(`arc() got duplicate argument '${slot}'`, expr.span);
  else args[slot] = expr;
}

/** Tuple calls allow only one scalar radius. Scalar-only calls group coordinates in pairs. */
function positionalPoints(args: ArcValues): Endpoints | null {
  const { tuples, values } = args;
  if (tuples.length) {
    if (tuples.length > 2 || values.length > 1) return null;
    if (tuples.length === 2)
      return { start: tuples[0], end: tuples[1], radius: values[0] };
    if (args.end && !args.start) return { start: tuples[0], radius: values[0] };
    return { end: tuples[0], radius: values[0] };
  }
  return scalarPoints(values);
}

/** An odd final scalar supplies the radius after one or two coordinate pairs. */
function scalarPoints(values: Expr[]): Endpoints | null {
  switch (values.length) {
    case 0:
      return {};
    case 2:
    case 3:
      return { end: [values[0], values[1]], radius: values[2] };
    case 4:
    case 5:
      return {
        start: [values[0], values[1]],
        end: [values[2], values[3]],
        radius: values[4],
      };
    default:
      return null;
  }
}

function canonicalArcArgName(name: string): 'start' | 'end' | 'radius' | null {
  if (name === 'start' || name === 'from') return 'start';
  if (name === 'end' || name === 'to') return 'end';
  if (name === 'radius' || name === 'r') return 'radius';
  return null;
}

function tuplePoint(expr: Expr | undefined): [Expr, Expr] | undefined {
  return expr && isPointExpr(expr) ? pointFromExpr(expr) : undefined;
}

function directionExpr(expr: Expr): 'cw' | 'ccw' | undefined {
  if (expr.kind !== 'identifier') return undefined;
  if (expr.name === 'cw' || expr.name === 'clockwise') return 'cw';
  if (expr.name === 'ccw' || expr.name === 'counterclockwise') return 'ccw';
  return undefined;
}

function bareDirection(token: Token): Direction | undefined {
  if (token.kind === 'CLOCKWISE') return 'cw';
  if (token.kind === 'COUNTERCLOCKWISE') return 'ccw';
  if (token.kind === 'IDENT' && (token.value === 'cw' || token.value === 'ccw'))
    return token.value;
}

function isPointExpr(expr: Expr): expr is Extract<Expr, { kind: 'tuple' }> {
  return expr.kind === 'tuple';
}

function pointFromExpr(expr: Extract<Expr, { kind: 'tuple' }>): [Expr, Expr] {
  return [expr.x, expr.y];
}
