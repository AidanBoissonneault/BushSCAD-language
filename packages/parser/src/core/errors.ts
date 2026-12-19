import type { ASTSourceSpan } from '@bushscad/ir';

export type ParseError = {
  message: string;
  span: ASTSourceSpan;
};

/** Grammar failures can be recovered locally while unexpected exceptions must propagate. */
export class ParseRecovery extends Error {}
