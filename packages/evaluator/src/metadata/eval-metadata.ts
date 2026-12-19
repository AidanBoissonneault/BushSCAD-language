import type {
  ComponentBody,
  MaterialAppearance,
  MetadataAssignment,
  ASTSourceSpan,
} from '@bushscad/ir';
import type { EvalCtx } from '../core/eval-types.js';
import { addError, childCtx } from '../core/eval-context.js';
import { evalEnvDecl, evalExpr } from '../expressions/eval-expressions.js';
import { resolveInlineMaterial } from '../geometry/eval-op-emission.js';
import { evalVarValue } from '../references/eval-selector-vars.js';

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

type EvaluatedPartMetadata = {
  color: string | null;
  material: MaterialAppearance | null;
};

/** Assignments after an object declaration must still affect its emitted appearance. */
export function evaluatePartMetadata(
  body: ComponentBody,
  ctx: EvalCtx,
): EvaluatedPartMetadata {
  const metadataCtx = metadataPreludeCtx(body, ctx);
  const metadata: EvaluatedPartMetadata = { color: null, material: null };

  for (const stmt of body.statements) {
    if (stmt.kind !== 'metadata') continue;
    applyAssignment(stmt, metadataCtx, ctx, metadata);
  }
  return metadata;
}

/** Values come from the prelude, but only the emitting context can carry
 * object overrides to geometry declared later in the part. */
function applyAssignment(
  stmt: MetadataAssignment,
  metadataCtx: EvalCtx,
  ctx: EvalCtx,
  metadata: EvaluatedPartMetadata,
): void {
  const value = evalExpr(stmt.value, metadataCtx);
  if (stmt.property === 'color') {
    const color = resolveInlineColor(value, ctx, stmt.value.span);
    if (color === null) return;
    if (stmt.target.kind === 'part') metadata.color = color;
    else ctx.objectColorOverrides.set(stmt.target.name, color);
  } else {
    const material = resolveInlineMaterial(value, ctx, stmt.span);
    if (material === null) return;
    if (stmt.target.kind === 'part') metadata.material = material;
    else ctx.objectMaterialOverrides.set(stmt.target.name, material);
  }
}

/** A child scope lets metadata read local values before geometry runs without leaking those bindings. */
function metadataPreludeCtx(body: ComponentBody, ctx: EvalCtx): EvalCtx {
  const metadataCtx = childCtx(ctx);
  for (const stmt of body.statements) {
    if (stmt.kind === 'var') {
      metadataCtx.values.set(stmt.name, evalVarValue(stmt.value, metadataCtx));
    } else if (stmt.kind === 'env' && !metadataCtx.values.has(stmt.name)) {
      metadataCtx.values.set(stmt.name, evalEnvDecl(stmt, metadataCtx));
    }
  }
  return metadataCtx;
}
/** Invalid colors must point to the value expression and leave previous overrides intact. */
function resolveInlineColor(
  value: unknown,
  ctx: EvalCtx,
  span: ASTSourceSpan,
): string | null {
  if (typeof value === 'string' && HEX_COLOR_RE.test(value)) return value;
  addError(ctx, 'color metadata expects a #rrggbb hex color string', span);
  return null;
}
