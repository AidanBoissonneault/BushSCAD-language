import { parse } from '@bushscad/parser';
import { describe, expect, it } from 'vitest';
import type { FileLoader } from '../../src/index.js';
import { resolve } from '../../src/index.js';
import { resolveErrors } from './test-support.js';

describe('import resolution', () => {
  it('keeps dependencies first and binds aliases to the last export in request order', () => {
    const files: Record<string, string> = {
      'lib.bscd': "export var a=1; import './child.bscd'; export var a=2;",
      'child.bscd': 'export var z=2;',
    };
    const parsed = parse(
      "import { a as b, missing, a as c } from './lib.bscd';",
      'main.bscd',
    );
    expect(parsed.errors).toEqual([]);
    const result = resolve(
      parsed.ast,
      'main.bscd',
      (key) => files[key] ?? null,
    );
    expect(result.errors.map((e) => e.message)).toEqual([
      "'missing' not found in './lib.bscd'",
    ]);
    expect(result.ast.statements[0]).toMatchObject({
      resolved: [
        { kind: 'import', path: './child.bscd' },
        { kind: 'export', statement: { name: 'b', value: { value: 2 } } },
        { kind: 'export', statement: { name: 'c', value: { value: 2 } } },
      ],
    });
  });
  it('keeps private parts isolated between sibling imports', () => {
    const files: Record<string, string> = {
      'left.bscd': 'part hidden { sketch s=rect(1,2); }',
      'right.bscd': 'place(hidden);',
    };
    expect(
      resolveErrors(
        "import './left.bscd'; import './right.bscd';",
        (key) => files[key] ?? null,
      ),
    ).toEqual(["Undefined placeable 'hidden' in place"]);
  });
  it('circular import detected', () => {
    const fileMap: Record<string, string> = {
      'a.bscd': "import './b.bscd';",
      'b.bscd': "import './a.bscd';",
    };
    const loader: FileLoader = (p) => fileMap[p] ?? null;

    const parsed = parse("import './b.bscd';", 'a.bscd');
    const result = resolve(parsed.ast, 'a.bscd', loader);
    expect(
      result.errors.some((e) => e.message.includes('Circular import')),
    ).toBe(true);
  });

  it('unresolvable import file → error', () => {
    const errors = resolveErrors("import './missing.bscd';");
    expect(errors.some((e) => e.includes('Cannot load import'))).toBe(true);
  });

  it('named import resolves symbol into scope', () => {
    const fileMap: Record<string, string> = {
      'hw.bscd':
        'export part bracket { sketch b = rect(10, 10); obj b = extrude(b, 5); }',
    };
    const loader: FileLoader = (p) => fileMap[p] ?? null;
    const parsed = parse(
      `
import { bracket } from './hw.bscd';
part frame {
    sketch base = rect(120, 80);
    obj base = extrude(base, 10);
    place(bracket, @base.top.center);
}
`,
      'main.bscd',
    );
    const result = resolve(parsed.ast, 'main.bscd', loader);
    expect(result.errors).toHaveLength(0);
  });

  it('import all exports resolves symbol into scope', () => {
    const fileMap: Record<string, string> = {
      'hw.bscd':
        'export part bracket { sketch b = rect(10, 10); obj b = extrude(b, 5); }',
    };
    const loader: FileLoader = (p) => fileMap[p] ?? null;
    const parsed = parse(
      `
import './hw.bscd';
part frame {
    sketch base = rect(120, 80);
    obj base = extrude(base, 10);
    place(bracket, @base.top.center);
}
`,
      'main.bscd',
    );
    const result = resolve(parsed.ast, 'main.bscd', loader);
    expect(result.errors).toHaveLength(0);
  });

  it('imports exported refs as hidden reusable components', () => {
    const fileMap: Record<string, string> = {
      'hw.bscd': `
export ref bracket {
  sketch b = rect(this.width / 2, 10);
  obj b = extrude(b, 5);
}
`,
    };
    const loader: FileLoader = (p) => fileMap[p] ?? null;
    const parsed = parse(
      `
import { bracket } from './hw.bscd';
part frame {
  sketch base = rect(120, 80);
  obj base = extrude(base, 10);
  place(bracket, @base.top.center);
}
`,
      'main.bscd',
    );

    const result = resolve(parsed.ast, 'main.bscd', loader);
    expect(result.errors).toHaveLength(0);
  });

  it('keeps local refs private to their declaring file', () => {
    const fileMap: Record<string, string> = {
      'hw.bscd': 'ref bracket { obj body = cube([10, 10, 5]); }',
    };
    const loader: FileLoader = (p) => fileMap[p] ?? null;
    const parsed = parse("import { bracket } from './hw.bscd';", 'main.bscd');

    const result = resolve(parsed.ast, 'main.bscd', loader);

    expect(
      result.errors.some((error) =>
        error.message.includes("'bracket' not found in './hw.bscd'"),
      ),
    ).toBe(true);
  });

  it('named import cannot access non-exported symbols', () => {
    const fileMap: Record<string, string> = {
      'hw.bscd':
        'part private_bracket { sketch b = rect(10, 10); obj b = extrude(b, 5); }',
    };
    const loader: FileLoader = (p) => fileMap[p] ?? null;
    const parsed = parse(
      "import { private_bracket } from './hw.bscd';",
      'main.bscd',
    );
    const result = resolve(parsed.ast, 'main.bscd', loader);
    expect(
      result.errors.some((e) =>
        e.message.includes("'private_bracket' not found"),
      ),
    ).toBe(true);
  });
});
