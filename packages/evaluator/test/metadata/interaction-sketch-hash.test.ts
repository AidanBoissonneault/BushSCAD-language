import type { IRPrimitive } from '@bushscad/ir';
import { describe, expect, it } from 'vitest';
import { sketchHash } from '../../src/metadata/interaction-sketch-hash.js';
import { evalOk } from '../core/test-support.js';

describe('sketch interaction signatures', () => {
  it('keeps the same ID through a left-associated chain deeper than native serialization', () => {
    const terms = Array<string>(12000).fill('rect(4,5)');
    const snapshot = evalOk('sketch p=' + terms.join(' + ') + ';').program
      .interaction!;
    // Reference FNV-1a of the compact JSON for 11,999 additions and 12,000 rectangles.
    expect(snapshot.sketchDefinitions![0].id.split('|').at(-1)).toBe('ke0qfg');
  });

  it('encodes deep wrapper fields in insertion order and escapes each name once', () => {
    const leaf: IRPrimitive = { kind: 'circle', diameter: 4 };
    const name = 'a"b\\end\n?';
    const count = 6500;
    let current: IRPrimitive = leaf;
    for (let i = 0; i < count; i++) {
      current = {
        name,
        kind: 'sketchAlias',
        primitive: {
          kind: 'sketchAt',
          primitive: current,
          x: -0,
          y: 1e-8,
        },
      };
    }
    const prefix =
      '{"name":' +
      JSON.stringify(name) +
      ',"kind":"sketchAlias","primitive":{"kind":"sketchAt","primitive":';
    const suffix = ',"x":0,"y":1e-8}}';
    const expected =
      prefix.repeat(count) + JSON.stringify(leaf) + suffix.repeat(count);
    expect(sketchHash(current)).toBe(sketchHash(expected));
  });
});
