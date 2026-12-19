/**
 * Every parser output keeps source positions so later compiler stages can report
 * precise diagnostics without needing access to parser internals.
 */
export type ASTSourceSpan = {
  file: string;
  line: number;
  col: number;
  endLine: number;
  endCol: number;
};
