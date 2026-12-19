import type {
  FontImportDecl,
  ShapeImportDecl,
  ImportDecl,
  Program,
} from '@bushscad/ir';
import { parse } from '@bushscad/parser';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';
import { addError } from '../core/errors.js';
import { bindExports } from './exports.js';

/** A namespace still needs child diagnostics, but only direct imports expose declarations. */
export function resolveImport(
  stmt: ImportDecl,
  scope: Scope,
  state: State,
  filePath: string,
  resolveProgram: (ast: Program, state: State, filePath: string) => void,
): void {
  const importPath = resolvePath(filePath, stmt.path);
  stmt.resolved = [];

  if (state.importStack.includes(importPath)) {
    const cycle = [...state.importStack, importPath].join(' → ');
    addError(state, `Circular import: ${cycle}`, stmt.span);
    return;
  }

  const source = state.loadFile(importPath);
  if (source === null) {
    addError(state, `Cannot load import '${stmt.path}'`, stmt.span);
    return;
  }

  const { ast, errors } = parse(source, importPath);
  for (const error of errors)
    addError(state, `In '${stmt.path}': ${error.message}`, error.span);
  resolveProgram(ast, childImportState(state, importPath), importPath);
  if (stmt.namespace !== null) scope.define(stmt.namespace, 'component');
  else bindExports(stmt, ast, scope, state);
}

/** Child files inherit selector knowledge but cannot leak local bindings into siblings. */
function childImportState(state: State, importPath: string): State {
  return {
    errors: state.errors,
    importStack: [...state.importStack, importPath],
    loadFile: state.loadFile,
    loadAsset: state.loadAsset,
    globalParts: new Set(state.globalParts),
    globalAnchors: new Set(state.globalAnchors),
    selectorAliases: new Map(state.selectorAliases),
    profileSketchSegments: new Map(state.profileSketchSegments),
    objectProfileSegments: new Map(state.objectProfileSegments),
    inComponent: false,
    inWithinLoop: false,
    resolveInlineObjectOperation: state.resolveInlineObjectOperation,
  };
}

const EXTENSIONS = { font: ['.ttf', '.otf'], shape: ['.step', '.stp', '.stl'] };

/** Both asset kinds need stable virtual paths even when loading is disabled or fails. */
export function resolveAssetImport(
  stmt: FontImportDecl | ShapeImportDecl,
  state: State,
  filePath: string,
): void {
  const kind = stmt.kind === 'fontImport' ? 'font' : 'shape';
  const extensions = EXTENSIONS[kind];
  const resolvedPath = resolvePath(filePath, stmt.path);
  stmt.resolvedPath = resolvedPath;
  const safePrefix = resolvedPath
    .replace(/\\/g, '/')
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^_+/, '');

  stmt.fsPath = `/${kind}s/imported/${safePrefix || resolvedPath.slice(resolvedPath.lastIndexOf('/') + 1)}`;
  const lower = resolvedPath.toLowerCase();
  if (!extensions.some((ext) => lower.endsWith(ext))) {
    addError(
      state,
      `Imported ${kind} '${stmt.path}' must be a ${extensions.join(' or ')} file`,
      stmt.span,
    );
    return;
  }
  if (state.loadAsset && state.loadAsset(resolvedPath) === null) {
    addError(state, `Cannot load ${kind} '${stmt.path}'`, stmt.span);
  }
}

/** Virtual workspace imports must resolve without platform-specific filesystem rules. */
function resolvePath(baseFile: string, importPath: string): string {
  if (!importPath.startsWith('.')) return importPath;
  const sep = baseFile.lastIndexOf('/');
  const dir = sep >= 0 ? baseFile.slice(0, sep) : '';
  const combined = dir ? `${dir}/${importPath}` : importPath;
  const parts = combined.split('/');
  const out: string[] = [];
  for (const part of parts) {
    if (part === '..') out.pop();
    else if (part !== '.') out.push(part);
  }
  return out.join('/');
}
