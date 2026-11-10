/**
 * Checks OCCT face and explorer handles are released on every traversal path.
 */

import { describe, expect, it, vi } from 'vitest';
import {
  forEachShapeFace,
  someShapeFace,
} from '../../src/topology/shape-explorers.js';

describe('shape face traversal', () => {
  it('releases every face and the explorer after a complete scan', () => {
    const first = face();
    const second = face();
    const { oc, explorer } = faceTraversal([first, second]);
    const visit = vi.fn();

    forEachShapeFace(oc, {}, visit);

    expect(visit).toHaveBeenNthCalledWith(1, first);
    expect(visit).toHaveBeenNthCalledWith(2, second);
    expect(first.delete).toHaveBeenCalledOnce();
    expect(second.delete).toHaveBeenCalledOnce();
    expect(explorer.delete).toHaveBeenCalledOnce();
  });

  it('releases the matching face and explorer when a scan stops early', () => {
    const first = face();
    const second = face();
    const { oc, explorer } = faceTraversal([first, second]);
    const visit = vi.fn((candidate: object) => candidate === first);

    expect(someShapeFace(oc, {}, visit)).toBe(true);

    expect(visit).toHaveBeenCalledOnce();
    expect(first.delete).toHaveBeenCalledOnce();
    expect(second.delete).not.toHaveBeenCalled();
    expect(explorer.delete).toHaveBeenCalledOnce();
  });

  it('returns false and releases all faces when there is no match', () => {
    const first = face();
    const second = face();
    const { oc, explorer } = faceTraversal([first, second]);

    expect(someShapeFace(oc, {}, () => false)).toBe(false);

    expect(first.delete).toHaveBeenCalledOnce();
    expect(second.delete).toHaveBeenCalledOnce();
    expect(explorer.delete).toHaveBeenCalledOnce();
  });

  it('releases the current face and explorer when a callback throws', () => {
    const current = face();
    const { oc, explorer } = faceTraversal([current]);

    expect(() =>
      forEachShapeFace(oc, {}, () => {
        throw new Error('face processing failed');
      }),
    ).toThrow('face processing failed');

    expect(current.delete).toHaveBeenCalledOnce();
    expect(explorer.delete).toHaveBeenCalledOnce();
  });
});

/**
 * Creates a disposable face wrapper for traversal lifecycle checks.
 */
function face() {
  return { delete: vi.fn() };
}

/**
 * Creates a minimal OCCT face explorer with a tracked native lifetime.
 */
function faceTraversal(faces: object[]) {
  let index = 0;
  const explorer = {
    More: () => index < faces.length,
    Current: () => faces[index],
    Next: () => {
      index += 1;
    },
    delete: vi.fn(),
  };
  /** Returns the tracked explorer when the production code constructs it. */
  function ExplorerConstructor() {
    return explorer;
  }
  const oc = {
    TopAbs_ShapeEnum: { TopAbs_FACE: 1, TopAbs_SHAPE: 2 },
    TopExp_Explorer_2: ExplorerConstructor,
    TopoDS: { Face_1: (shape: object) => shape },
  };
  return { oc: oc as never, explorer };
}
