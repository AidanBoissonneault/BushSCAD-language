import { expect, it } from 'vitest';
import {
  colorMaterial,
  findAssignedMaterial,
  materialKeyVariants,
} from '../../src/materials/materials.js';

const first = colorMaterial('111111');
const last = colorMaterial('222222');
const context = {
  catalog: [],
  assignments: [
    { target: 'body', material: first },
    { target: 'B-ody', material: last },
    { target: 'part', material: last },
  ],
};

it('uses the last exact assignment for both direct and enclosing names', () => {
  expect(findAssignedMaterial(context, ['Body'])).toBe(last);
  expect(findAssignedMaterial(context, ['missing', 'Body'])).toBe(last);
});

it('prefers the first inferred assignment before trying an enclosing name', () => {
  expect(findAssignedMaterial(context, ['bodies', 'part'])).toBe(first);
  expect(findAssignedMaterial(context, ['missing'])).toBeNull();
  expect(findAssignedMaterial(context, [])).toBeNull();
});

it('keeps singular and irregular spellings in lookup order', () => {
  expect(materialKeyVariants('bodies')).toEqual(['bodies', 'body', 'bodie']);
  expect(materialKeyVariants('feet')).toEqual(['feet', 'foot', 'feets']);
});
