import type { FaceRefSegment } from '@bushscad/ir';
import type { Parser } from '../core/parser.js';
import { referenceSpan } from './reference-source-ranges.js';

/** Keep the optional crossing index outside the delimiter range so either can be edited independently. */
export function parseEdgeIntersectionSegment(
  p: Parser,
): Extract<FaceRefSegment, { kind: 'edgeIntersection' }> {
  const start = p.expect('LPAREN');
  const first = parseIntersectionOperand(
    p,
    'Expected first named edge in intersection',
  );
  p.expect('COMMA', 'Expected comma between intersecting edge names');
  const second = parseIntersectionOperand(
    p,
    'Expected second named edge in intersection',
  );
  const end = p.expect('RPAREN');
  const delimiterSpan = referenceSpan(start.span, end.span);
  const indexed = parseOptionalIntersectionIndex(p);
  return {
    kind: 'edgeIntersection',
    edges: [first.value, second.value],
    memberSpans: [first.span, second.span],
    delimiterSpan,
    ...(indexed ?? {}),
    span: indexed?.indexSpan
      ? referenceSpan(start.span, indexed.indexSpan)
      : delimiterSpan,
  };
}

function parseIntersectionOperand(
  p: Parser,
  message: string,
): { value: string; span: FaceRefSegment['span'] } {
  const first = p.expect('IDENT', message);
  let value = first.value;
  let last = first;
  while (p.check('DOT') && p.peek(1).kind === 'IDENT') {
    p.advance();
    last = p.advance();
    value += '.' + last.value;
  }
  return {
    value,
    span: last === first ? first.span : referenceSpan(first.span, last.span),
  };
}

function parseOptionalIntersectionIndex(
  p: Parser,
): { index: number; indexSpan: FaceRefSegment['span'] } | null {
  if (!p.check('LBRACKET') || p.peek(1).kind !== 'NUMBER') return null;
  const start = p.advance();
  const value = p.advance();
  const end = p.expect('RBRACKET');
  return {
    index: Math.trunc(Number(value.value)),
    indexSpan: referenceSpan(start.span, end.span),
  };
}
