import { describe, expect, it } from 'vitest';
import { resolveErrors } from '../core/test-support.js';

describe('expression references', () => {
  it('checks both branches, operands and call arguments in source order', () => {
    const errors = resolveErrors('var chosen = a ? b + c * d : min(e, f);');
    expect(errors).toEqual(
      ['a', 'b', 'c', 'd', 'e', 'f'].map(
        (name) => `Undefined variable '${name}'`,
      ),
    );
  });

  it('resolves long left-associated chains without using a call frame per term', () => {
    const errors = resolveErrors(
      `var result = firstTerm${'+1'.repeat(12000)}+lastTerm;`,
    );
    expect(errors).toEqual([
      "Undefined variable 'firstTerm'",
      "Undefined variable 'lastTerm'",
    ]);
  });
});
