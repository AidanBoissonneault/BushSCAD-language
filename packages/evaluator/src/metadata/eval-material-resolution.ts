import type { MaterialAppearance } from '@bushscad/ir';
import { colorMaterial, findAssignedMaterial } from '@bushscad/ir';
import type { EvalCtx } from '../core/eval-types.js';

/** Object overrides take priority over part defaults. A color override must preserve texture and finish. */
export function materialForObject(
  astName: string,
  ctx: EvalCtx,
): MaterialAppearance | null {
  let material =
    ctx.objectMaterialOverrides.get(astName) ?? ctx.activeMaterial ?? null;
  if (!material && ctx.materialContext.assignments.length) {
    const candidates = [astName, ...[...ctx.materialScopes].reverse()];
    if (ctx.activePartName) candidates.push(ctx.activePartName);
    material = findAssignedMaterial(ctx.materialContext, candidates);
  }
  const color = ctx.objectColorOverrides.get(astName) ?? ctx.activeColor;
  if (!color) return material;
  const tint = colorMaterial(color);
  return material ? { ...material, color: tint.color } : tint;
}
