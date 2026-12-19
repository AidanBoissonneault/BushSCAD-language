import type {
  CompactSketchDimensionDecl,
  CompactSketchParameter,
  CompactDimensionPrimitive,
  Expr,
  SketchPrimitive,
} from '@bushscad/ir';
import {
  compactDimensionPrimitiveOwnsReference,
  compactDimensionPrimitives,
} from '@bushscad/ir';
import type { Parser } from '../core/parser.js';

/** Only underscores defer a parameter. Keep the original span for editor replacement. */
export function markPlaceholder(
  primitive: CompactDimensionPrimitive,
  field: CompactSketchParameter,
  value: Expr,
): void {
  if (value.kind !== 'identifier' || value.name !== '_') return;
  primitive.dimensionPlaceholders ??= {};
  primitive.dimensionPlaceholders[field] = value.span;
}

/** Ordinary sketches need no ownership traversal. Leave assignments for other statements
 * when the sketch has no compact primitives. */
export function parseCompactSketchDimensions(
  p: Parser,
  sketchName: string,
  primitive: SketchPrimitive,
): void {
  if (!p.check('AT_SIGN')) return;
  const owners = compactDimensionPrimitives(primitive);
  while (owners.length > 0 && isDimensionStart(p, sketchName)) {
    const dimension = parseDimension(p, sketchName);
    const owner = uniqueOwner(owners, dimension);
    if (typeof owner === 'string') {
      p.addError(owner, dimension.span);
      continue;
    }
    owner.compactDimensions ??= [];
    owner.compactDimensions.push(dimension);
  }
}

/** Both references must belong to one primitive. A second match proves ambiguity. */
function uniqueOwner(
  owners: CompactDimensionPrimitive[],
  dimension: CompactSketchDimensionDecl,
): CompactDimensionPrimitive | string {
  let match: CompactDimensionPrimitive | undefined;
  for (const owner of owners) {
    if (
      !ownsReference(owner, dimension.target) ||
      !ownsReference(owner, dimension.ref)
    )
      continue;
    if (match)
      return `Compact dimension reference '${dimension.target}' is ambiguous`;
    match = owner;
  }
  return (
    match ??
    `No compact primitive owns dimension reference '${dimension.target}'`
  );
}

function ownsReference(
  owner: CompactDimensionPrimitive,
  ref: string | undefined,
): boolean {
  return (
    ref === undefined ||
    ref.startsWith('origin') ||
    compactDimensionPrimitiveOwnsReference(owner, ref)
  );
}

/** A right-hand spatial reference makes this an alias assignment instead of a measurement. */
function isDimensionStart(p: Parser, sketchName: string): boolean {
  if (!p.check('AT_SIGN')) return false;
  if (p.peek(1).kind === 'LPAREN') return true;
  if (
    p.peek(1).kind !== 'IDENT' ||
    p.peek(1).value !== sketchName ||
    p.peek(2).kind !== 'DOT'
  ) {
    return false;
  }
  let offset = 3;
  while (isLocalReferencePart(p.peek(offset).kind)) {
    offset += 1;
    if (p.peek(offset).kind !== 'DOT') break;
    offset += 1;
  }
  return (
    p.peek(offset).kind === 'ASSIGN' && p.peek(offset + 1).kind !== 'AT_SIGN'
  );
}

/** Retain the local reference and terminal property so paired measurements can bind later. */
function parseDimension(
  p: Parser,
  sketchName: string,
): CompactSketchDimensionDecl {
  const start = p.expect('AT_SIGN').span;
  const pair = p.eat('LPAREN');
  const target = parseLocalReference(p, sketchName);
  let ref: string | undefined;
  if (pair) {
    p.expect('COMMA');
    ref = parseLocalReference(p, sketchName);
    p.expect('RPAREN');
  }
  p.expect('ASSIGN');
  const value = p.parseExpr();
  const offset = p.eat('AT') ? p.parseExpr() : undefined;
  const name = p.eat('AS') ? p.expect('IDENT').value : undefined;
  p.requireSemi();
  const property = terminalReferencePart(target);
  return {
    kind: 'compactDimension',
    name,
    dimension: ref
      ? 'distance'
      : property === 'diameter'
        ? 'diameter'
        : property === 'radius'
          ? 'radius'
          : 'length',
    target,
    property,
    ref,
    value,
    offset,
    span: p.spanFrom(start),
  };
}

/** Only the current sketch prefix is redundant. Other qualifiers distinguish component labels. */
function parseLocalReference(p: Parser, sketchName: string): string {
  p.eat('AT_SIGN');
  let reference = p.expect('IDENT').value;
  while (p.eat('DOT')) reference += `.${parseLocalReferencePart(p)}`;
  const prefix = `${sketchName}.`;
  return reference.startsWith(prefix)
    ? reference.slice(prefix.length)
    : reference;
}

function parseLocalReferencePart(p: Parser): string {
  const token = p.eat('IDENT', 'RADIUS');
  return token?.value ?? p.expect('IDENT').value;
}

function isLocalReferencePart(kind: string): boolean {
  return kind === 'IDENT' || kind === 'RADIUS';
}

function terminalReferencePart(reference: string): string {
  return reference.slice(reference.lastIndexOf('.') + 1);
}
