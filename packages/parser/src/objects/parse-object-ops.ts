import type {
  AnonymousObjDecl,
  ObjDecl,
  ObjFromCallDecl,
  AnchorDecl,
  ObjectOperation,
} from '@bushscad/ir';
import type { TokenKind } from '../core/token-types.js';
import type { Parser } from '../core/parser.js';
import { parseCutOp, solidTools } from '../geometry/parse-cut.js';
import { parseSpatialAnchor } from '../statements/parse-spatial-declarations.js';
import { parseWrapSuffix } from './parse-object-basics.js';
import {
  parseHeatsetInsertOp,
  parseHoleOp,
} from './parse-hardware-object-ops.js';
import { parseRadialOperation } from '../geometry/parse-radial-object-ops.js';

import {
  isSolidPrimitiveName,
  parseSolidPrimitiveOp,
} from '../geometry/parse-solid-primitives.js';

type ObjectOperationParser = (p: Parser) => ObjectOperation;
const operations: Partial<Record<TokenKind, ObjectOperationParser>> = {
  ...solidTools,
  CUT: parseCutOp,
  RADIAL_EXTRUDE: parseRadialOperation,
  RADIAL_CUT: parseRadialOperation,
};
/** Hardware and solid names are contextual so ordinary identifiers must remain available to callers. */
function operationParser(p: Parser): ObjectOperationParser | undefined {
  const token = p.peek();
  if (token.kind !== 'IDENT') return operations[token.kind];
  if (p.peek(1).kind !== 'LPAREN') return;
  if (token.value === 'hole') return parseHoleOp;
  if (token.value === 'heatset_insert') return parseHeatsetInsertOp;
  if (isSolidPrimitiveName(token.value)) return parseSolidPrimitiveOp;
}

/** Only direct operations admit an object-local anchor block. */
export function parseObj(p: Parser): ObjDecl | ObjFromCallDecl {
  const start = p.peek().span;
  p.advance();
  const nameToken = p.expect('IDENT');
  const name = nameToken.value;
  p.expect('ASSIGN');

  if (p.check('IDENT') && p.peek(1).kind === 'LPAREN' && !operationParser(p)) {
    const fnTok = p.advance();
    const call = p.parseFnCallFromIdent(fnTok);
    p.requireSemi();
    return {
      kind: 'objCall',
      name,
      nameSpan: nameToken.span,
      call,
      span: p.spanFrom(start),
    };
  }

  const operation = parseObjectOperationWithSuffix(p);

  const hasAnchorBlock = p.check('LBRACE');
  const anchors = hasAnchorBlock ? parseObjectAnchorBlock(p) : [];
  if (hasAnchorBlock) p.eatSemi();
  else p.requireSemi();
  return {
    kind: 'obj',
    name,
    nameSpan: nameToken.span,
    operation,
    anchors,
    span: p.spanFrom(start),
  };
}

export function isObjectOperationStart(p: Parser): boolean {
  return !!operationParser(p);
}

/** Unbound operations still need the same suffix and terminator rules as named objects. */
export function parseAnonymousObjectOperation(
  p: Parser,
): AnonymousObjDecl | null {
  const parser = operationParser(p);
  if (!parser) return null;
  const start = p.peek().span;
  const operation = withSuffix(p, parser(p));
  p.requireSemi();
  return { kind: 'anonymousObj', operation, span: p.spanFrom(start) };
}

/** Named objects and one-line references must reject the same invalid operations. */
function parseObjectOperation(p: Parser): ObjectOperation {
  const parser = operationParser(p);
  if (parser) return parser(p);
  p.fail(
    `Expected extrude, cut, sweep, revolve, radial_extrude, radial_cut, loft, hole, heatset_insert, or a solid primitive (or a function call), got ${p.peek().kind}`,
    p.peek().span,
  );
}

/** References and visible objects must agree on where a wrapped operation ends. */
export function parseObjectOperationWithSuffix(p: Parser): ObjectOperation {
  return withSuffix(p, parseObjectOperation(p));
}
/** Consume the suffix even when an inline wrap already takes precedence. */
function withSuffix(p: Parser, operation: ObjectOperation): ObjectOperation {
  if (operation.kind === 'extrude' || operation.kind === 'cut') {
    const suffixWrap = parseWrapSuffix(p);
    operation.wrap = operation.wrap || suffixWrap;
  }
  return operation;
}

function parseObjectAnchorBlock(p: Parser): AnchorDecl[] {
  p.expect('LBRACE');
  const anchors: AnchorDecl[] = [];
  while (!p.check('RBRACE', 'EOF')) {
    if (p.check('AT_SIGN')) {
      anchors.push(parseSpatialAnchor(p));
    } else {
      p.fail(`Expected @ anchor declaration, got ${p.peek().kind}`);
    }
  }
  p.expect('RBRACE');
  return anchors;
}
