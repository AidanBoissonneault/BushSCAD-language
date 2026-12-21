import { describe, expect, it, vi } from 'vitest';
import {
  boundsOverlap,
  readBounds,
  readShapeBounds,
} from '../../src/core/shape-bounds.js';

/** Keep all six coordinates distinct to detect transposed native output parameters. */
function boundsKernel() {
  const released = vi.fn();
  const read = vi.fn((...args: { current: number }[]) => {
    [-9, -7, -2, 4, 5, 8].forEach((n, i) => {
      args[i].current = n;
    });
  });
  const add = vi.fn();
  const oc = {
    BRepBndLib: { Add: add },
    Bnd_Box_1: class {
      Get = read;
      delete = released;
    },
  };
  return { oc, read, add, released };
}

describe('native shape bounds', () => {
  it('uses exact geometry for raw and numeric bounds and preserves all six coordinates', () => {
    const { oc, add, released } = boundsKernel();
    const shape = {};
    const raw = readBounds(oc, shape);
    const numeric = readShapeBounds(oc, shape);
    expect(numeric).toEqual({
      xMin: -9,
      xMax: 4,
      yMin: -7,
      yMax: 5,
      zMin: -2,
      zMax: 8,
    });
    expect(
      Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, v.current])),
    ).toEqual(numeric);
    expect(add).toHaveBeenCalledWith(shape, expect.any(oc.Bnd_Box_1), false);
    expect(released).toHaveBeenCalledTimes(2);
  });

  it.each(['add', 'read'] as const)(
    'releases the native box when %s fails',
    (step) => {
      const kernel = boundsKernel();
      kernel[step].mockImplementationOnce(() => {
        throw new Error('invalid shape');
      });
      expect(() => readShapeBounds(kernel.oc, {})).toThrow('invalid shape');
      expect(kernel.released).toHaveBeenCalledOnce();
    },
  );

  it('retains the overlap tolerance at nearly coincident boundaries', () => {
    const { oc } = boundsKernel();
    const a = readBounds(oc, {});
    const b = readBounds(oc, {});
    b.xMin.current = a.xMax.current + 5e-7;
    expect(boundsOverlap(a, b)).toBe(true);
    expect(boundsOverlap(a, b, 0)).toBe(false);
  });
});
