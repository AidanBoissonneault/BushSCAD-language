import type {
  FaceRef,
  FaceRefList,
  FaceRefSegment,
  PosRef,
  Expr,
  RepeatableSpatialRef,
  ObjectOperation,
} from '@bushscad/ir';
import type { Token } from '../core/token-types.js';
import type { Parser } from '../core/parser.js';
import {
  parseSpatialArgs,
  spatialArgsToRef,
} from '../geometry/parse-spatial-args.js';
import {
  appendOptionalIndexSegment,
  parseFaceRefCallSeg,
  parseCompoundSelector,
  appendReferenceSuffix,
  rejectRemovedReferenceCall,
} from './parse-ref-segments.js';
import { referenceNameSegment } from './reference-source-ranges.js';

/** Bare references share selector syntax but cannot expand groups or wildcards. */
export function parseFaceRefFromIdent(p: Parser, first: Token): FaceRef {
  const firstSeg = p.eat('LPAREN')
    ? parseFaceRefCallSeg(p, first)
    : referenceNameSegment(first);
  const segments: FaceRefSegment[] = [firstSeg];
  if (firstSeg.kind === 'name') appendOptionalIndexSegment(p, segments);
  appendReferenceSuffix(p, segments, 'bare');
  return { kind: 'faceRef', chain: segments, span: p.spanFrom(first.span) };
}

/** List suffixes apply to every member. Offsets cannot stand in for selectable faces. */
function parseFaceRefList(p: Parser): FaceRefList {
  const start = p.peek().span;
  p.expect('LBRACKET');
  const items: FaceRef[] = [];
  while (!p.check('RBRACKET', 'EOF')) {
    const before = p.peek();
    const item = parseSpatialRef(p);
    // Synthesized tokens can leave the cursor unchanged. Resume at the next selector or enclosing boundary.
    if (p.peek() === before && !p.check('COMMA')) {
      while (!p.check('AT_SIGN', 'RBRACKET', 'SEMICOLON', 'RBRACE', 'EOF'))
        p.advance();
      if (p.check('AT_SIGN')) continue;
      break;
    }
    if (item.kind === 'faceRef') {
      items.push(item);
    } else {
      p.addError('Selector lists only accept @ face references', item.span);
    }
    p.eat('COMMA');
  }
  p.expect('RBRACKET');
  if (items.length === 0) {
    p.addError(
      'Selector lists must contain at least one @ reference',
      p.spanFrom(start),
    );
  }
  const suffix: FaceRefSegment[] = [];
  appendReferenceSuffix(p, suffix, 'list');
  return { kind: 'faceRefList', items, suffix, span: p.spanFrom(start) };
}

/** Only placement contexts accept a list in place of a single spatial reference. */
export function parsePlacement(p: Parser): RepeatableSpatialRef {
  return p.check('LBRACKET') ? parseFaceRefList(p) : parseSpatialRef(p);
}

export function parsePlacementAsFaceRef(p: Parser): FaceRef | FaceRefList {
  const pl = parsePlacement(p);
  if (pl.kind === 'faceRef' || pl.kind === 'faceRefList') return pl;
  return { kind: 'faceRef', chain: [], span: pl.span };
}

/** The reserved plane keyword uses the same offset representation as an ordinary face. */
function parsePlaneSpatialRef(p: Parser, start: Token['span']): PosRef {
  p.advance();
  p.expect('LPAREN');
  const anchor = parseFaceRefFromIdent(p, p.expect('IDENT'));
  let offset: Expr | undefined;
  if (p.eat('COMMA')) {
    const named = p.parseNamedExprArg();
    if (named) {
      const [name, value] = named;
      if (name !== 'offset') {
        p.addError(`plane() does not accept argument '${name}'`, value.span);
      } else {
        offset = value;
      }
    } else {
      offset = p.parseExpr();
    }
  }
  p.expect('RPAREN');
  return { kind: 'pos', anchor, offset, span: p.spanFrom(start) };
}

/** Inline operations need a stable synthetic name so evaluation can recover their result. */
function parseSpatialRoot(
  p: Parser,
  segments: FaceRefSegment[],
): ObjectOperation | undefined {
  const compound = parseCompoundSelector(p);
  if (compound) {
    segments.push(compound);
  } else if (p.isObjectOperationStart()) {
    const operation = p.parseObjectOperationWithSuffix();
    segments.push({
      kind: 'name',
      value: inlineOperationRootName(operation),
      span: operation.span,
    });
    return operation;
  } else {
    const first = p.expect('IDENT');
    if (p.check('LPAREN')) rejectRemovedReferenceCall(p, first.value);
    segments.push(referenceNameSegment(first));
    appendOptionalIndexSegment(p, segments);
  }
}

function inlineOperationRootName(operation: ObjectOperation): string {
  const { file, line, col } = operation.span;
  return `\u0000inline:${file}:${line}:${col}`;
}

/** A dotted offset includes its opening parenthesis in the anchor span. A root offset starts after the anchor. */
export function parseSpatialRef(p: Parser): FaceRef | PosRef {
  const start = p.expect('AT_SIGN').span;
  if (p.check('PLANE')) return parsePlaneSpatialRef(p, start);
  const chain: FaceRefSegment[] = [];
  const inlineOperation = parseSpatialRoot(p, chain);
  const offset = appendReferenceSuffix(p, chain, 'spatial');
  const span = p.spanFrom(start);
  const face: FaceRef = inlineOperation
    ? { kind: 'faceRef', chain, inlineOperation, span }
    : { kind: 'faceRef', chain, span };
  if (offset === undefined && !p.eat('LPAREN')) return face;
  const args = parseSpatialArgs(p, offset ?? '');
  p.expect('RPAREN');
  return spatialArgsToRef(face, args, p.spanFrom(start));
}
