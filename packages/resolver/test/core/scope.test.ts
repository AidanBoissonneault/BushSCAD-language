import { expect, it } from 'vitest';
import { Scope } from '../../src/core/scope.js';

it('keeps object uniqueness local even when another binding intervenes', () => {
  const parent = new Scope();
  expect(parent.defineObject('body')).toBe(true);
  const child = new Scope(parent);
  expect(child.defineObject('body')).toBe(true);
  child.define('body', 'var');
  expect(child.lookup('body')).toBe('var');
  expect(parent.lookup('body')).toBe('obj');
  expect(child.defineObject('body')).toBe(false);
  expect(child.lookup('body')).toBe('obj');
});

it('resolves distant names and misses without exhausting the stack', () => {
  let scope = new Scope();
  scope.define('width', 'var');
  for (let i = 0; i < 20000; i++) scope = new Scope(scope);
  expect(scope.lookup('width')).toBe('var');
  expect(scope.lookup('height')).toBeNull();
});
