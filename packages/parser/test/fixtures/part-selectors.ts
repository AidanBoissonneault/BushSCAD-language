import type { PartDecl, Program } from '@bushscad/ir';

/** Missing declarations should fail at lookup before a body assertion obscures the cause. */
export function part(ast: Program, name: string): PartDecl {
  const s = ast.statements.find((s) => s.kind === 'part' && s.name === name);
  if (!s) throw new Error(`Part '${name}' not found`);
  return s as PartDecl;
}

/** Select by occurrence so unrelated statements can move without breaking assertions. */
export function bodyStmt<T>(
  decl: { name: string; body: { statements: { kind: string }[] } },
  kind: string,
  index?: number,
): T {
  const matches = decl.body.statements.filter((stmt) => stmt.kind === kind);
  const i = index ?? 0;
  if (!matches[i]) throw new Error(`No ${kind}[${i}] in '${decl.name}'`);
  return matches[i] as T;
}
