import type { ASTSourceSpan } from './sourceSpan.js';
import type { Literal, Expr, FnCallExpr } from './expressions.js';
import type { DrawingDecl } from './drawing.js';
import type { DetailStatement } from './details.js';
import type { SurfaceDecl } from './surface.js';
import type { SketchPlacement, SketchPrimitive } from './sketchPrimitives.js';
import type { ObjectOperation } from './operations/object-operation.js';
import type { PathPrimitive } from './operations/inputs.js';
import type {
  AnchorDecl,
  MirrorStmt,
  PatternLinearStmt,
  PatternRadialStmt,
  PlaceStatement,
  RotateStatement,
  TransformStmt,
} from './placement.js';
import type { ComponentBody, FnDecl } from './control-flow.js';

export type Program = {
  kind: 'program';
  baseUnit: 'mm' | 'cm' | 'm' | 'in' | 'ft' | null;
  workplane: 'XY' | 'XZ' | 'YZ' | null;
  statements: TopLevelStatement[];
  span: ASTSourceSpan;
};

export type TopLevelStatement =
  | VarDecl
  | EnvDecl
  | FontImportDecl
  | ShapeImportDecl
  | HealDecl
  | DefeatureDecl
  | UseDecl
  | SketchDecl
  | SurfaceDecl
  | PathDecl
  | ObjDecl
  | AnonymousObjDecl
  | ObjFromCallDecl
  | AnchorDecl
  | RotateStatement
  | DetailStatement
  | PlaceStatement
  | PatternLinearStmt
  | PatternRadialStmt
  | MirrorStmt
  | TransformStmt
  | PartDecl
  | FnDecl
  | RefPartDecl
  | RefObjDecl
  | ImportDecl
  | ExportDecl
  | AssertStatement
  | FitDecl
  | DrawingDecl
  | JointDecl;

export type VarDecl = {
  kind: 'var';
  name: string;
  value: Expr;
  span: ASTSourceSpan;
};

export type EnvDecl = {
  kind: 'env';
  name: string;
  fallback: Literal;
  span: ASTSourceSpan;
};

export type FontImportDecl = {
  kind: 'fontImport';
  name: string;
  path: string;
  resolvedPath?: string;
  fsPath?: string;
  span: ASTSourceSpan;
};

export type ShapeImportDecl = {
  kind: 'shapeImport';
  name: string;
  nameSpan?: ASTSourceSpan;
  path: string;
  resolvedPath?: string;
  fsPath?: string;
  span: ASTSourceSpan;
};

export type HealDecl = {
  kind: 'heal';
  target?: string;
  tolerance: Expr;
  span: ASTSourceSpan;
};

export type DefeatureDecl = {
  kind: 'defeature';
  target?: string;
  featureType: 'holes' | 'pockets';
  threshold: Expr;
  span: ASTSourceSpan;
};

export type SketchDecl = {
  kind: 'sketch';
  name: string;
  nameSpan?: ASTSourceSpan;
  primitive: SketchPrimitive;
  placement?: SketchPlacement;
  span: ASTSourceSpan;
};

export type UseDecl = {
  kind: 'use';
  library: string;
  span: ASTSourceSpan;
};

export type PathDecl = {
  kind: 'path';
  name: string;
  primitive: PathPrimitive;
  span: ASTSourceSpan;
};

export type ObjDecl = {
  kind: 'obj';
  name: string;
  nameSpan?: ASTSourceSpan;
  operation: ObjectOperation;
  anchors: AnchorDecl[];
  span: ASTSourceSpan;
};

export type AnonymousObjDecl = {
  kind: 'anonymousObj';
  operation: ObjectOperation;
  span: ASTSourceSpan;
};

export type ObjFromCallDecl = {
  kind: 'objCall';
  name: string;
  nameSpan?: ASTSourceSpan;
  call: FnCallExpr;
  span: ASTSourceSpan;
};

export type RefPartDecl = {
  kind: 'refPart';
  name: string;
  nameSpan?: ASTSourceSpan;
  extends?: string;
  body: ComponentBody;
  span: ASTSourceSpan;
};

export type RefObjDecl = {
  kind: 'refObj';
  name: string;
  nameSpan?: ASTSourceSpan;
  operation: ObjectOperation;
  span: ASTSourceSpan;
};

export type PartDecl = {
  kind: 'part';
  name: string;
  nameSpan?: ASTSourceSpan;
  body: ComponentBody;
  span: ASTSourceSpan;
};

export type ImportDecl = {
  kind: 'import';
  path: string;
  names: { name: string; alias: string | null }[] | null;
  namespace: string | null;
  resolved?: TopLevelStatement[];
  span: ASTSourceSpan;
};

export type ExportDecl = {
  kind: 'export';
  statement: TopLevelStatement;
  span: ASTSourceSpan;
};

export type AssertStatement = {
  kind: 'assert';
  condition: Expr;
  severity: 'error' | 'warning';
  message: string | null;
  span: ASTSourceSpan;
};

export type FitKind =
  'clearance' | 'slip' | 'press' | 'interference' | 'loose' | 'tight';
export type ToleranceLevel = 'normal' | 'tight' | 'loose';

export type FitDecl = {
  kind: 'fit';
  fitKind: FitKind;
  fitName: string;
  relation: 'through' | 'into';
  targetName: string;
  toleranceLevel: ToleranceLevel;
  span: ASTSourceSpan;
};

export type JointType = 'fixed' | 'revolute' | 'slider' | 'planar' | 'ball';

export type JointDecl = {
  kind: 'joint';
  name: string;
  sideA: string;
  sideB: string;
  jointType: JointType;
  limitMin?: Expr;
  limitMax?: Expr;
  defaultValue?: Expr;
  span: ASTSourceSpan;
};
