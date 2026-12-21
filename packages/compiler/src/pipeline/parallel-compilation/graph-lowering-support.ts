import type { IROp, IRPartBoundary } from '@bushscad/ir';

export type IndexedOp = Readonly<{
  op: Exclude<IROp, IRPartBoundary>;
  index: number;
}>;

export type PartGroup = Readonly<{
  name: string;
  boundary?: IRPartBoundary;
  ops: readonly IndexedOp[];
}>;

export type Producer = Readonly<{
  nodeId: string;
  resource: string;
  partName: string;
  recipeDigest?: string;
}>;

/** Partitions the flat classic IR stream without changing authored order. */
export function partitionProgram(ops: readonly IROp[]): PartGroup[] {
  const groups: {
    name: string;
    boundary?: IRPartBoundary;
    ops: IndexedOp[];
  }[] = [];
  let current: (typeof groups)[number] | undefined;
  ops.forEach((op, index) => {
    if (op.kind === 'part') {
      current = { name: op.name, boundary: op, ops: [] };
      groups.push(current);
    } else {
      if (!current) {
        current = { name: '__default__', ops: [] };
        groups.push(current);
      }
      current.ops.push({ op, index });
    }
  });
  return groups;
}

/** An unrolled operation may share its span with others, so include its flat index. */
export function semanticKey(
  entrypoint: string,
  partName: string,
  op: Exclude<IROp, IRPartBoundary>,
  index: number,
): string {
  return `${entrypoint}|${partName}|${index}|${op.kind}|${op.span.file}:${op.span.line}:${op.span.col}`;
}

/** Unnamed operations still need distinct labels in diagnostic output. */
export function operationLabel(
  op: IROp,
  outputs: readonly string[],
  index: number,
): string {
  return outputs.length > 0
    ? `${op.kind}:${outputs.join(',')}`
    : `${op.kind}#${index}`;
}

/** Each rewrite advances one scoped resource without affecting other parts. */
export function nextEntityResource(
  partName: string,
  name: string,
  revisions: Map<string, number>,
): string {
  const key = scoped(partName, name);
  const revision = (revisions.get(key) ?? -1) + 1;
  revisions.set(key, revision);
  return `entity:${partName}:${name}@${revision}`;
}

/** Producers, recipe reads and revisions must agree on the part namespace. */
export function scoped(partName: string, name: string): string {
  return `${partName}:${name}`;
}

/** Default-part outputs also participate in global input lookup. */
export function globalName(name: string): string {
  return `global:${name}`;
}
