import type { Expr, RectSide, RectSideNames } from '@bushscad/ir';
import type { Parser } from '../core/parser.js';

const RECT_SIDES = ['bottom', 'right', 'top', 'left'] as const;

type RectSideArgs = Partial<Record<RectSide, Expr>>;

/** Bare names label sides without introducing variable references. */
export function parseRectSideNames(
  p: Parser,
  args: RectSideArgs,
): RectSideNames | undefined {
  let sideNames: RectSideNames | undefined;
  for (const side of RECT_SIDES) {
    const value = args[side];
    if (!value) continue;
    if (value.kind !== 'identifier') {
      p.addError(
        `rect() argument '${side}' must be a bare identifier`,
        value.span,
      );
      continue;
    }
    sideNames ??= {};
    sideNames[side] = value.name;
  }
  if (sideNames) validateEffectiveSideNames(p, sideNames, args);
  return sideNames;
}

/** An alias must also be distinct from every unchanged side. */
function validateEffectiveSideNames(
  p: Parser,
  sideNames: RectSideNames,
  args: RectSideArgs,
): void {
  const owners = new Map<string, RectSide>();
  for (const side of RECT_SIDES) {
    const effectiveName = sideNames[side] ?? side;
    const previous = owners.get(effectiveName);
    if (previous) {
      p.addError(
        `rect() side names must be unique; '${effectiveName}' names both '${previous}' and '${side}'`,
        args[side]?.span ?? args[previous]?.span ?? p.peek().span,
      );
    } else {
      owners.set(effectiveName, side);
    }
  }
}
