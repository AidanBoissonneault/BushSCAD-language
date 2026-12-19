import { parse } from '@bushscad/parser';
import { expect } from 'vitest';
import type { AssetLoader, FileLoader } from '../../src/index.js';
import { resolve } from '../../src/index.js';

export const noFiles: FileLoader = () => null;

/** Syntax errors would mask the resolver diagnostic under test. */
function parseResolverSource(src: string) {
  const parsed = parse(src, 'test.bscd');
  expect(
    parsed.errors,
    `parse errors: ${parsed.errors.map((error) => error.message).join(', ')}`,
  ).toHaveLength(0);
  return parsed.ast;
}

/** Include locations so failures in multiline fixtures point to the bad binding. */
export function resolveOk(src: string): void {
  const result = resolve(parseResolverSource(src), 'test.bscd', noFiles);
  if (result.errors.length > 0) {
    const msgs = result.errors
      .map((e) => `  ${e.span.line}:${e.span.col} — ${e.message}`)
      .join('\n');
    throw new Error(`Expected no resolve errors, got:\n${msgs}`);
  }
}

/** Isolate message assertions from file locations in inline fixtures. */
export function resolveErrors(
  src: string,
  loadFile: FileLoader = noFiles,
): string[] {
  return resolve(
    parseResolverSource(src),
    'test.bscd',
    loadFile,
  ).errors.map((error) => error.message);
}

/** Inject binary fixtures without requiring filesystem access. */
export function resolveErrorsWithAssets(
  src: string,
  loadAsset: AssetLoader,
): string[] {
  const parsed = parse(src, 'test.bscd');
  return resolve(parsed.ast, 'test.bscd', noFiles, loadAsset).errors.map(
    (e) => e.message,
  );
}
