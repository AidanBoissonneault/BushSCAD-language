import type { ASTSourceSpan } from './sourceSpan.js';
import type { Expr, RepeatableFaceRef } from './expressions.js';

export type DetailStatement =
  | FilletDetail
  | ChamferDetail
  | ShellDetail
  | DraftDetail
  | ThreadDetail;

export type FilletDetail = {
  kind: 'fillet';
  target: RepeatableFaceRef;
  radius: Expr;
  span: ASTSourceSpan;
};

export type ChamferDetail = {
  kind: 'chamfer';
  target: RepeatableFaceRef;
  offset: Expr;
  span: ASTSourceSpan;
};

export type DraftDetail = {
  kind: 'draft';
  target: RepeatableFaceRef;
  angle: Expr;
  span: ASTSourceSpan;
};

export type ShellDetail = {
  kind: 'shell';
  target: string;
  thickness: Expr;
  openFaces: string[];
  span: ASTSourceSpan;
};

export type ThreadDetail = {
  kind: 'thread';
  target: string;
  threadType: 'external' | 'internal';
  diameter: Expr;
  pitch: Expr;
  length: Expr | null;
  direction: ThreadDirection;
  angle: Expr | null;
  span: ASTSourceSpan;
};

export type ThreadDirection = 'regular' | 'clockwise' | 'counter_clockwise';
