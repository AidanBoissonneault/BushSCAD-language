import type { ASTSourceSpan } from '@bushscad/ir';
import type { Token, TokenKind } from './token-types.js';
import {
  KEYWORDS,
  SINGLE_CHAR_TOKENS,
  TWO_CHAR_TOKENS,
  UNIT_TOKENS,
} from './lexer-tables.js';
import {
  isWhitespace,
  isDigit,
  isHexDigit,
  isIdentifierChar,
  isIdentifierStart,
  isLowerAlpha,
  isNumberStart,
} from './lexer-chars.js';
import { decodeTemplateEscape } from './template-string-escapes.js';

export type { TokenKind, Token } from './token-types.js';

type LexerMark = { line: number; col: number };

/** Every stream ends with EOF so lookahead stays valid during error recovery. */
export function tokenize(source: string, file: string): Token[] {
  return new LexerCursor(source, file).tokenize();
}

class LexerCursor {
  private readonly tokens: Token[] = [];
  private pos = 0;
  private line = 1;
  private col = 1;

  constructor(
    private readonly source: string,
    private readonly file: string,
  ) {}

  tokenize(): Token[] {
    while (!this.done()) this.emitCurrent();
    this.push('EOF', '', this.mark());
    return this.tokens;
  }

  private emitCurrent(): void {
    if (this.consumeTrivia()) return;

    const start = this.mark();
    if (this.emitIdentifier(start)) return;
    if (this.emitTemplateString(start)) return;
    if (this.emitNumber(start)) return;
    if (this.emitColor(start)) return;
    if (this.emitString(start)) return;
    this.emitOperatorOrUnknown(start);
  }

  private consumeTrivia(): boolean {
    const ch = this.peek();
    if (isWhitespace(ch)) {
      this.advance();
      return true;
    }
    if (ch !== '/') return false;
    if (this.peek(1) === '/') {
      while (!this.done() && this.peek() !== '\n') this.advance();
      return true;
    }
    if (this.peek(1) !== '*') return false;
    this.consumeBlockComment();
    return true;
  }

  /** An unfinished comment needs a diagnostic spanning back to its opening slash. */
  private consumeBlockComment(): void {
    const start = this.mark();
    this.advance();
    this.advance();
    while (!this.done()) {
      if (this.peek() === '*' && this.peek(1) === '/') {
        this.advance();
        this.advance();
        return;
      }
      this.advance();
    }
    this.push('UNKNOWN', 'unterminated block comment', start);
  }

  private emitNumber(start: LexerMark): boolean {
    if (!isNumberStart(this.peek(), this.peek(1))) return false;
    // ".5" after a DOT means ".." range, not a leading-decimal float.
    if (this.peek() === '.' && this.tokens.at(-1)?.kind === 'DOT')
      return false;

    // Both dots in a range must remain available to the parser.
    const value = this.readWhile(
      (ch) => isDigit(ch) || (ch === '.' && this.peek(1) !== '.'),
    );
    // Only a recognized suffix extends the number's span. Leave other names
    // untouched so the next token can include digits or uppercase letters.
    let end = this.pos;
    while (isLowerAlpha(this.source[end] ?? '')) end++;
    const unit = this.source.slice(this.pos, end);
    if (unit && Object.prototype.hasOwnProperty.call(UNIT_TOKENS, unit)) {
      const unitStart = this.mark();
      this.pos = end;
      this.col += unit.length;
      this.push('NUMBER', value, start);
      this.push(UNIT_TOKENS[unit], unit, unitStart);
    } else {
      this.push('NUMBER', value, start);
    }
    return true;
  }

  private emitColor(start: LexerMark): boolean {
    if (this.peek() !== '#') return false;

    this.advance();
    const value = `#${this.readWhile(isHexDigit)}`;
    this.push('STRING', value, start);
    return true;
  }

  private emitString(start: LexerMark): boolean {
    const quote = this.peek();
    if (quote !== "'" && quote !== '"') return false;

    this.advance();
    let value = '';
    while (!this.done() && this.peek() !== quote) {
      if (this.peek() === '\\') this.advance();
      value += this.advance();
    }
    const terminated = this.peek() === quote;
    if (terminated) this.advance();
    this.push(terminated ? 'STRING' : 'UNKNOWN', value, start);
    return true;
  }

  /** Invalid escapes need their own spans so the parser can recover adjacent text. */
  private emitTemplateString(start: LexerMark): boolean {
    if (this.peek() !== '`') return false;

    this.advance();
    this.push('TEMPLATE_START', '`', start);
    let textStart = this.mark();
    let value = '';
    while (!this.done()) {
      if (this.peek() === '`') {
        this.pushTemplateText(value, textStart);
        const end = this.mark();
        this.advance();
        this.push('TEMPLATE_END', '`', end);
        return true;
      }
      if (this.peek() === '$' && this.peek(1) === '{') {
        this.pushTemplateText(value, textStart);
        const expressionStart = this.mark();
        this.advance();
        this.advance();
        this.push('TEMPLATE_EXPR_START', '${', expressionStart);
        this.emitTemplateExpression();
        textStart = this.mark();
        value = '';
        continue;
      }
      if (this.peek() === '\\') {
        const escapeStart = this.mark();
        const escape = decodeTemplateEscape(this.source, this.pos);
        value += escape.value;
        for (let index = 0; index < escape.length; index++) this.advance();
        if (!escape.valid) {
          this.pushTemplateText(value, textStart);
          this.push('TEMPLATE_INVALID_ESCAPE', escape.value, escapeStart);
          textStart = this.mark();
          value = '';
        }
        continue;
      }
      value += this.advance();
    }
    this.pushTemplateText(value, textStart);
    return true;
  }

  /** Nested braces belong to the expression until its outer delimiter closes. */
  private emitTemplateExpression(): void {
    let braceDepth = 0;
    while (!this.done()) {
      if (this.peek() === '}' && braceDepth === 0) {
        const end = this.mark();
        this.advance();
        this.push('TEMPLATE_EXPR_END', '}', end);
        return;
      }
      if (this.peek() === '{') braceDepth++;
      else if (this.peek() === '}') braceDepth--;
      this.emitCurrent();
    }
  }

  private pushTemplateText(value: string, start: LexerMark): void {
    if (value) this.push('TEMPLATE_TEXT', value, start);
  }

  private emitIdentifier(start: LexerMark): boolean {
    if (!isIdentifierStart(this.peek())) return false;

    const value = this.readWhile(isIdentifierChar);
    const kind = Object.prototype.hasOwnProperty.call(KEYWORDS, value)
      ? KEYWORDS[value]
      : 'IDENT';
    this.push(kind, value, start);
    return true;
  }

  /** Only single-line ASCII runs can skip newline accounting in advance(). */
  private readWhile(matches: (ch: string) => boolean): string {
    const start = this.pos;
    while (!this.done() && matches(this.source[this.pos])) this.pos++;
    this.col += this.pos - start;
    return this.source.slice(start, this.pos);
  }

  private emitOperatorOrUnknown(start: LexerMark): void {
    const ch = this.advance();
    const twoChar = `${ch}${this.peek()}`;
    const twoCharKind = TWO_CHAR_TOKENS[twoChar];
    if (twoCharKind) {
      this.advance();
      this.push(twoCharKind, twoChar, start);
      return;
    }

    this.push(SINGLE_CHAR_TOKENS[ch] ?? 'UNKNOWN', ch, start);
  }

  private push(kind: TokenKind, value: string, start: LexerMark): void {
    this.tokens.push({ kind, value, span: this.span(start.line, start.col) });
  }

  private span(startLine: number, startCol: number): ASTSourceSpan {
    return {
      file: this.file,
      line: startLine,
      col: startCol,
      endLine: this.line,
      endCol: this.col,
    };
  }

  private peek(offset = 0): string {
    return this.source[this.pos + offset] ?? '';
  }

  private advance(): string {
    const ch = this.source[this.pos++];
    if (ch === '\n') {
      this.line++;
      this.col = 1;
    } else {
      this.col++;
    }
    return ch;
  }

  private done(): boolean {
    return this.pos >= this.source.length;
  }

  private mark(): LexerMark {
    return { line: this.line, col: this.col };
  }
}
