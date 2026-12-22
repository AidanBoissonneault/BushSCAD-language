import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import type { CompileAssets, IRPrimitive, IRProgram } from '@bushscad/ir';
import { fontFamilyNames } from './font-name-table.js';
import {
  indexFontDirectories,
  installedFontIndex,
  normalizeFamily,
} from './installed-font-index.js';

const GENERIC_FAMILIES = new Map([
  ['sans', 'sans'],
  ['sans-serif', 'sans'],
  ['system-ui', 'sans'],
  ['ui-sans-serif', 'sans'],
  ['serif', 'serif'],
  ['ui-serif', 'serif'],
  ['mono', 'mono'],
  ['monospace', 'mono'],
  ['ui-monospace', 'mono'],
  ['cursive', 'sans'],
  ['fantasy', 'sans'],
]);

/**
 * Resolves CSS-style word font families to concrete local outline assets.
 *
 * Why: the Node OCCT runtime cannot query the browser's CSS font subsystem, so
 * VS Code compilation must provide the same local font bytes explicitly.
 */
export function resolveNodeFonts(
  program: IRProgram,
  assets: CompileAssets,
  workspaceRoot: string,
): void {
  const words = wordsInReverseOrder(program);
  if (!words.length) return;
  // The first occurrence sets the asset's name and position in the output.
  words.reverse();
  const resolved = selectedFontPaths(words, workspaceRoot);
  if (resolved.size === 0) return;

  const assetsByPath = new Map(
    assets.fonts.map((asset) => [asset.sourcePath, asset]),
  );
  for (const primitive of words) {
    // A reused word may have been resolved by an earlier occurrence.
    if (typeof primitive.font !== 'string') continue;
    const sourcePath = resolved.get(primitive.font);
    if (!sourcePath) {
      primitive.font = genericFamilyFromStack(primitive.font) ?? primitive.font;
      continue;
    }
    let asset = assetsByPath.get(sourcePath);
    if (!asset) {
      const data = new Uint8Array(readFileSync(sourcePath));
      asset = {
        name: selectedFamilyName(primitive.font, data),
        sourcePath,
        fsPath: resolvedFontFsPath(sourcePath),
        data,
      };
      assets.fonts.push(asset);
      assetsByPath.set(sourcePath, asset);
    }
    primitive.font = {
      kind: 'fontAsset',
      name: asset.name,
      sourcePath: asset.sourcePath,
      fsPath: asset.fsPath,
    };
  }
}

/** Parses an ordered CSS `font-family` value, including quoted family names. */
export function cssFontFamilies(value: string): string[] {
  const families: string[] = [];
  let current = '';
  let quote = '';
  for (const character of value) {
    if (
      (character === "'" || character === '"') &&
      (!quote || quote === character)
    ) {
      quote = quote ? '' : character;
      current += character;
    } else if (character === ',' && !quote) {
      families.push(current);
      current = '';
    } else current += character;
  }
  families.push(current);
  return families
    .map((family) =>
      family
        .trim()
        .replace(/^(['"])(.*)\1$/, '$2')
        .trim(),
    )
    .filter(Boolean);
}

type WordPrimitive = Extract<IRPrimitive, { kind: 'word' }>;

/**
 * Boolean expressions associate to the left. Visiting the right operand first
 * keeps the pending stack small even for long chains. Walk the operations in
 * the same direction so a single reversal restores source order.
 */
function wordsInReverseOrder(program: IRProgram): WordPrimitive[] {
  const words: WordPrimitive[] = [];
  const pending: IRPrimitive[] = [];
  for (let index = program.ops.length - 1; index >= 0; index--) {
    const op = program.ops[index];
    if (op.kind !== 'sketch') continue;
    let primitive = op.primitive;
    let depth = 0;
    while (true) {
      switch (primitive.kind) {
        case 'sketchBoolean':
          pending[depth++] = primitive.left;
          primitive = primitive.right;
          continue;
        case 'sketchAt':
        case 'sketchAlias':
          primitive = primitive.primitive;
          continue;
        case 'word':
          words.push(primitive);
      }
      if (!depth) break;
      primitive = pending[--depth];
    }
  }
  return words;
}

/** Index the workspace only for unresolved families and look each stack up once. */
function selectedFontPaths(
  words: WordPrimitive[],
  workspaceRoot: string,
): Map<string, string> {
  const families = new Set<string>();
  for (const word of words) {
    if (typeof word.font === 'string') families.add(word.font);
  }
  const resolved = new Map<string, string>();
  if (!families.size) return resolved;
  const workspaceFonts = indexFontDirectories([workspaceRoot]);
  for (const value of families) {
    const selection = selectFont(value, workspaceFonts, installedFontIndex);
    if (selection) resolved.set(value, selection);
  }
  return resolved;
}

/** Workspace files take precedence. A generic family terminates the search
 * before any later fallback can select a machine-specific outline. */
function selectFont(
  value: string,
  workspace: Map<string, string>,
  installed: () => Map<string, string>,
): string | undefined {
  for (const family of cssFontFamilies(value)) {
    const key = normalizeFamily(family);
    const workspacePath = workspace.get(key);
    if (workspacePath) return workspacePath;
    if (GENERIC_FAMILIES.has(key)) return;
    const installedPath = installed().get(key);
    if (installedPath) return installedPath;
  }
  return undefined;
}

/** Preserve the first supported generic fallback for unresolved words. */
function genericFamilyFromStack(value: string): string | undefined {
  for (const family of cssFontFamilies(value)) {
    const generic = GENERIC_FAMILIES.get(normalizeFamily(family));
    if (generic) return generic;
  }
  return undefined;
}

/** Match the authored spelling against the very bytes sent to OCCT. */
function selectedFamilyName(value: string, data: Uint8Array): string {
  const names = fontFamilyNames(data);
  return (
    cssFontFamilies(value).find((family) =>
      names.some((name) => normalizeFamily(name) === normalizeFamily(family)),
    ) ??
    names[0] ??
    value
  );
}

/** Different host directories can contain files with the same basename. */
function resolvedFontFsPath(path: string): string {
  const digest = createHash('sha256').update(path).digest('hex').slice(0, 12);
  return `/fonts/resolved/${digest}${extname(path).toLowerCase()}`;
}
