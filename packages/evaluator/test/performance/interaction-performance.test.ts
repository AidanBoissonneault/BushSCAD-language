import { describe, expect, it } from 'vitest';
import { evalOk } from '../core/test-support.js';

const PROVENANCE_BUDGET_MS = 1_500;
const TRANSFER_BUDGET_MS = 100;

describe('interaction provenance performance', () => {
  it('keeps each generated profile linked to its own authored definition', () => {
    const snapshot = evalOk(interactionSource(12)).program.interaction!;
    expect(snapshot.sketchDefinitions).toHaveLength(1);
    const ids = snapshot.entities
      .filter((entity) => entity.kind === 'sketch')
      .map((entity) => entity.id);
    expect(ids).toHaveLength(12);
    expect(snapshot.sketchDefinitions?.[0]?.entityIds).toEqual(ids);
    expect(snapshot.sketchInstances?.[0]?.entityIds).toEqual(ids.slice(0, 1));
  });

  it.each([
    ['small', 1],
    ['large', 240],
  ])(
    'builds and serializes the %s release snapshot within budget',
    (_label, instanceCount) => {
      const started = performance.now();
      const result = evalOk(interactionSource(instanceCount));
      const provenanceMs = performance.now() - started;
      const snapshot = result.program.interaction!;

      const transferStarted = performance.now();
      const transferred = JSON.parse(
        JSON.stringify(snapshot),
      ) as typeof snapshot;
      const transferMs = performance.now() - transferStarted;

      expect(snapshot.entities.length).toBeGreaterThan(instanceCount);
      expect(transferred.entities).toHaveLength(snapshot.entities.length);
      expect(
        provenanceMs,
        `provenance took ${provenanceMs.toFixed(1)} ms`,
      ).toBeLessThan(PROVENANCE_BUDGET_MS);
      expect(
        transferMs,
        `transfer took ${transferMs.toFixed(1)} ms`,
      ).toBeLessThan(TRANSFER_BUDGET_MS);
    },
  );
});

/** Reusing one authored profile stresses the cost of linking loop instances. */
function interactionSource(instanceCount: number): string {
  return `
part interaction_scale {
  for i in range(${instanceCount}) {
    sketch profile = circle(2);
    obj pin = extrude(profile, 2);
  }
}
`;
}
