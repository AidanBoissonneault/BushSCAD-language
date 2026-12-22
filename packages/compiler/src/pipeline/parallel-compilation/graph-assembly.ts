import type {
  CompilationGraph,
  CompilationGraphEdge,
  CompilationGraphEdgeKind,
  CompilationGraphNode,
  CompilationPartDependency,
} from '@bushscad/ir';
import { stableDigest } from './stable-serialization.js';

export type NodeDraft = Omit<
  CompilationGraphNode,
  'id' | 'dependencies' | 'reads' | 'writes' | 'semanticConsumerIds' | 'state'
> & {
  key: string;
  reads?: readonly string[];
  writes?: readonly string[];
  semanticConsumerIds?: readonly string[];
};

type MutableNode = Omit<
  CompilationGraphNode,
  'dependencies' | 'reads' | 'writes' | 'semanticConsumerIds'
> & {
  dependencies: string[];
  reads: string[];
  writes: string[];
  semanticConsumerIds: string[];
};

/** Accumulates graph nodes and edges before returning a deeply frozen snapshot. */
export class GraphAssembly {
  private readonly nodes = new Map<string, MutableNode>();
  private readonly edges = new Map<
    string,
    { key: string; edge: CompilationGraphEdge }
  >();

  /** A repeated recipe retains its first source position and collects more consumers. */
  addNode(draft: NodeDraft): string {
    const id = graphId(draft.kind, draft.key);
    if (this.nodes.has(id)) return id;
    const { key: _key, ...node } = draft;
    this.nodes.set(id, {
      ...node,
      id,
      dependencies: [],
      reads: [...(draft.reads ?? [])],
      writes: [...(draft.writes ?? [])],
      semanticConsumerIds: [...(draft.semanticConsumerIds ?? [])],
      state: 'planned',
    });
    return id;
  }

  /** Consumers can repeat across edges. Freeze normalizes the final list once. */
  addConsumer(nodeId: string, consumerId: string): void {
    const node = this.nodes.get(nodeId);
    if (!node) throw new Error(`Unknown compilation graph node '${nodeId}'.`);
    node.semanticConsumerIds.push(consumerId);
  }

  /** The full edge identity also determines export order. Retain that key
   * to avoid rebuilding it for every sort comparison. */
  addEdge(
    from: string,
    to: string,
    kind: CompilationGraphEdgeKind,
    resource?: string,
  ): void {
    const key = `${from}|${to}|${kind}|${resource ?? ''}`;
    const id = graphId('edge', key);
    if (this.edges.has(id)) return;
    const edge = Object.freeze({
      id,
      from,
      to,
      kind,
      ...(resource ? { resource } : {}),
    });
    this.edges.set(id, { key, edge });
    const target = this.nodes.get(to);
    target?.dependencies.push(from);
    if (resource) {
      this.nodes.get(from)?.writes.push(resource);
      target?.reads.push(resource);
    }
  }

  hasNode(nodeId: string): boolean {
    return this.nodes.has(nodeId);
  }

  /** Snapshot mutable node lists before later lowering can append more edges. */
  freeze(
    entrypoint: string,
    partDependencies: readonly CompilationPartDependency[],
    outputNodeId: string,
  ): CompilationGraph {
    const nodes = [...this.nodes.values()].sort(sourceOrder).map(freezeNode);
    const edges = [...this.edges.values()]
      .sort((left, right) => left.key.localeCompare(right.key))
      .map(({ edge }) => edge);
    return Object.freeze({
      version: 1 as const,
      entrypoint,
      nodes: Object.freeze(nodes),
      edges: Object.freeze(edges),
      partDependencies: Object.freeze(
        partDependencies.map((dependency) =>
          Object.freeze({
            partName: dependency.partName,
            dependsOn: Object.freeze([...dependency.dependsOn].sort()),
          }),
        ),
      ),
      outputNodeId,
    });
  }
}

/** Validation and production must break ties between authored operations identically. */
export function sourceOrder(
  left: CompilationGraphNode,
  right: CompilationGraphNode,
): number {
  return (
    left.sourceOrder - right.sourceOrder || left.id.localeCompare(right.id)
  );
}

/** Include the node kind in both the visible prefix and the stable identity. */
export function graphId(kind: string, key: string): string {
  return `${kind}:${stableDigest(`${kind}|${key}`)}`;
}

/**
 * Membership is only observed after assembly. Normalize names here so
 * large sets of consumers need no linear scan for each edge insertion.
 */
function frozenNames(values: string[]): readonly string[] {
  if (values.length < 2) return Object.freeze([...values]);
  return Object.freeze([...new Set(values)].sort());
}

/** A snapshot may share immutable edge objects but never a growing node list. */
function freezeNode(node: MutableNode): CompilationGraphNode {
  return Object.freeze({
    ...node,
    ...(node.span ? { span: Object.freeze({ ...node.span }) } : {}),
    dependencies: frozenNames(node.dependencies),
    reads: frozenNames(node.reads),
    writes: frozenNames(node.writes),
    semanticConsumerIds: frozenNames(node.semanticConsumerIds),
  });
}
