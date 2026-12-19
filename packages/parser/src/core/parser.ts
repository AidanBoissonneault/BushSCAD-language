import { ParseRecovery } from './errors.js';
import type { ParseError } from './errors.js';
import { tokenize } from './lexer.js';
import type { TokenKind, Token } from './token-types.js';
import type {
  Program,
  TopLevelStatement,
  ComponentBody,
  Expr,
  Literal,
  FaceRef,
  FaceRefList,
  FnCallExpr,
  PosRef,
  RepeatableSpatialRef,
  ASTSourceSpan,
  ObjectOperation,
} from '@bushscad/ir';
import { parseFnCallFromIdent as _parseFnCallFromIdent } from '../expressions/parse-call-arguments.js';
import { parseTernary } from '../expressions/parse-expressions.js';
import {
  parseFaceRefFromIdent as _parseFaceRefFromIdent,
  parsePlacement as _parsePlacement,
  parsePlacementAsFaceRef as _parsePlacementAsFaceRef,
  parseSpatialRef as _parseSpatialRef,
} from '../references/parse-refs.js';
import {
  parseAngleExpr as _parseAngleExpr,
  parseNamedExprArg as _parseNamedExprArg,
  parseListLiteral as _parseListLiteral,
  isNamedArgToken,
  isFontImportStart as _isFontImportStart,
  isShapeImportStart as _isShapeImportStart,
} from '../statements/parse-declarations.js';
import {
  parseTopLevelStatement,
  parseComponentBody as _parseComponentBody,
  parseReturnBody as _parseReturnBody,
} from '../statements/parse-body.js';
import {
  parseBaseUnit,
  parseWorkplane,
} from '../statements/parse-top-level.js';
import {
  isObjectOperationStart as _isObjectOperationStart,
  parseObjectOperationWithSuffix as _parseObjectOperationWithSuffix,
} from '../objects/parse-object-ops.js';

export type ParseResult = {
  ast: Program;
  errors: ParseError[];
};

const statementStarts = new Set<TokenKind>([
  'VAR',
  'ENV',
  'SKETCH',
  'SURFACE',
  'OBJ',
  'REF',
  'PART',
  'FN',
  'FOR',
  'IF',
  'IMPORT',
  'EXPORT',
  'RETURN',
  'FILLET',
  'CHAMFER',
  'SHELL',
  'DRAFT',
  'THREAD',
  'ANCHOR',
  'PLANE',
  'ROTATE',
  'COLOR',
  'MATERIAL',
  'PLACE',
  'DRAWING',
  'ASSERT',
  'FIT',
  'PATH',
  'SWEEP',
  'PATTERN',
  'MIRROR',
  'TRANSFORM',
  'AT_SIGN',
]);

/** Grammar modules share one cursor so recovery and diagnostics agree on token ownership. */
export class Parser {
  private tokens: Token[];
  private pos = 0;
  readonly errors: ParseError[] = [];
  private file: string;
  allowStatementSemicolons = true;

  constructor(tokens: Token[], file: string) {
    this.tokens = tokens;
    this.file = file;
  }

  /** Lookahead past the last token must keep returning EOF during recovery. */
  peek(offset = 0): Token {
    const i = this.pos + offset;
    return i < this.tokens.length
      ? this.tokens[i]
      : this.tokens[this.tokens.length - 1];
  }

  advance(): Token {
    const t = this.peek();
    if (t.kind !== 'EOF') this.pos++;
    return t;
  }

  /** Fixed arguments avoid a rest array on each grammar branch. */
  check(
    kind1: TokenKind,
    kind2?: TokenKind,
    kind3?: TokenKind,
    kind4?: TokenKind,
    kind5?: TokenKind,
    kind6?: TokenKind,
  ): boolean {
    const actual = this.peek().kind;
    return (
      actual === kind1 ||
      actual === kind2 ||
      actual === kind3 ||
      actual === kind4 ||
      actual === kind5 ||
      actual === kind6
    );
  }

  eat(
    kind1: TokenKind,
    kind2?: TokenKind,
    kind3?: TokenKind,
    kind4?: TokenKind,
    kind5?: TokenKind,
    kind6?: TokenKind,
  ): Token | null {
    if (this.check(kind1, kind2, kind3, kind4, kind5, kind6)) {
      return this.advance();
    }
    return null;
  }

  /** A missing token gets a zero-value stand-in so the next rule retains its input. */
  expect(kind: TokenKind, msg?: string): Token {
    if (this.check(kind)) return this.advance();
    const t = this.peek();
    this.addError(
      msg ?? `Expected ${kind}, got ${t.kind}('${t.value}')`,
      t.span,
    );
    return { kind, value: '', span: t.span };
  }

  addError(msg: string, span: ASTSourceSpan): void {
    this.errors.push({ message: msg, span });
  }

  /** Only explicit recovery signals may unwind a malformed statement. */
  fail(msg: string, span?: ASTSourceSpan): never {
    this.addError(msg, span ?? this.peek().span);
    throw new ParseRecovery();
  }

  /** Lookahead may already belong to the next node, so end at the last consumed token. */
  spanFrom(start: ASTSourceSpan): ASTSourceSpan {
    const prev = this.pos > 0 ? this.tokens[this.pos - 1] : this.tokens[0];
    return {
      file: this.file,
      line: start.line,
      col: start.col,
      endLine: prev.span.endLine,
      endCol: prev.span.endCol,
    };
  }

  eatSemi(): void {
    if (this.allowStatementSemicolons) this.eat('SEMICOLON');
  }

  requireSemi(): void {
    if (!this.allowStatementSemicolons || this.eat('SEMICOLON')) return;
    this.addError("Expected ';' after statement", this.peek().span);
  }

  /** Leave a plausible statement start or closing brace for its owning rule. */
  private syncToStatement(): void {
    while (!this.check('EOF', 'RBRACE')) {
      if (this.eat('SEMICOLON')) return;
      const k = this.peek().kind;
      if (statementStarts.has(k)) return;
      if (
        k === 'IDENT' &&
        (this.peek(1).kind === 'ASSIGN' ||
          this.peek(1).kind === 'DOT' ||
          this.isFontImportStart())
      )
        return;
      this.advance();
    }
  }

  /** A failed rule must make progress without consuming its enclosing brace. */
  recoverToStatement(): void {
    const before = this.pos;
    this.syncToStatement();
    if (this.pos === before && !this.check('EOF', 'RBRACE')) this.advance();
  }

  isFontImportStart(offset = 0): boolean {
    return _isFontImportStart(this, offset);
  }

  isShapeImportStart(offset = 0): boolean {
    return _isShapeImportStart(this, offset);
  }

  parseExpr(): Expr {
    return parseTernary(this);
  }

  parseFaceRefFromIdent(first: Token): FaceRef {
    return _parseFaceRefFromIdent(this, first);
  }

  parseFnCallFromIdent(name: Token): FnCallExpr {
    return _parseFnCallFromIdent(this, name);
  }

  parsePlacement(): RepeatableSpatialRef {
    return _parsePlacement(this);
  }

  parsePlacementAsFaceRef(): FaceRef | FaceRefList {
    return _parsePlacementAsFaceRef(this);
  }

  parseSpatialRef(): FaceRef | PosRef {
    return _parseSpatialRef(this);
  }

  isObjectOperationStart(): boolean {
    return _isObjectOperationStart(this);
  }

  parseObjectOperationWithSuffix(): ObjectOperation {
    return _parseObjectOperationWithSuffix(this);
  }

  parseAngleExpr(): Expr {
    return _parseAngleExpr(this);
  }

  parseNamedExprArg(): [string, Expr] | null {
    return _parseNamedExprArg(this);
  }

  isNamedArgToken(token: Token): boolean {
    return isNamedArgToken(token);
  }

  parseListLiteral(): Literal {
    return _parseListLiteral(this);
  }

  parseComponentBody(): ComponentBody {
    return _parseComponentBody(this);
  }

  parseReturnBody(): ComponentBody {
    return _parseReturnBody(this);
  }

  /** Unit and workplane directives configure the program separately from ordered statements. */
  parseProgram(): Program {
    const start = this.peek().span;
    let baseUnit: Program['baseUnit'] = null;
    let workplane: Program['workplane'] = null;
    const statements: TopLevelStatement[] = [];

    while (!this.check('EOF')) {
      const kind = this.peek().kind;
      if (kind === 'BASE_UNIT') baseUnit = parseBaseUnit(this);
      else if (kind === 'WORKPLANE') workplane = parseWorkplane(this);
      else {
        const statement = this.parseRecoveredTopLevel();
        if (statement) statements.push(statement);
      }
    }

    return {
      kind: 'program',
      baseUnit,
      workplane,
      statements,
      span: this.spanFrom(start),
    };
  }

  /** At top level no enclosing block can consume a stray closing brace. */
  private parseRecoveredTopLevel(): TopLevelStatement | null {
    try {
      return parseTopLevelStatement(this);
    } catch (e) {
      if (!(e instanceof ParseRecovery)) throw e;
      const before = this.pos;
      this.recoverToStatement();
      if (this.pos === before && !this.check('EOF')) this.advance();
      return null;
    }
  }
}

/** Preserve diagnostics and a valid AST shape even if a directive aborts parsing. */
export function parse(source: string, filePath: string): ParseResult {
  const tokens = tokenize(source, filePath);
  const parser = new Parser(tokens, filePath);
  try {
    const ast = parser.parseProgram();
    return { ast, errors: parser.errors };
  } catch (e) {
    if (e instanceof ParseRecovery) {
      return {
        ast: {
          kind: 'program',
          baseUnit: null,
          workplane: null,
          statements: [],
          span: { file: filePath, line: 1, col: 1, endLine: 1, endCol: 1 },
        },
        errors: parser.errors,
      };
    }
    throw e;
  }
}
