import type {
  AnchorDecl,
  AnonymousObjDecl,
  ObjDecl,
  ObjectOperation,
  RefObjDecl,
} from '@bushscad/ir';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';
import { resolveExpr } from '../references/expressions.js';
import { resolveFromRef } from '../references/refs.js';
import { resolveObjOperation } from './object-operation-resolvers.js';
import { recordSelectorAlias } from '../references/selector-aliases.js';

/** The operation publishes its profile before anchors can select its edges. */
export function resolveObj(
  stmt: ObjDecl | RefObjDecl,
  scope: Scope,
  state: State,
): void {
  resolveObjOperation(stmt.operation, scope, state, stmt.name);
  if (stmt.kind === 'refObj') return;
  for (const anchor of stmt.anchors) resolveAnchor(anchor, scope, state);
}

/** Named and object-local anchors record their topology after the point is resolved. */
export function resolveAnchor(
  anchor: AnchorDecl,
  scope: Scope,
  state: State,
): void {
  resolveFromRef(anchor.point, scope, state, anchor.span, resolveExpr);
  recordSelectorAlias(anchor.name, anchor.point, scope, state);
}

/** Resolves an anonymous object's operation without registering a reusable name. */
export function resolveAnonymousObj(
  stmt: AnonymousObjDecl,
  scope: Scope,
  state: State,
): void {
  const profileName = anonymousObjectProfileName(stmt);
  state.resolveInlineObjectOperation(stmt.operation, profileName, scope, state);
  state.objectProfiles.delete(profileName);
}

/** A reused temporary name must not retain faces from a previous inline profile. */
export function resolveInlineObjectOperation(
  operation: ObjectOperation,
  profileName: string,
  scope: Scope,
  state: State,
): void {
  state.objectProfiles.delete(profileName);
  resolveObjOperation(operation, scope, state, profileName);
}

/** A source location with a NUL prefix cannot collide with an authored name. */
function anonymousObjectProfileName(stmt: AnonymousObjDecl): string {
  const { file, line, col } = stmt.span;
  return `\u0000anonymous:${file}:${line}:${col}`;
}
