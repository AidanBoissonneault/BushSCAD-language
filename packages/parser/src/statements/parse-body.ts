import { ParseRecovery } from '../core/errors.js';
import type { ComponentBody, ComponentStatement } from '@bushscad/ir';
import type { Parser } from '../core/parser.js';
import {
  parseComponentStatement,
  isReturnEntryStart,
} from './parse-statement.js';

export { parseTopLevelStatement } from './parse-statement.js';

/** Nested components restore normal terminators even inside a return entry. */
export function parseComponentBody(p: Parser): ComponentBody {
  return parseBody(p, true);
}

/** Return entries use commas so an accidental semicolon gets a targeted diagnostic. */
export function parseReturnBody(p: Parser): ComponentBody {
  return parseBody(p, false);
}

/** Stop before a recognizable entry so a malformed sibling cannot swallow it. */
function syncToReturnEntry(p: Parser): void {
  while (!p.check('EOF', 'RBRACE')) {
    if (p.eat('COMMA')) return;
    if (p.eat('SEMICOLON')) return;
    if (isReturnEntryStart(p)) return;
    p.advance();
  }
}

/** Restore the enclosing separator policy even when recovery abandons this block. */
function parseBody(p: Parser, allowSemicolons: boolean): ComponentBody {
  const start = p.peek().span;
  p.expect('LBRACE');
  const statements: ComponentStatement[] = [];
  const prev = p.allowStatementSemicolons;
  p.allowStatementSemicolons = allowSemicolons;
  try {
    while (!p.check('RBRACE', 'EOF')) {
      try {
        const stmt = parseComponentStatement(p);
        if (stmt) statements.push(stmt);

        if (!allowSemicolons) requireReturnSeparator(p);
      } catch (e) {
        if (!(e instanceof ParseRecovery)) throw e;
        if (allowSemicolons) p.recoverToStatement();
        else syncToReturnEntry(p);
      }
    }
  } finally {
    p.allowStatementSemicolons = prev;
  }
  p.expect('RBRACE');
  return { statements, span: p.spanFrom(start) };
}

/** A trailing comma is optional. Consume stray semicolons so recovery points at the separator. */
function requireReturnSeparator(p: Parser): void {
  if (p.eat('COMMA') || p.check('RBRACE', 'EOF')) return;
  const semi = p.eat('SEMICOLON');
  if (semi) {
    p.addError(
      `Expected ',' between return entries; semicolons are not allowed inside return blocks`,
      semi.span,
    );
    return;
  }
  p.addError(`Expected ',' between return entries`, p.peek().span);
}
