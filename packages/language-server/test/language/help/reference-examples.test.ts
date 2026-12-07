import { readFileSync } from 'node:fs';
import { compileSource } from '@bushscad/compiler';
import { parse } from '@bushscad/parser';
import { describe, expect, it } from 'vitest';
import { languageHelp } from '../../../src/language/help/catalog.js';

const reference = readFileSync(
  new URL(
    '../../../../../BushSCAD_Language_Reference_v0.10.md',
    import.meta.url,
  ),
  'utf8',
);
const directory =
  reference.split('## Keyword Reference')[1]?.split('## Language Basics')[0] ??
  '';
const entries = [
  ...directory.matchAll(
    /^#### `([^`]+)`\s*\n([\s\S]*?)(?=^#### |^### |$(?![\s\S]))/gm,
  ),
];

/** Reads usage blocks separately from syntax templates, including overloaded examples. */
function usageExamples(body: string): string[] {
  return body
    .split(/(?=^\*\*|^##### )/m)
    .filter((block) => /^\*\*(?:Usage|Examples?)\*\*/.test(block))
    .flatMap((block) =>
      [...block.matchAll(/```bushscad\s*\n([\s\S]*?)\n```/g)].map(
        (match) => match[1],
      ),
    );
}

describe('canonical reference examples', () => {
  it('covers every advertised help term, including limitations and selector aliases', () => {
    for (const word of Object.keys(languageHelp)) {
      const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      expect(reference, word).toMatch(
        new RegExp(`(^|[^a-zA-Z0-9_])${escaped}($|[^a-zA-Z0-9_])`),
      );
    }
  });
  it('has a purpose, syntax, and usage for every indexed entry', () => {
    expect(entries.length).toBeGreaterThan(90);
    for (const [, name, body] of entries) {
      expect(body, name).toContain('**Purpose.**');
      expect(body, name).toContain('**Syntax**');
      expect(body, name).toMatch(/\*\*(Usage|Examples?)\*\*/);
    }
  });

  it('parses all indexed usage examples', () => {
    const errors: unknown[] = [];
    for (const [, name, body] of entries) {
      const examples = usageExamples(body);
      expect(examples.length, name).toBeGreaterThan(0);
      for (const example of examples) {
        const result = parse(example, `<reference:${name}>`);
        if (result.errors.length)
          errors.push({
            name,
            errors: result.errors.map((error) => error.message),
          });
      }
    }
    expect(errors).toEqual([]);
  });

  it('parses the explicitly labeled language examples in the topic guides', () => {
    const guides = reference.slice(reference.indexOf('## Language Basics'));
    const errors = [
      ...guides.matchAll(/```bushscad\s*\n([\s\S]*?)\n```/g),
    ].flatMap((match) => parse(match[1], '/reference.bscd').errors);
    expect(errors).toEqual([]);
  });

  it('compiles every standalone usage example and identifies required assets', () => {
    const errors: unknown[] = [];
    for (const [, name, body] of entries) {
      for (const source of usageExamples(body)) {
        if (/\bimport\b/.test(source)) {
          expect(body, `${name} needs an asset context note`).toContain(
            '**Context.**',
          );
          continue;
        }
        const result = compileSource({
          source,
          filePath: '/reference.bscd',
          rootPath: '/',
          loadFile: () => null,
        });
        if (!result.ok)
          errors.push({
            name,
            errors: result.errors.map((error) => error.message),
          });
      }
    }
    expect(errors).toEqual([]);
  });
});
