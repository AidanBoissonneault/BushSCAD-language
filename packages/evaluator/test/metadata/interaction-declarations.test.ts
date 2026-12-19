import type { Program, SourceSpan } from '@bushscad/ir';
import { parse } from '@bushscad/parser';
import { describe, expect, it } from 'vitest';
import {
  collectInteractionDeclarationSpans,
  declarationLookup,
} from '../../src/metadata/interaction-declarations.js';

const outerSpan: SourceSpan = {
  file: 'model.bscd',
  line: 1,
  col: 1,
  endLine: 12,
  endCol: 1,
};
const innerSpan: SourceSpan = {
  file: 'model.bscd',
  line: 3,
  col: 2,
  endLine: 5,
  endCol: 8,
};

describe('interaction declaration spans', () => {
  it('visits shared imports, both branches and return blocks once in source order', () => {
    const main = parse(
      `
import './one.bscd';
export part outer {
  if true { obj leftSide = cube(1); } else { sketch rightSide = circle(1); }
}
fn make() { return { obj result = cube(1), } }
`,
      'main.bscd',
    );
    const library = parse('export sketch first = circle(1);', 'one.bscd');
    expect([...main.errors, ...library.errors]).toEqual([]);
    const dependency = main.ast.statements[0];
    if (dependency.kind !== 'import') throw new Error('Expected an import');
    dependency.resolved = [
      ...library.ast.statements,
      dependency,
      ...library.ast.statements,
    ];
    expect(
      collectInteractionDeclarationSpans(main.ast).map(({ name }) => name),
    ).toEqual(['first', 'outer', 'leftSide', 'rightSide', 'result']);
  });

  it('finds the narrowest enclosing declaration before nonmatching neighbors', () => {
    const enclosing = {
      span: { ...outerSpan, endLine: 800 },
      name: 'enclosing',
    };
    const profile = { span: { ...innerSpan, endLine: 640 }, name: 'profile' };
    const neighbors = Array.from({ length: 512 }, (_, i) => ({
      name: `neighbor${i}`,
      span: { file: outerSpan.file, line: i + 6, col: 1, endCol: 5 },
    }));
    const lookup = declarationLookup([enclosing, ...neighbors, profile]);
    expect(lookup({ file: outerSpan.file, line: 510, col: 5 })).toBe(
      neighbors[504],
    );
    expect(
      lookup({
        file: outerSpan.file,
        line: 510,
        col: 5,
        endLine: 640,
        endCol: 8,
      }),
    ).toBe(profile);
    expect(
      lookup({
        file: outerSpan.file,
        line: 510,
        col: 5,
        endLine: 640,
        endCol: 9,
      }),
    ).toBe(enclosing);
  });

  it('keeps the original declaration order across overlapping ranges on one line', () => {
    const first = {
      span: { file: 'one', line: 1, col: 12, endCol: 30 },
      name: 'first',
    };
    const second = {
      span: { file: 'one', line: 1, col: 2, endCol: 20 },
      name: 'second',
    };
    const span = { file: 'one', line: 1, col: 12, endCol: 20 };
    expect(declarationLookup([first, second])(span)).toBe(first);
    expect(declarationLookup([second, first])(span)).toBe(second);
  });

  it('collects valid declarations once and chooses the narrowest containing span', () => {
    const inner = {
      kind: 'sketch',
      name: 'profile',
      nameSpan: { ...innerSpan, endLine: undefined, endCol: undefined },
      span: innerSpan,
    };
    const outer: {
      kind: string;
      name: string;
      span: SourceSpan;
      body: unknown[];
    } = {
      kind: 'part',
      name: 'housing',
      span: outerSpan,
      body: [inner],
    };
    const program = {
      kind: 'program',
      baseUnit: null,
      workplane: null,
      span: outerSpan,
      statements: [outer, { kind: 'unknown', span: outerSpan }],
    } as unknown as Program;
    outer.body.push(outer);

    const declarations = collectInteractionDeclarationSpans(program);

    expect(declarations).toEqual([
      { span: outerSpan, name: 'housing' },
      {
        span: innerSpan,
        linkSpan: inner.nameSpan,
        name: 'profile',
      },
    ]);
    expect(
      declarationLookup(declarations)({
        file: 'model.bscd',
        line: 4,
        col: 2,
        endLine: 4,
        endCol: 4,
      }),
    ).toEqual({ span: innerSpan, linkSpan: inner.nameSpan, name: 'profile' });
  });

  it('preserves authored order for equal widths across lines and ignores imported spans', () => {
    const span = {
      file: 'part.bscd',
      line: 2,
      col: 1,
      endLine: 2,
      endCol: 100001,
    };
    const local = { span, name: 'local' };
    const outer = { span: { ...span, line: 1, endCol: 1 }, name: 'outer' };
    const imported = {
      span: { ...span, file: 'other.bscd', endCol: 2 },
      name: 'imported',
    };
    const op = { file: span.file, line: 2, col: 1 };
    expect(declarationLookup([imported, outer, local])(op)).toBe(outer);
    expect(declarationLookup([imported, local, outer])(op)).toBe(local);
  });

  it('falls back to the operation span when no declaration contains it', () => {
    const operationSpan: SourceSpan = {
      file: 'other.bscd',
      line: 20,
      col: 1,
      endLine: 20,
      endCol: 5,
    };
    expect(declarationLookup([])(operationSpan)).toEqual({
      span: operationSpan,
    });
  });
});
