import {
  interactionId,
  interactionSpanKey,
  renderedTargetsForEntity,
  sourceEntitiesForTarget,
  type InteractionSnapshot,
} from '../../src/index.js';
import { describe, expect, it } from 'vitest';

const span = {
  file: 'C:\\models\\part.bscd',
  line: 2,
  col: 1,
  endLine: 4,
  endCol: 2,
};

describe('interaction provenance contract', () => {
  it('encodes the entrypoint and imported path separately and keeps empty fields', () => {
    const point = { file: 'C:\\other #1\\a|b.bscd', line: 8, col: 0 };
    expect(interactionSpanKey(point)).toBe('C:/other #1/a|b.bscd:8:0:8:0');
    expect(interactionId('entity|ref', 'main 50%.bscd', point, 'body:1')).toBe(
      'entity%7Cref|main%2050%25.bscd|C%3A%2Fother%20%231%2Fa%7Cb.bscd%3A8%3A0%3A8%3A0|body%3A1|',
    );
  });

  it('escapes repeated names and path separators once per field', () => {
    const point = { file: 'demo/a.bscd', line: 1, col: 2 };
    expect(interactionId('entity', point.file, point, 'a|b', 'a|b')).toBe(
      'entity|demo%2Fa.bscd|demo%2Fa.bscd%3A1%3A2%3A1%3A2|a%7Cb|a%7Cb',
    );
  });

  it('normalizes path separators and includes instance paths in stable IDs', () => {
    const windows = interactionId('entity', span.file, span, 'body', 'loop:2');
    const slash = interactionId(
      'entity',
      'C:/models/part.bscd',
      { ...span, file: 'C:/models/part.bscd' },
      'body',
      'loop:2',
    );

    expect(windows).toBe(slash);
    expect(interactionId('entity', span.file, span, 'body', 'loop:3')).not.toBe(
      windows,
    );
  });

  it('traverses topology in both source-to-render and render-to-source directions', () => {
    const snapshot: InteractionSnapshot = {
      version: 1,
      entrypoint: span.file,
      entities: [
        {
          id: 'body',
          kind: 'object',
          name: 'body',
          declarationSpan: span,
          effectIds: [],
          rendered: true,
        },
        {
          id: 'top-face',
          kind: 'face',
          name: 'body.top',
          ownerId: 'body',
          declarationSpan: span,
          effectIds: [],
          rendered: true,
        },
      ],
      effects: [],
      references: [],
      topology: [
        {
          meshIndex: 0,
          partEntityId: 'part',
          objectEntityId: 'body',
          faces: [
            {
              id: 'face-geometry',
              ownerEntityId: 'body',
              semanticTargetIds: ['top-face'],
              triangleStart: 0,
              triangleCount: 2,
            },
          ],
          edges: [],
          corners: [],
        },
      ],
    };

    expect(renderedTargetsForEntity(snapshot, 'top-face')).toEqual([
      'face-geometry',
    ]);
    expect(
      sourceEntitiesForTarget(snapshot, 'face-geometry').map((e) => e.id),
    ).toEqual(['body', 'top-face']);
  });
});
