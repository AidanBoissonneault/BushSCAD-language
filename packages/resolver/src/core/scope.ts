import type { SymKind } from './types.js';

/** Local declarations can shadow parent names without mutating enclosing scopes. */
export class Scope {
  private readonly map = new Map<string, SymKind>();
  private objectNames?: Set<string>;

  constructor(private readonly parent: Scope | null = null) {}

  define(name: string, kind: SymKind): void {
    this.map.set(name, kind);
  }

  /** Body selectors must stay unique even if a later binding reused the name. */
  defineObject(name: string): boolean {
    const names = (this.objectNames ??= new Set());
    const isUnique = !names.has(name);
    names.add(name);
    this.define(name, 'obj');
    return isUnique;
  }

  /** Deeply nested scopes must not consume a call frame per enclosing block. */
  lookup(name: string): SymKind | null {
    let kind = this.map.get(name);
    for (let scope = this.parent; kind === undefined && scope; scope = scope.parent) {
      kind = scope.map.get(name);
    }
    return kind ?? null;
  }
}
