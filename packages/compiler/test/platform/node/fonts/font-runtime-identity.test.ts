import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { join, dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { afterAll, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ index: new Map<string, string>() }));
vi.mock('../../../../src/platform/node/fonts/installed-font-index.js', () => ({
  installedFontDirectories: () => [],
  indexFontDirectories: () => mocks.index,
}));
import { fontRuntimeIdentity } from '../../../../src/platform/node/fonts/font-runtime-identity.js';
let root: string;
afterAll(async () => {
  if (
    root &&
    dirname(root) === resolve(tmpdir()) &&
    root.startsWith(join(tmpdir(), 'bushscad-font-identity-'))
  )
    await rm(root, { recursive: true, force: true });
});

describe('comparison font inputs', () => {
  it('invalidates identity when an installed font outline or family mapping changes', async () => {
    root = await mkdtemp(join(tmpdir(), 'bushscad-font-identity-'));
    const font = join(root, 'test.ttf');
    await writeFile(font, 'first outline');
    mocks.index.set('test family', font);
    const first = await fontRuntimeIdentity();
    expect(await fontRuntimeIdentity()).toBe(first);
    await writeFile(font, 'second outline');
    const second = await fontRuntimeIdentity();
    expect(second).not.toBe(first);
    mocks.index.set('new family alias', font);
    expect(await fontRuntimeIdentity()).not.toBe(second);
  });
});
