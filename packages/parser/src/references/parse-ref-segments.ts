import {
  isRemovedReferenceSelectorCall,
  type FaceRefSegment,
} from '@bushscad/ir';
import type { Parser } from '../core/parser.js';
import type { Token } from '../core/token-types.js';
import {
  referenceNameSegment,
  referenceSpan,
} from './reference-source-ranges.js';
import { parseEdgeIntersectionSegment } from './parse-edge-intersection.js';

/** Omit namedArgs for legacy single-argument selectors so their AST shape stays stable. */
export function parseFaceRefCallSeg(p: Parser, name: Token): FaceRefSegment {
  rejectRemovedReferenceCall(p, name.value);
  const arg = parseOptionalCallArg(p);
  const namedArgs = parseCallNamedArgs(p);
  p.expect('RPAREN');
  return {
    kind: 'call',
    name: name.value,
    arg,
    ...(namedArgs.length ? { namedArgs } : {}),
    span: p.spanFrom(name.span),
  };
}

function parseOptionalCallArg(p: Parser): string {
  if (p.check('RPAREN', 'EOF')) return '';
  if (p.peek().kind === 'IDENT' && p.peek(1).kind === 'COLON') return '';
  return p.advance().value;
}

function parseCallNamedArgs(p: Parser): { name: string; value: string }[] {
  const namedArgs: { name: string; value: string }[] = [];
  while (p.eat('COMMA')) {
    if (p.check('RPAREN', 'EOF')) break;
    if (p.peek().kind === 'IDENT' && p.peek(1).kind === 'COLON') {
      namedArgs.push(parseCallNamedArg(p));
    } else {
      p.advance();
    }
  }
  return namedArgs;
}

function parseCallNamedArg(p: Parser): { name: string; value: string } {
  const name = p.advance().value;
  p.advance();
  return { name, value: readSignedTokenValue(p) };
}

function readSignedTokenValue(p: Parser): string {
  let sign = '';
  if (p.peek().kind === 'PLUS' || p.peek().kind === 'MINUS') {
    sign = p.advance().value;
  }
  return sign + p.advance().value;
}

/** Preserve member spans separately from the brackets for per-name hover and diagnostics. */
function parseFaceRefGroupSeg(p: Parser): FaceRefSegment {
  const start = p.expect('LBRACKET');
  const options: string[] = [];
  const memberSpans: Token['span'][] = [];
  while (!p.check('RBRACKET', 'EOF')) {
    if (!p.check('IDENT')) {
      p.addError(
        'Expected identifier in reference selector array',
        p.peek().span,
      );
      if (p.check('COMMA')) {
        p.advance();
        continue;
      }
      break;
    }
    const member = p.advance();
    options.push(member.value);
    memberSpans.push(member.span);
    if (p.eat('COMMA')) continue;
    if (!p.check('RBRACKET', 'EOF')) {
      p.addError(
        'Expected comma or ] in reference selector array',
        p.peek().span,
      );
      break;
    }
  }
  const end = p.expect('RBRACKET');
  if (options.length === 0) {
    p.addError(
      'Reference selector arrays must contain at least one identifier',
      p.peek().span,
    );
  }
  const delimiterSpan = referenceSpan(start.span, end.span);
  return {
    kind: 'group',
    options,
    memberSpans,
    delimiterSpan,
    span: delimiterSpan,
  };
}

/** Roots and suffixes accept the same compound selectors. Bare references only allow intersections. */
export function parseCompoundSelector(
  p: Parser,
  bare = false,
): FaceRefSegment | undefined {
  switch (p.peek().kind) {
    case 'LPAREN':
      return parseEdgeIntersectionSegment(p);
    case 'STAR':
      if (bare)
        p.fail(
          'Wildcard reference selectors require @ syntax, such as @body.*.edges',
          p.peek().span,
        );
      return { kind: 'wildcard', span: p.advance().span };
    case 'LBRACKET':
      if (bare)
        p.fail(
          'Array reference selectors require @ syntax, such as @[body].top or [@body].top',
          p.peek().span,
        );
      return parseFaceRefGroupSeg(p);
  }
}

/** A call in a spatial chain starts an offset. Ordinary and list suffixes retain call segments. */
export function appendReferenceSuffix(
  p: Parser,
  segments: FaceRefSegment[],
  mode: 'bare' | 'list' | 'spatial',
): string | undefined {
  while (p.eat('DOT')) {
    const compound = parseCompoundSelector(p, mode === 'bare');
    if (compound) {
      segments.push(compound);
      continue;
    }
    const name = p.expect('IDENT');
    const nameIndex = segments.length;
    segments.push(referenceNameSegment(name));
    appendOptionalIndexSegment(p, segments);
    if (!p.eat('LPAREN')) continue;
    if (mode === 'spatial') {
      rejectRemovedReferenceCall(p, name.value);
      segments.length = nameIndex + 1;
      return name.value;
    }
    segments.length = nameIndex;
    segments.push(parseFaceRefCallSeg(p, name));
  }
}

export function appendOptionalIndexSegment(
  p: Parser,
  segments: FaceRefSegment[],
): void {
  if (!p.check('LBRACKET') || p.peek(1).kind !== 'NUMBER') return;
  const start = p.advance().span;
  const raw = p.advance().value;
  p.expect('RBRACKET');
  segments.push({
    kind: 'index',
    value: Math.trunc(Number(raw)),
    span: p.spanFrom(start),
  });
}

/** Direct old selector spellings to their replacement before parsing any arguments. */
export function rejectRemovedReferenceCall(p: Parser, name: string): void {
  if (!isRemovedReferenceSelectorCall(name)) return;
  const replacements: Record<string, string> = {
    side: '@object.front',
    corner: '@object.top.front_left',
    edge: '@object.top.front_edge',
    face: '@object.named_face',
  };
  p.fail(
    `${name}(...) selectors have been removed; use dot references such as ${replacements[name]}`,
    p.peek().span,
  );
}
