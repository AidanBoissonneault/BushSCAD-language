import type { IRAssert, IRAssertExpr } from '@bushscad/ir';

/** A deferred formula stays in the program all the way to the OCCT worker. */
export function deepAssertion(terms: number): IRAssert {
  let left: IRAssertExpr = { kind: 'query', fn: 'volume', args: ['body'] };
  const one = { kind: 'literal', value: 1 } as const;
  for (let index = 0; index < terms; index++) {
    left = { kind: 'binary', op: '+', left, right: one };
  }
  return {
    kind: 'assert',
    left,
    op: '>',
    right: one,
    severity: 'error',
    message: null,
    span: { file: 'body.bscd', line: 2, col: 1 },
  };
}
