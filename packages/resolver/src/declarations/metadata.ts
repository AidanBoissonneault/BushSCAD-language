import type { MetadataAssignment } from '@bushscad/ir';
import type { Scope } from '../core/scope.js';
import type { State } from '../core/types.js';
import { addError } from '../core/errors.js';
import { resolveExpr } from '../references/expressions.js';

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

/** Metadata belongs directly in part and ref bodies. Check the target
 * and value independently so a misplaced assignment still reports both. */
export function resolveMetadataAssignment(
  stmt: MetadataAssignment,
  scope: Scope,
  state: State,
  allowPartMetadata: boolean,
): void {
  if (!allowPartMetadata) {
    const target = stmt.target.kind === 'part' ? 'part' : stmt.target.name;
    addError(
      state,
      `${target}.${stmt.property} is only valid as a direct statement inside a part or ref body`,
      stmt.span,
    );
  }

  if (
    stmt.target.kind === 'object' &&
    scope.lookup(stmt.target.name) !== 'obj'
  ) {
    addError(
      state,
      `Undefined object '${stmt.target.name}' in ${stmt.target.name}.${stmt.property}`,
      stmt.span,
    );
  }

  resolveExpr(stmt.value, scope, state);

  if (stmt.property === 'material') return;

  if (stmt.value.kind === 'string' && !HEX_COLOR_RE.test(stmt.value.value)) {
    addError(
      state,
      `color metadata expects a #rrggbb hex color string`,
      stmt.value.span,
    );
  }
}
