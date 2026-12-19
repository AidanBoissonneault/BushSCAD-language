import type {
  ForStatement,
  GridIter,
  WithinClause,
  WithinDim,
  Expr,
  ComponentBody,
  IfStatement,
} from '@bushscad/ir';
import type { Parser } from '../core/parser.js';

import { parseOrderedExprArgs } from '../expressions/parse-ordered-args.js';
import { parseFaceRefFromIdent } from '../references/parse-refs.js';
/** Validate binding arity after parsing the iterator so errors can name its kind. */
export function parseFor(p: Parser): ForStatement {
  const start = p.advance().span;

  let binding: string | [string, string];
  if (p.eat('LPAREN')) {
    const a = p.expect('IDENT');
    p.expect('COMMA');
    const b = p.expect('IDENT');
    p.expect('RPAREN');
    if (a.value === b.value) {
      p.addError(`Duplicate loop binding '${b.value}'`, b.span);
    }
    binding = [a.value, b.value];
  } else {
    binding = p.expect('IDENT').value;
  }

  p.expect('IN');
  const iterator = parseIterator(p);
  if (
    Array.isArray(binding) &&
    (iterator.kind === 'range' || iterator.kind === 'radial')
  ) {
    p.addError(`${iterator.kind} loops accept only one binding name`, start);
  }
  const where: Expr | null = p.eat('WHERE') ? p.parseExpr() : null;
  const within: WithinClause | null = p.check('WITHIN')
    ? parseWithinClause(p)
    : null;
  const body = p.parseComponentBody();
  return {
    kind: 'for',
    binding,
    iterator,
    where,
    within,
    body,
    span: p.spanFrom(start),
  };
}

function parseWithinClause(p: Parser): WithinClause {
  const start = p.advance().span;
  const dims: WithinDim[] = [];
  if (p.eat('LPAREN')) {
    while (!p.check('RPAREN', 'EOF')) {
      dims.push(parseWithinDim(p));
      if (!p.eat('COMMA')) break;
    }
    p.expect('RPAREN');
  } else {
    dims.push(parseWithinDim(p));
  }
  return { dims, span: p.spanFrom(start) };
}

/** A final dimension selects a face property. Other dotted references remain expressions. */
function parseWithinDim(p: Parser): WithinDim {
  const start = p.peek().span;
  if (p.check('IDENT') && p.peek(1).kind === 'DOT') {
    const ref = parseFaceRefFromIdent(p, p.advance());
    const last = ref.chain[ref.chain.length - 1];
    if (
      ref.chain.length >= 2 &&
      last.kind === 'name' &&
      (last.value === 'width' ||
        last.value === 'height' ||
        last.value === 'length')
    ) {
      return {
        kind: 'faceDim',
        ref: { ...ref, chain: ref.chain.slice(0, -1) },
        dim: last.value === 'length' ? 'height' : last.value,
        span: p.spanFrom(start),
      };
    }
    return { kind: 'expr', expr: ref, span: p.spanFrom(start) };
  }
  return { kind: 'expr', expr: p.parseExpr(), span: p.spanFrom(start) };
}

function parseIterator(p: Parser): ForStatement['iterator'] {
  const t = p.peek();
  if (t.kind === 'RANGE') return parseRangeIterator(p);
  if (t.kind === 'GRID') return parseGridIterator(p);
  if (t.kind === 'RADIAL') return parseRadialIterator(p);
  if (t.kind === 'ENUMERATE') return parseEnumerateIterator(p);
  return { kind: 'list', expr: p.parseExpr() };
}

/** A single positional argument bounds the range, while a single named label can designate any slot. */
function parseRangeIterator(p: Parser): ForStatement['iterator'] {
  p.advance();
  p.expect('LPAREN');
  if (currentArgListHasNamedArg(p)) {
    const args = parseOrderedExprArgs(p, 'range', [
      { name: 'start' },
      { name: 'end', aliases: ['count'], required: true },
      { name: 'step' },
    ]);
    p.expect('RPAREN');
    return {
      kind: 'range',
      start: args.start,
      end: args.end!,
      step: args.step,
    };
  }
  const first = p.parseExpr();
  if (p.eat('COMMA')) {
    const second = p.parseExpr();
    if (p.eat('COMMA')) {
      const step = p.parseExpr();
      p.expect('RPAREN');
      return { kind: 'range', start: first, end: second, step };
    }
    p.expect('RPAREN');
    return { kind: 'range', start: first, end: second };
  }
  p.expect('RPAREN');
  return { kind: 'range', end: first };
}

function parseGridIterator(p: Parser): GridIter {
  p.advance();
  p.expect('LPAREN');
  const args = parseOrderedExprArgs(p, 'grid', [
    { name: 'cols', required: true },
    { name: 'rows', required: true },
    { name: 'spacing' },
    { name: 'spacingX', aliases: ['spacing_x'] },
    { name: 'spacingY', aliases: ['spacing_y'] },
  ]);
  p.expect('RPAREN');
  return {
    kind: 'grid',
    cols: args.cols!,
    rows: args.rows!,
    spacing: args.spacing,
    spacingX: args.spacingX,
    spacingY: args.spacingY,
  };
}

function parseRadialIterator(p: Parser): ForStatement['iterator'] {
  p.advance();
  p.expect('LPAREN');
  const args = parseOrderedExprArgs(p, 'radial', [
    { name: 'count', required: true },
    { name: 'start' },
    { name: 'sweep' },
  ]);
  p.expect('RPAREN');
  return {
    kind: 'radial',
    count: args.count!,
    start: args.start,
    sweep: args.sweep,
  };
}

/** Labels in nested calls must not change how the enclosing range binds its operands. */
function currentArgListHasNamedArg(p: Parser): boolean {
  let depth = 0;
  for (let offset = 0; ; offset++) {
    const current = p.peek(offset);
    if (current.kind === 'EOF') return false;
    if (current.kind === 'LPAREN') depth++;
    if (current.kind === 'RPAREN') {
      if (depth === 0) return false;
      depth--;
    }
    if (
      depth === 0 &&
      p.isNamedArgToken(current) &&
      p.peek(offset + 1).kind === 'COLON'
    ) {
      return true;
    }
  }
}

function parseEnumerateIterator(p: Parser): ForStatement['iterator'] {
  p.advance();
  p.expect('LPAREN');
  const expr = p.parseExpr();
  p.expect('RPAREN');
  return { kind: 'enumerate', expr };
}

/** Each branch needs its own component body for lexical scope. */
export function parseIf(p: Parser): IfStatement {
  const start = p.advance().span;
  const condition = p.parseExpr();
  const then = p.parseComponentBody();
  const else_: ComponentBody | null = p.eat('ELSE')
    ? p.parseComponentBody()
    : null;
  return { kind: 'if', condition, then, else: else_, span: p.spanFrom(start) };
}
