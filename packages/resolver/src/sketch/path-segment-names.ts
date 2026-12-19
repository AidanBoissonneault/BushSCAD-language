import type { PathItem } from '@bushscad/ir';
import { compactPathItemSegmentNames } from '@bushscad/ir';

/** Duplicate suffixes must match the names emitted by the evaluator. */
export function collectPathSegmentNames(items: PathItem[]): Set<string> {
  const names = new Set<string>();
  for (const group of compactPathItemSegmentNames(items))
    for (const name of group) names.add(name);
  return names;
}
