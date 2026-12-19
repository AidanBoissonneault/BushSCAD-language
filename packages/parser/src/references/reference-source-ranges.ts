import type { ASTSourceSpan, FaceRefSegment } from '@bushscad/ir';
import type { Token } from '../core/token-types.js';

export function referenceNameSegment(
  token: Token,
): Extract<FaceRefSegment, { kind: 'name' }> {
  return { kind: 'name', value: token.value, span: token.span };
}

/** Joined spans include punctuation and whitespace between the two source tokens. */
export function referenceSpan(
  start: ASTSourceSpan,
  end: ASTSourceSpan,
): ASTSourceSpan {
  return {
    file: start.file,
    line: start.line,
    col: start.col,
    endLine: end.endLine,
    endCol: end.endCol,
  };
}
