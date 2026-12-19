import type { Program } from '@bushscad/ir';
import { Scope } from './scope.js';
import type { AssetLoader, FileLoader, ResolveResult, State } from './types.js';
import { resolveImport, resolveAssetImport } from '../modules/imports.js';
import { resolveTopStmt } from '../declarations/statements.js';
import { collectTopLevel } from '../declarations/collect.js';
import { resolveInlineObjectOperation } from '../declarations/objects.js';

/** Each resolution owns its indexes. Preserve the caller's AST identity when attaching resolved imports. */
export function resolve(
  ast: Program,
  filePath: string,
  loadFile: FileLoader,
  loadAsset?: AssetLoader,
): ResolveResult {
  const state: State = {
    errors: [],
    importStack: [filePath],
    loadFile,
    loadAsset,
    globalParts: new Set(),
    globalAnchors: new Set(),
    selectorAliases: new Map(),
    profileSketchSegments: new Map(),
    objectProfileSegments: new Map(),
    inComponent: false,
    inWithinLoop: false,
    resolveInlineObjectOperation,
  };

  resolveProgram(ast, state, filePath);
  return { ast, errors: state.errors };
}

/** Every file gets a fresh lexical scope. Local names allow forward references,
 * while imported bindings become visible in source order. */
function resolveProgram(ast: Program, state: State, filePath: string): void {
  const scope = new Scope();
  collectTopLevel(ast, scope, state);
  for (let stmt of ast.statements) {
    while (stmt.kind === 'export') stmt = stmt.statement;
    if (stmt.kind === 'import')
      resolveImport(stmt, scope, state, filePath, resolveProgram);
    else if (stmt.kind === 'fontImport' || stmt.kind === 'shapeImport')
      resolveAssetImport(stmt, state, filePath);
    else resolveTopStmt(stmt, scope, state);
  }
}
