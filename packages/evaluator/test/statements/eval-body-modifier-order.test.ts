/** Verifies source ordering and per-call batching for body blend operations. */

import { describe, expect, it } from 'vitest';
import type { IRChamfer, IRFillet } from '@bushscad/ir';
import { evalOk } from '../core/test-support.js';

describe('body fillet and chamfer operation order', () => {
  it('emits blends where called, before later body geometry', () => {
    const { program } = evalOk(`
base_unit = mm;
part plate {
  sketch base = rect(40, 30);
  obj body = extrude(base, 10);
  fillet(@body.top.edges, 1);

  sketch pocket_profile = rect(4, 6);
  obj pocket = cut(pocket_profile, through body, @body.top.center);
  chamfer(@body.bottom.edges, 0.5);
}
`);
    const filletIndex = program.ops.findIndex((op) => op.kind === 'fillet');
    const cutIndex = program.ops.findIndex((op) => op.kind === 'cut');
    const chamferIndex = program.ops.findIndex((op) => op.kind === 'chamfer');

    expect(filletIndex).toBeGreaterThan(-1);
    expect(filletIndex).toBeLessThan(cutIndex);
    expect(cutIndex).toBeLessThan(chamferIndex);
  });

  it('batches expanded selectors per call but assigns later calls a new batch', () => {
    const { program } = evalOk(`
base_unit = mm;
part plate {
  sketch base = rect(40, 30);
  obj body = extrude(base, 10);
  fillet([@body.top.edges, @body.front.edges], 1);
  fillet(@body.bottom.edges, 0.5);
  chamfer(@body.back.edges, 0.25);
}
`);
    const fillets = program.ops.filter(
      (op): op is IRFillet => op.kind === 'fillet',
    );
    const chamfer = program.ops.find(
      (op): op is IRChamfer => op.kind === 'chamfer',
    );

    expect(fillets).toHaveLength(3);
    expect(fillets[0]?.modifierBatchId).toBe(fillets[1]?.modifierBatchId);
    expect(fillets[1]?.modifierBatchId).not.toBe(
      fillets[2]?.modifierBatchId,
    );
    expect(fillets[2]?.modifierBatchId).toBeLessThan(
      chamfer?.modifierBatchId ?? Infinity,
    );
  });
});
