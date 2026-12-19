import type { IROp, IRSketch } from '@bushscad/ir';
import { parse } from '@bushscad/parser';
import { resolve } from '@bushscad/resolver';
import { expect } from 'vitest';
import { evaluate, type EvaluateOptions } from '../../src/index.js';

export const noFiles = () => null;

/** Catch setup failures before a negative test can mistake them for evaluator diagnostics. */
function resolveTestSource(src: string, loadAsset?: () => Uint8Array) {
  const parsed = parse(src, 'test.bscd');
  expect(
    parsed.errors,
    `parse errors: ${parsed.errors.map((e) => e.message).join(', ')}`,
  ).toHaveLength(0);
  const resolved = resolve(parsed.ast, 'test.bscd', noFiles, loadAsset);
  expect(
    resolved.errors,
    `resolve errors: ${resolved.errors.map((e) => e.message).join(', ')}`,
  ).toHaveLength(0);
  return resolved.ast;
}

/** Successful cases share error handling even when they need different operation views. */
function evaluateClean(
  src: string,
  options?: EvaluateOptions,
  loadAsset?: () => Uint8Array,
) {
  const result = evaluate(resolveTestSource(src, loadAsset), options);
  expect(
    result.errors,
    result.errors.map((e) => e.message).join(', '),
  ).toHaveLength(0);
  return result;
}

/** Geometry tests normally ignore the part markers that group operations for rendering. */
export function evalOk(src: string, options?: EvaluateOptions) {
  const result = evaluateClean(src, options);
  result.program.ops = result.program.ops.filter((op) => op.kind !== 'part');
  return result;
}

export function evalOps(src: string): IROp[] {
  return evalOk(src).program.ops;
}

/** Metadata assertions need the original part markers and their defaults. */
export function evalOpsWithPartBoundaries(src: string): IROp[] {
  return evaluateClean(src).program.ops;
}

/** Some invalid inputs must fail before they reach evaluation. */
export function resolveErrorMessages(src: string): string[] {
  const parsed = parse(src, 'test.bscd');
  const parseMessages = parsed.errors.map(({ message }) => message);
  expect(parseMessages, `parse errors: ${parseMessages.join(', ')}`).toEqual(
    [],
  );
  return resolve(parsed.ast, 'test.bscd', noFiles).errors.map(
    (error) => error.message,
  );
}

/** Keep source spans intact for tests that distinguish errors on the same line. */
export function evalErrors(
  src: string,
  options?: EvaluateOptions,
): ReturnType<typeof evaluate>['errors'] {
  return evaluate(resolveTestSource(src), options).errors;
}

export function evalErrorMessages(src: string): string[] {
  return evalErrors(src).map((error) => error.message);
}

export function opsOfKind<T extends IROp>(ops: IROp[], kind: T['kind']): T[] {
  return ops.filter((op) => op.kind === kind) as T[];
}

type ProfileSketch = IRSketch & {
  primitive: Extract<IRSketch['primitive'], { kind: 'profile' }>;
};

/** Fail at the missing profile before tests inspect segments and constraint metadata. */
export function expectProfileSketch(
  sketch: IRSketch | undefined,
): ProfileSketch {
  expect(sketch?.primitive.kind).toBe('profile');
  if (!sketch || sketch.primitive.kind !== 'profile') {
    throw new Error('Expected a profile sketch');
  }
  return sketch as ProfileSketch;
}

/** A sentinel asset isolates reference binding from filesystem and kernel availability. */
export function evalOkWithAssets(src: string) {
  return evaluateClean(src, undefined, () => new Uint8Array([0]));
}
