import type {
  ExportDecl,
  TopLevelStatement,
  ImportDecl,
  Program,
} from '@bushscad/ir';
import type { State, SymKind } from '../core/types.js';
import type { Scope } from '../core/scope.js';

import { addError } from '../core/errors.js';
const SYMBOL_KIND_BY_STATEMENT_KIND: Partial<
  Record<TopLevelStatement['kind'], SymKind>
> = {
  var: 'var',
  env: 'env',
  fontImport: 'font',
  sketch: 'sketch',
  surface: 'surface',
  obj: 'obj',
  refObj: 'obj',
  fn: 'fn',
  part: 'part',
  refPart: 'component',
};

/** Dependencies precede exports. Repeated export names retain their first position
 * and their last declaration, while named imports follow the caller's list. */
export function bindExports(
  stmt: ImportDecl,
  ast: Program,
  scope: Scope,
  state: State,
): void {
  const { exports, resolved } = indexExports(ast);
  if (stmt.names === null) {
    for (const [name, exp] of exports) {
      defineExport(name, exp, scope, state);
      resolved.push(exp);
    }
  } else {
    for (const { name, alias } of stmt.names) {
      const exp = exports.get(name);
      if (!exp) {
        addError(state, `'${name}' not found in '${stmt.path}'`, stmt.span);
        continue;
      }
      const local = alias ?? name;
      defineExport(local, exp, scope, state);
      resolved.push(
        local === name
          ? exp
          : {
              ...exp,
              statement: { ...exp.statement, name: local } as TopLevelStatement,
            },
      );
    }
  }
  stmt.resolved = resolved;
}

/** Only component-like imports can serve as global placement targets. */
function defineExport(
  name: string,
  exp: ExportDecl,
  scope: Scope,
  state: State,
): void {
  const kind = SYMBOL_KIND_BY_STATEMENT_KIND[exp.statement.kind];
  if (!kind) return;
  scope.define(name, kind);
  if (kind === 'part' || kind === 'component') state.globalParts.add(name);
}

/** Imports and assets must precede even an export declared earlier in the source file. */
function indexExports(ast: Program) {
  const exports = new Map<string, ExportDecl>();
  const resolved: TopLevelStatement[] = [];
  for (const item of ast.statements) {
    if (item.kind === 'export') {
      const inner = item.statement;
      if ('name' in inner && typeof inner.name === 'string')
        exports.set(inner.name, item);
    } else if (
      item.kind === 'import' ||
      item.kind === 'fontImport' ||
      item.kind === 'shapeImport'
    )
      resolved.push(item);
  }
  return { exports, resolved };
}
