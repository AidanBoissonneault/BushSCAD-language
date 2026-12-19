import type { ASTSourceSpan } from '@bushscad/ir';
import type { State } from './types.js';

/** Snapshot the location so later AST edits cannot move a reported error. */
export function addError(
  state: State,
  message: string,
  span: ASTSourceSpan,
): void {
  state.errors.push({
    message,
    span: {
      file: span.file,
      line: span.line,
      col: span.col,
      endLine: span.endLine,
      endCol: span.endCol,
    },
  });
}
