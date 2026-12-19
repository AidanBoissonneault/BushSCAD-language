import type {
  ASTSourceSpan,
  ConstraintDecl,
  ConstraintKind,
  Expr,
  SketchDimensionAxis,
  SketchDimensionDecl,
} from '@bushscad/ir';
import type { Parser } from '../core/parser.js';
import { expectName, isNameToken } from '../expressions/parse-names.js';
import { parsePointTuple2 } from './parse-sketch-points.js';

type ConstraintParts = {
  constraint: ConstraintKind;
  target: string;
  property?: string;
  ref?: string;
  axis?: SketchDimensionAxis;
  value?: Expr;
  label?: [Expr, Expr];
};

const DIMENSIONS: Record<string, SketchDimensionDecl['dimension']> = {
  length: 'length',
  distance: 'distance',
  angle: 'angle',
  radius: 'radius',
  diameter: 'diameter',
};

const CONSTRAINTS: Record<string, ConstraintKind> = {
  horizontal: 'horizontal',
  vertical: 'vertical',
  parallel: 'parallel',
  perpendicular: 'perpendicular',
  tangent: 'tangent',
  equal: 'equal',
  symmetric: 'symmetric',
  fixed: 'fixed',
  coincident: 'coincident',
  midpoint: 'midpoint',
  ...DIMENSIONS,
};

/** Reference dimensions must stay out of the solver's driving constraints. */
export function parseSketchConstraintOrDimension(
  p: Parser,
  constraints: ConstraintDecl[],
  dimensions: SketchDimensionDecl[],
): boolean {
  const token = p.peek();
  if (
    token.kind === 'IDENT' &&
    token.value === 'constraint' &&
    p.peek(1).kind === 'LPAREN'
  )
    constraints.push(parseConstraintCall(p));
  else if (token.kind === 'DIMENSION') dimensions.push(parseDimensionDecl(p));
  else if (token.kind === 'CONSTRAIN') consumeLegacyConstrain(p);
  else return false;
  return true;
}

/** Keep the original kind fallback so malformed calls still produce usable constraint nodes. */
function parseConstraintCall(p: Parser): ConstraintDecl {
  const start = p.advance().span;
  p.expect('LPAREN');
  const target = parseReference(p);
  p.expect('COMMA');
  const kind = expectName(p).value;
  const constraint = CONSTRAINTS[kind];
  if (!constraint) p.addError(`Unknown constraint kind '${kind}'`, start);
  const parts: ConstraintParts = {
    constraint: constraint ?? 'horizontal',
    target,
  };
  if (p.eat('COMMA')) {
    parseConstraintValue(p, parts);
    while (p.eat('COMMA')) parseConstraintOption(p, parts);
  }
  p.expect('RPAREN');
  const name = parseOptionalDimensionName(p);
  return { kind: 'constraint', name, ...parts, span: p.spanFrom(start) };
}

/** Stop at the next path delimiter so the migration error does not hide subsequent items. */
function consumeLegacyConstrain(p: Parser): void {
  const start = p.advance().span;
  p.addError(
    'Old constrain syntax has been removed. Use constraint(target, type, ...) instead.',
    start,
  );
  while (!p.check('EOF', 'COMMA', 'SEMICOLON', 'RBRACE', 'RPAREN')) p.advance();
}

/** Distance always needs a second reference. Angle accepts either a reference or an absolute value. */
function parseConstraintValue(p: Parser, parts: ConstraintParts): void {
  const { constraint, target } = parts;
  if (Object.hasOwn(DIMENSIONS, constraint)) {
    if (
      constraint === 'distance' ||
      (constraint === 'angle' && isRelativeAngleStart(p))
    ) {
      parts.ref = parseReference(p);
      p.expect('COMMA');
    }
    parts.value = p.parseExpr();
    parts.property = constraint;
  } else if (
    constraint === 'fixed' ||
    !Object.hasOwn(CONSTRAINTS, constraint)
  ) {
    p.addError(
      `constraint(${target}, ${constraint}) does not accept another positional argument`,
      p.peek().span,
    );
    p.parseExpr();
  } else parts.ref = parseReference(p);
}

/** Invalid repeated axes cannot erase a valid axis. Duplicate labels still consume their coordinates. */
function parseConstraintOption(p: Parser, parts: ConstraintParts): void {
  const token = p.peek();
  if (token.kind === 'IDENT' && token.value === 'axis') {
    const axis = parseAxis(p, parts.constraint, 'constraints');
    if (axis) parts.axis = axis;
    return;
  }
  if (parts.label)
    p.addError('Constraint label is already specified', token.span);
  if (token.kind === 'AT' || (token.kind === 'IDENT' && token.value === 'at')) {
    p.advance();
    p.expect('COLON');
  }
  const label = parsePointTuple2(p);
  parts.label ??= label;
}

/** A comma after the complete reference distinguishes a relative angle from a variable expression. */
function isRelativeAngleStart(p: Parser): boolean {
  if (!isNameToken(p.peek())) return false;
  if (p.peek(1).kind === 'COMMA') return true;
  return (
    p.peek(1).kind === 'DOT' &&
    isNameToken(p.peek(2)) &&
    p.peek(3).kind === 'COMMA'
  );
}

function parseReference(p: Parser): string {
  let name = expectName(p).value;
  if (p.eat('DOT')) name = `${name}.${expectName(p).value}`;
  return name;
}

function parseOptionalDimensionName(p: Parser): string | undefined {
  return p.eat('AS') ? expectName(p).value : undefined;
}

/** Endpoint-qualified targets retain their suffix so display dimensions can select individual points. */
function parseDimensionDecl(p: Parser): SketchDimensionDecl {
  const start = p.advance().span;
  let target = expectName(p).value;
  let property = expectDimensionProperty(p, start);
  if (property === 'start' || property === 'end') {
    target = `${target}.${property}`;
    property = expectDimensionProperty(p, start);
  }
  const kind = DIMENSIONS[property];
  if (!kind) p.addError(`Unknown dimension property '${property}'`, start);
  const dimension = kind ?? 'length';
  const ref = parseDimensionRef(p, dimension);
  const axis =
    p.peek().kind === 'IDENT' && p.peek().value === 'axis'
      ? parseAxis(p, dimension, 'dimensions')
      : undefined;
  p.expect('AT');
  const label = parsePointTuple2(p);
  const name = parseOptionalDimensionName(p);
  return {
    kind: 'dimension',
    name,
    dimension,
    target,
    property,
    ref,
    axis,
    label,
    span: p.spanFrom(start),
  };
}

/** Axis projection only has meaning for distances in either annotation grammar. */
function parseAxis(
  p: Parser,
  dimension: string,
  context: 'constraints' | 'dimensions',
): SketchDimensionAxis | undefined {
  const span = p.advance().span;
  p.expect('COLON');
  const value = expectName(p).value;
  if (dimension !== 'distance') {
    p.addError(`Only distance ${context} accept an axis option`, span);
    return undefined;
  }
  if (value !== 'x' && value !== 'y') {
    p.addError("Distance axis must be 'x' or 'y'", span);
    return undefined;
  }
  return value;
}

function parseDimensionRef(
  p: Parser,
  dimension: SketchDimensionDecl['dimension'],
): string | undefined {
  if (
    (dimension !== 'distance' && dimension !== 'angle') ||
    p.peek().kind !== 'IDENT' ||
    p.peek().value !== 'to'
  ) {
    return undefined;
  }
  p.advance();
  return parseReference(p);
}

function expectDimensionProperty(
  p: Parser,
  fallbackSpan: ASTSourceSpan,
): string {
  p.expect('DOT');
  const token = expectName(p);
  if (token.value) return token.value;
  p.addError('Expected dimension property', fallbackSpan);
  return 'length';
}
