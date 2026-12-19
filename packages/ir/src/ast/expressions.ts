import type { ASTSourceSpan } from './sourceSpan.js';
import type { ObjectOperation } from './operations/object-operation.js';

export type Expr =
  | NumberLiteral
  | StringLiteral
  | TemplateStringExpr
  | BoolLiteral
  | ListLiteral
  | TupleLiteral
  | Identifier
  | BinaryExpr
  | UnaryExpr
  | TernaryExpr
  | ThisExpr
  | FaceRef
  | FaceRefList
  | PosRef
  | UnitExpr
  | FnCallExpr
  | AutoExpr;

/** Literal expressions that can be used where a direct fallback value is needed. */
export type Literal = NumberLiteral | StringLiteral | BoolLiteral | ListLiteral;

export type NumberLiteral = {
  kind: 'number';
  value: number;
  span: ASTSourceSpan;
};

export type StringLiteral = {
  kind: 'string';
  value: string;
  span: ASTSourceSpan;
};

export type TemplateStringExpr = {
  kind: 'template';
  parts: TemplateStringPart[];
  span: ASTSourceSpan;
};

export type TemplateStringPart =
  | { kind: 'text'; value: string; span: ASTSourceSpan }
  | { kind: 'expression'; expression: Expr; span: ASTSourceSpan };

export type BoolLiteral = {
  kind: 'bool';
  value: boolean;
  span: ASTSourceSpan;
};

export type ListLiteral = {
  kind: 'list';
  items: Expr[];
  span: ASTSourceSpan;
};

export type TupleLiteral = {
  kind: 'tuple';
  x: Expr;
  y: Expr;
  span: ASTSourceSpan;
};

export type Identifier = {
  kind: 'identifier';
  name: string;
  span: ASTSourceSpan;
};

export type BinaryExpr = {
  kind: 'binary';
  op:
    | '+'
    | '-'
    | '*'
    | '/'
    | '%'
    | '=='
    | '!='
    | '<'
    | '>'
    | '<='
    | '>='
    | '&&'
    | '||';
  left: Expr;
  right: Expr;
  span: ASTSourceSpan;
};

export type UnaryExpr = {
  kind: 'unary';
  op: '-' | '!';
  operand: Expr;
  span: ASTSourceSpan;
};

export type TernaryExpr = {
  kind: 'ternary';
  condition: Expr;
  then: Expr;
  else: Expr;
  span: ASTSourceSpan;
};

export type ThisExpr = {
  kind: 'this';
  property: 'width' | 'height' | 'center' | 'area' | 'normal';
  span: ASTSourceSpan;
};

/**
 * Geometry features are resolved later after object construction, so the parser
 * stores the textual chain rather than binding it immediately.
 */
export type FaceRef = {
  kind: 'faceRef';
  chain: FaceRefSegment[];
  /** Inline operation that supplies the selector's temporary root object. */
  inlineOperation?: ObjectOperation;
  surfaceAngle?: Expr;
  wrap?: boolean;
  span: ASTSourceSpan;
};

type FaceRefSegmentSource = {
  span: ASTSourceSpan;
  /** Whole group/wildcard/variable span that expanded into this segment. */
  expandedFrom?: ASTSourceSpan;
};

export type FaceRefSegment =
  | (FaceRefSegmentSource & { kind: 'name'; value: string })
  | (FaceRefSegmentSource & {
      kind: 'edgeIntersection';
      edges: readonly [string, string];
      memberSpans: readonly [ASTSourceSpan, ASTSourceSpan];
      delimiterSpan: ASTSourceSpan;
      index?: number;
      indexSpan?: ASTSourceSpan;
    })
  | {
      kind: 'call';
      name: string;
      arg: string;
      namedArgs?: { name: string; value: string }[];
      span: ASTSourceSpan;
      expandedFrom?: ASTSourceSpan;
    }
  | (FaceRefSegmentSource & {
      kind: 'group';
      options: string[];
      memberSpans: ASTSourceSpan[];
      delimiterSpan: ASTSourceSpan;
    })
  | (FaceRefSegmentSource & { kind: 'wildcard' })
  | (FaceRefSegmentSource & { kind: 'index'; value: number });

/**
 * A shared suffix such as `[@a, @b].top` must expand into separate geometry
 * operations while retaining the authored selector locations.
 */
export type FaceRefList = {
  kind: 'faceRefList';
  items: FaceRef[];
  suffix: FaceRefSegment[];
  span: ASTSourceSpan;
};

export type RepeatableFaceRef = FaceRef | FaceRefList;

export type PosRef = {
  kind: 'pos';
  anchor: FaceRef | [Expr, Expr, Expr];
  x?: Expr;
  y?: Expr;
  radius?: Expr;
  angle?: Expr;
  offset?: Expr;
  span: ASTSourceSpan;
};

export type SpatialRef = FaceRef | PosRef;

export type RepeatableSpatialRef = RepeatableFaceRef | PosRef;

export type UnitExpr = {
  kind: 'unit';
  value: Expr;
  unit: 'mm' | 'cm' | 'm' | 'in' | 'ft' | 'deg';
  span: ASTSourceSpan;
};

export type FnCallExpr = {
  kind: 'call';
  name: string;
  args: Expr[];
  namedArgs: { name: string; value: Expr }[];
  span: ASTSourceSpan;
};

/**
 * The `auto` keyword — a placeholder value resolved from surrounding context.
 *
 * Inside a `within`-annotated for loop it resolves to the iteration's evenly
 * distributed position along the loop axis; in a parent-face context it
 * resolves to the remaining face dimension (analogous to `inset`).
 */
export type AutoExpr = {
  kind: 'auto';
  span: ASTSourceSpan;
};
