import type { Expr } from '@bushscad/ir';

/** An unqualified occurrence has no axis until its enclosing argument supplies one. */
export type Axis = 'x' | 'y' | null;

export interface FixedTerm {
  expr: Expr;
  sign: number;
}
