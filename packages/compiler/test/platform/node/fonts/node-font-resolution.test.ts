import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CompileAssets, IRPrimitive, IRProgram } from '@bushscad/ir';
import { afterEach, describe, expect, it } from 'vitest';
import {
  cssFontFamilies,
  resolveNodeFonts,
} from '../../../../src/platform/node/fonts/resolve-node-fonts.js';
import { fontFamilyNames } from '../../../../src/platform/node/fonts/font-name-table.js';

const temporaryDirectories: string[] = [];

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0))
    rmSync(directory, { recursive: true, force: true });
});

describe('Node font resolution', () => {
  it('parses CSS-style ordered family stacks', () => {
    expect(
      cssFontFamilies('\'Missing, Display\', "Noto Sans", sans-serif'),
    ).toEqual(['Missing, Display', 'Noto Sans', 'sans-serif']);
  });

  it('reads the family name from a bundled OpenType font', () => {
    const bytes = new Uint8Array(readFileSync(bundledFontPath()));
    expect(fontFamilyNames(bytes)).toContain('Noto Sans');
  });

  it('prefers a font file in the workspace and emits it as an OCCT asset', () => {
    const workspace = fontWorkspace();
    const workspaceFont = join(workspace, 'Brand.ttf');
    copyFileSync(bundledFontPath(), workspaceFont);
    const label = word("'Noto Sans', sans-serif");
    const program = wordProgram(label);
    const assets: CompileAssets = { fonts: [], shapes: [] };

    resolveNodeFonts(program, assets, workspace);

    expect(label).toMatchObject({
      kind: 'word',
      font: {
        kind: 'fontAsset',
        name: 'Noto Sans',
        sourcePath: workspaceFont,
      },
    });
    expect(assets.fonts).toHaveLength(1);
    expect(assets.fonts[0]?.data.byteLength).toBeGreaterThan(100_000);
  });

  it('retains left-to-right selection through deep Boolean operands, aliases and placement', () => {
    const workspace = fontWorkspace();
    copyFileSync(bundledFontPath(), join(workspace, 'Brand.ttf'));
    const first = word('NOTO SANS');
    const last = word('Noto Sans');
    const fallback = word('monospace, Noto Sans');
    let tree: IRPrimitive = {
      kind: 'sketchAlias',
      name: 'mark',
      primitive: first,
    };
    for (let i = 0; i < 12_000; i++) {
      tree = {
        kind: 'sketchBoolean',
        op: 'add',
        left: tree,
        right: { kind: 'rect', width: 1, height: 2 },
      };
    }
    const program = wordProgram({
      kind: 'sketchBoolean',
      op: 'subtract',
      left: tree,
      right: {
        kind: 'sketchBoolean',
        op: 'add',
        left: { kind: 'sketchAt', x: 2, y: 4, primitive: last },
        right: fallback,
      },
    });
    const later = word('noto sans');
    program.ops.push(...wordProgram(later).ops);
    const assets: CompileAssets = { fonts: [], shapes: [] };
    resolveNodeFonts(program, assets, workspace);
    expect(assets.fonts.map((asset) => asset.name)).toEqual(['NOTO SANS']);
    expect(first.font).toMatchObject({ kind: 'fontAsset', name: 'NOTO SANS' });
    expect(last.font).toEqual(first.font);
    expect(later.font).toEqual(first.font);
    expect(fallback.font).toBe('mono');
    expect(
      Buffer.from(assets.fonts[0].data).equals(readFileSync(bundledFontPath())),
    ).toBe(true);
  });

  it('leaves generic stacks intact if no local outline was selected', () => {
    const label = word('sans-serif, serif');
    const assets: CompileAssets = { fonts: [], shapes: [] };
    resolveNodeFonts(wordProgram(label), assets, fontWorkspace());
    expect(label.font).toBe('sans-serif, serif');
    expect(assets.fonts).toEqual([]);
  });
});

function fontWorkspace(): string {
  const workspace = mkdtempSync(join(tmpdir(), 'bushscad-font-'));
  temporaryDirectories.push(workspace);
  return workspace;
}

/** Use the bundled bytes so family names are independent of system fonts. */
function bundledFontPath(): string {
  return resolve(
    dirname(fileURLToPath(import.meta.url)),
    '../../../../assets/fonts/NotoSans-Regular.ttf',
  );
}

function word(font: string): Extract<IRPrimitive, { kind: 'word' }> {
  return { kind: 'word', text: 'VS Code', size: 8, font, align: 'center' };
}

/** Keep the passed leaves accessible to check in-place asset binding. */
function wordProgram(primitive: IRPrimitive): IRProgram {
  return {
    ops: [
      {
        kind: 'sketch',
        name: 'label',
        primitive,
        placement: null,
        span: { file: 'main.bscd', line: 4, col: 1 },
      },
    ],
    parts: [],
    baseUnitMm: 1,
  };
}
