import type { PartDecl, Program, SketchDecl } from '@bushscad/ir';
import { parse } from '../../src/core/parser.js';
import { part } from './part-selectors.js';

/** Fail before checking AST shape if recovery produced a partial tree. */
export function parseOk(src: string): Program {
  const result = parse(src, 'test.bscd');
  if (result.errors.length > 0) {
    throw new Error(
      `Expected no parse errors: ${result.errors.map((error) => error.message).join('; ')}`,
    );
  }
  return result.ast;
}

/** Recovery tests need every diagnostic even when the parser returns a partial tree. */
export function parseErrors(source: string): string[] {
  return parse(source, 'test.bscd').errors.map((error) => error.message);
}

/** Require a valid enclosing part before inspecting nested operations. */
export function parsePart(source: string, name = 'p'): PartDecl {
  return part(parseOk(source), name);
}

/** Fail at lookup if recovery skipped the declaration under test. */
export function firstSketch(ast: Program): SketchDecl {
  const sketch = ast.statements.find((stmt) => stmt.kind === 'sketch');
  if (!sketch) throw new Error('Expected a sketch declaration');
  return sketch;
}
