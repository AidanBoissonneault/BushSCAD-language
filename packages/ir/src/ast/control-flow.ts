import type { ASTSourceSpan } from './sourceSpan.js';
import type { SurfaceDecl } from './surface.js';
import type { DetailStatement } from './details.js';
import type {
  AnchorDecl,
  MetadataAssignment,
  MirrorStmt,
  PatternLinearStmt,
  PatternRadialStmt,
  PlaceStatement,
  PlaneDecl,
  RotateStatement,
  TransformStmt,
} from './placement.js';
import type {
  AssertStatement,
  AnonymousObjDecl,
  DefeatureDecl,
  EnvDecl,
  FitDecl,
  HealDecl,
  JointDecl,
  ObjDecl,
  ObjFromCallDecl,
  PathDecl,
  RefObjDecl,
  RefPartDecl,
  SketchDecl,
  UseDecl,
  VarDecl,
} from './declarations.js';
import type { Expr, FaceRef, FnCallExpr } from './expressions.js';

export type ComponentBody = {
  statements: ComponentStatement[];
  span: ASTSourceSpan;
};

/** One union keeps nested blocks consistent across functions, parts and control flow. */
export type ComponentStatement =
  | VarDecl
  | EnvDecl
  | HealDecl
  | DefeatureDecl
  | UseDecl
  | SketchDecl
  | SurfaceDecl
  | PathDecl
  | ObjDecl
  | AnonymousObjDecl
  | ObjFromCallDecl
  | RefPartDecl
  | RefObjDecl
  | FnDecl
  | CallStatement
  | ReturnStatement
  | ForStatement
  | IfStatement
  | PlaceStatement
  | RotateStatement
  | PatternLinearStmt
  | PatternRadialStmt
  | MirrorStmt
  | TransformStmt
  | DetailStatement
  | PlaneDecl
  | AnchorDecl
  | MetadataAssignment
  | AssertStatement
  | FitDecl
  | JointDecl;

export type FnDecl = {
  kind: 'fn';
  name: string;
  params: FnParam[];
  body: ComponentBody;
  exported: boolean;
  span: ASTSourceSpan;
};

export type FnParam = {
  name: string;
  default: Expr | null;
};

export type CallStatement = {
  kind: 'callStmt';
  call: FnCallExpr;
  span: ASTSourceSpan;
};

export type ReturnStatement = {
  kind: 'return';
  body: ComponentBody;
  span: ASTSourceSpan;
};

export type IfStatement = {
  kind: 'if';
  condition: Expr;
  then: ComponentBody;
  else: ComponentBody | null;
  span: ASTSourceSpan;
};

export type ForStatement = {
  kind: 'for';
  binding: string | [string, string];
  iterator: RangeIter | GridIter | RadialIter | ListIter | EnumerateIter;
  where: Expr | null;
  within: WithinClause | null;
  body: ComponentBody;
  span: ASTSourceSpan;
};

export type WithinClause = {
  dims: WithinDim[];
  span: ASTSourceSpan;
};

/** A face dimension must stay symbolic until its parent geometry is available. */
export type WithinDim =
  | {
      kind: 'faceDim';
      ref: FaceRef;
      dim: 'width' | 'height';
      span: ASTSourceSpan;
    }
  | { kind: 'expr'; expr: Expr; span: ASTSourceSpan };

export type RangeIter = { kind: 'range'; start?: Expr; end: Expr; step?: Expr };

export type GridIter = {
  kind: 'grid';
  cols: Expr;
  rows: Expr;
  spacing?: Expr;
  spacingX?: Expr;
  spacingY?: Expr;
};

export type RadialIter = {
  kind: 'radial';
  count: Expr;
  start?: Expr;
  sweep?: Expr;
};

export type ListIter = { kind: 'list'; expr: Expr };

export type EnumerateIter = { kind: 'enumerate'; expr: Expr };
