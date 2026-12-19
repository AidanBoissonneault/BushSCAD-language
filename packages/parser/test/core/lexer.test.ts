import { describe, expect, it } from 'vitest';
import { tokenize } from '../../src/core/lexer.js';

describe('lexer', () => {
  it('tokenizes keywords', () => {
    const toks = tokenize(
      'sketch obj extrude cut revolve plant loft guide wrap line arc radius clockwise counterclockwise var env workplane rotate around',
      'test.bscd',
    );
    expect(toks.map(({ kind }) => kind)).toEqual([
      'SKETCH', 'OBJ', 'EXTRUDE', 'CUT', 'REVOLVE', 'PLANT', 'LOFT', 'GUIDE',
      'WRAP', 'LINE', 'ARC', 'RADIUS', 'CLOCKWISE', 'COUNTERCLOCKWISE',
      'VAR', 'ENV', 'WORKPLANE', 'ROTATE', 'AROUND', 'EOF',
    ]);
  });

  it('keeps object prototype property names as identifiers', () => {
    const toks = tokenize('__proto__ constructor toString', 'test.bscd');

    expect(toks.slice(0, 3).map((token) => [token.kind, token.value])).toEqual([
      ['IDENT', '__proto__'],
      ['IDENT', 'constructor'],
      ['IDENT', 'toString'],
    ]);
  });

  it('tokenizes surface modeling keywords', () => {
    const toks = tokenize('surface fill offset_surface thicken', 'test.bscd');
    expect(toks.map((tok) => tok.kind).slice(0, 4)).toEqual([
      'SURFACE',
      'FILL',
      'OFFSET_SURFACE',
      'THICKEN',
    ]);
  });

  it('tokenizes number with unit suffix', () => {
    const toks = tokenize('2mm 0.5in 45deg', 'test.bscd');
    expect(toks[0].kind).toBe('NUMBER');
    expect(toks[0].value).toBe('2');
    expect(toks[1].kind).toBe('UNIT_MM');
    expect(toks[2].kind).toBe('NUMBER');
    expect(toks[2].value).toBe('0.5');
    expect(toks[3].kind).toBe('UNIT_IN');
    expect(toks[4].kind).toBe('NUMBER');
    expect(toks[4].value).toBe('45');
    expect(toks[5].kind).toBe('UNIT_DEG');
  });

  it('extends the numeric span only for a recognized suffix', () => {
    const tokens = tokenize('2mm 3mms4', 'test.bscd');
    expect(tokens.map(({ kind, value, span }) => [kind, value, span.col, span.endCol])).toEqual([
      ['NUMBER', '2', 1, 4],
      ['UNIT_MM', 'mm', 2, 4],
      ['NUMBER', '3', 5, 6],
      ['IDENT', 'mms4', 6, 10],
      ['EOF', '', 10, 10],
    ]);
  });

  it('tokenizes hex color', () => {
    const toks = tokenize('#2563EB', 'test.bscd');
    expect(toks[0].kind).toBe('STRING');
    expect(toks[0].value).toBe('#2563EB');
  });

  it('tokenizes string literals', () => {
    const toks = tokenize('\'hello\' "world"', 'test.bscd');
    expect(toks[0].kind).toBe('STRING');
    expect(toks[0].value).toBe('hello');
    expect(toks[1].kind).toBe('STRING');
    expect(toks[1].value).toBe('world');
  });

  it('tokenizes template strings and cooks TypeScript escapes', () => {
    const toks = tokenize(
      '`line\\n${width + 2} \\`ok\\` ${`nested ${height}`}`',
      'test.bscd',
    );

    expect(toks.map((token) => token.kind)).toEqual([
      'TEMPLATE_START',
      'TEMPLATE_TEXT',
      'TEMPLATE_EXPR_START',
      'IDENT',
      'PLUS',
      'NUMBER',
      'TEMPLATE_EXPR_END',
      'TEMPLATE_TEXT',
      'TEMPLATE_EXPR_START',
      'TEMPLATE_START',
      'TEMPLATE_TEXT',
      'TEMPLATE_EXPR_START',
      'IDENT',
      'TEMPLATE_EXPR_END',
      'TEMPLATE_END',
      'TEMPLATE_EXPR_END',
      'TEMPLATE_END',
      'EOF',
    ]);
    expect(toks[1].value).toBe('line\n');
    expect(toks[7].value).toBe(' `ok` ');
  });

  it('cooks hexadecimal and Unicode template escapes', () => {
    const toks = tokenize('`\\x41\\u0042\\u{43}`', 'test.bscd');

    expect(toks[1]).toMatchObject({ kind: 'TEMPLATE_TEXT', value: 'ABC' });
  });

  it('tokenizes two-char operators', () => {
    const toks = tokenize('== != <= >= && ||', 'test.bscd');
    expect(toks[0].kind).toBe('EQ');
    expect(toks[1].kind).toBe('NEQ');
    expect(toks[2].kind).toBe('LTE');
    expect(toks[3].kind).toBe('GTE');
    expect(toks[4].kind).toBe('AND');
    expect(toks[5].kind).toBe('OR');
  });

  it('tokenizes single = as ASSIGN', () => {
    const toks = tokenize('x = 5', 'test.bscd');
    expect(toks[1].kind).toBe('ASSIGN');
  });

  it('skips line comments', () => {
    const toks = tokenize('var x = 1 // comment\nvar y = 2', 'test.bscd');
    expect(toks.filter((t) => t.kind !== 'EOF').map((t) => t.kind)).toEqual([
      'VAR',
      'IDENT',
      'ASSIGN',
      'NUMBER',
      'VAR',
      'IDENT',
      'ASSIGN',
      'NUMBER',
    ]);
  });

  it('skips block comments', () => {
    const toks = tokenize('var x = /* skip this */ 1', 'test.bscd');
    expect(toks[3].kind).toBe('NUMBER');
  });

  it('tracks line numbers', () => {
    const toks = tokenize('a\nb\nc', 'test.bscd');
    expect(toks[0].span.line).toBe(1);
    expect(toks[1].span.line).toBe(2);
    expect(toks[2].span.line).toBe(3);
  });

  it('ends with EOF', () => {
    const toks = tokenize('', 'test.bscd');
    expect(toks[toks.length - 1].kind).toBe('EOF');
  });
});
