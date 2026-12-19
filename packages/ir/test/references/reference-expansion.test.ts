import { expect, it } from 'vitest';
import {
  expandFaceRef,
  normalizeReferenceParts,
  type FaceRefSegment,
} from '../../src/index.js';

const span = { file: 'part.bscd', line: 1, col: 1, endLine: 1, endCol: 6 };

it('keeps Cartesian order and independent chains with member and delimiter spans', () => {
  const first = { ...span, col: 2 };
  const delimiterSpan = { ...span, col: 4 };
  const group: FaceRefSegment = {
    kind: 'group',
    options: ['a', 'b'],
    memberSpans: [first],
    delimiterSpan,
    span,
  };
  const tail: FaceRefSegment = { kind: 'name', value: 'top', span };
  const chain = [group, group, tail];
  const refs = expandFaceRef({ kind: 'faceRef', chain, span });
  expect(
    refs.map((ref) =>
      ref.chain.map((segment) => segment.kind === 'name' && segment.value),
    ),
  ).toEqual([
    ['a', 'a', 'top'],
    ['a', 'b', 'top'],
    ['b', 'a', 'top'],
    ['b', 'b', 'top'],
  ]);
  expect(refs[1].chain[0].span).toBe(first);
  expect(refs[1].chain[1].span).toBe(span);
  expect(refs[1].chain[1].expandedFrom).toBe(delimiterSpan);
  refs[0].chain.pop();
  expect(refs[1].chain).toHaveLength(3);
  expect(chain).toEqual([group, group, tail]);
});

it('preserves explicit names while qualifying relative aliases without mutating the input', () => {
  const input = ['lip', 'front_edge'];
  expect(
    normalizeReferenceParts(input, { relativeObjectName: 'body' }),
  ).toEqual(['body', 'face', 'lip', 'edge', 'front']);
  expect(input).toEqual(['lip', 'front_edge']);
  expect(normalizeReferenceParts(['body', 'face', 'front_edge'])).toEqual([
    'body',
    'face',
    'front_edge',
  ]);
});
