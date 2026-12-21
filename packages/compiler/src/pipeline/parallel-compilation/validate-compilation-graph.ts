import type {
  CompilationGraph,
  CompilationGraphDiagnostic,
  CompilationGraphDiagnosticCode,
  CompilationGraphNode,
  SourceSpan,
} from '@bushscad/ir';

const FALLBACK_SPAN: SourceSpan = {
  file: '(compilation-graph)',
  line: 1,
  col: 1,
};

/** Validates graph identity, resources, version chains, ordering, and acyclicity. */
export function validateCompilationGraph(
  graph: CompilationGraph,
): CompilationGraphDiagnostic[] {
  const diagnostics: CompilationGraphDiagnostic[] = [];
  const nodes = new Map<string, CompilationGraphNode>();
  const edgeIds = new Set<string>();
  for (const node of graph.nodes) {
    if (nodes.has(node.id))
      diagnostics.push(
        issue(
          'duplicate-node',
          `Duplicate node '${node.id}'.`,
          [node.id],
          node,
        ),
      );
    else nodes.set(node.id, node);
  }
  if (!nodes.has(graph.outputNodeId))
    diagnostics.push(
      issue(
        'missing-node',
        `Output references missing node '${graph.outputNodeId}'.`,
        [graph.outputNodeId],
      ),
    );
  for (const edge of graph.edges) {
    if (edgeIds.has(edge.id))
      diagnostics.push(
        issue(
          'duplicate-edge',
          `Duplicate edge '${edge.id}'.`,
          [edge.from, edge.to],
          nodes.get(edge.to),
        ),
      );
    edgeIds.add(edge.id);
    if (!nodes.has(edge.from) || !nodes.has(edge.to))
      diagnostics.push(
        issue(
          'missing-node',
          `Edge '${edge.id}' references a missing node.`,
          [edge.from, edge.to],
          nodes.get(edge.to),
        ),
      );
  }
  diagnostics.push(...resourceDiagnostics(graph, nodes));
  diagnostics.push(...partVersionDiagnostics(graph));
  diagnostics.push(...orderingDiagnostics(graph));
  diagnostics.push(...cycleDiagnostics(graph, nodes));
  return diagnostics.sort(diagnosticOrder);
}

/** Collect all writers before checking readers, including forward references. */
function resourceDiagnostics(
  graph: CompilationGraph,
  nodes: ReadonlyMap<string, CompilationGraphNode>,
): CompilationGraphDiagnostic[] {
  const producers = resourceProducers(graph);
  return [
    ...multipleProducerDiagnostics(producers, nodes),
    ...resourceReadDiagnostics(graph, nodes, producers),
  ];
}

/** Indexes every resource writer so validation can inspect readers consistently. */
function resourceProducers(graph: CompilationGraph): Map<string, string[]> {
  const producers = new Map<string, string[]>();
  for (const node of graph.nodes) {
    for (const resource of node.writes) {
      const ids = producers.get(resource) ?? [];
      ids.push(node.id);
      producers.set(resource, ids);
    }
  }
  return producers;
}

/** Reports resources written by more than one node. */
function multipleProducerDiagnostics(
  producers: ReadonlyMap<string, readonly string[]>,
  nodes: ReadonlyMap<string, CompilationGraphNode>,
): CompilationGraphDiagnostic[] {
  const diagnostics: CompilationGraphDiagnostic[] = [];
  for (const [resource, ids] of producers) {
    if (ids.length > 1)
      diagnostics.push({
        ...issue(
          'multiple-producers',
          `Resource '${resource}' has multiple producers.`,
          ids,
          nodes.get(ids[1] ?? ''),
        ),
        resource,
      });
  }
  return diagnostics;
}

/** Reports reads without a producer edge from each resource's writer. */
function resourceReadDiagnostics(
  graph: CompilationGraph,
  nodes: ReadonlyMap<string, CompilationGraphNode>,
  producers: ReadonlyMap<string, readonly string[]>,
): CompilationGraphDiagnostic[] {
  const diagnostics: CompilationGraphDiagnostic[] = [];
  const edgeKeys = resourceEdgeKeys(graph);
  for (const node of graph.nodes) {
    for (const resource of node.reads) {
      const ids = producers.get(resource) ?? [];
      if (ids.length === 0) {
        diagnostics.push({
          ...issue(
            'missing-producer',
            `Resource '${resource}' has no producer.`,
            [node.id],
            node,
          ),
          resource,
        });
      } else if (
        !ids.some((id) => edgeKeys.has(`${id}|${node.id}|${resource}`))
      ) {
        diagnostics.push({
          ...issue(
            'resource-conflict',
            `Read of '${resource}' lacks a producer dependency.`,
            [node.id, ...ids],
            node,
          ),
          resource,
        });
      }
    }
  }
  return diagnostics;
}

/** Precomputes the resource dependency keys used by read validation. */
function resourceEdgeKeys(graph: CompilationGraph): Set<string> {
  const keys = new Set<string>();
  for (const edge of graph.edges)
    keys.add(`${edge.from}|${edge.to}|${edge.resource ?? ''}`);
  return keys;
}

/** Every part mutation reads its immediately preceding revision. */
function partVersionDiagnostics(
  graph: CompilationGraph,
): CompilationGraphDiagnostic[] {
  const diagnostics: CompilationGraphDiagnostic[] = [];
  for (const node of graph.nodes) {
    if (node.kind !== 'part-version') continue;
    const write = node.writes.find((resource) =>
      /^part:.+@\d+$/.test(resource),
    );
    const match = write?.match(/^part:(.+)@(\d+)$/);
    const version = Number(match?.[2]);
    const prior = match ? `part:${match[1]}@${version - 1}` : undefined;
    if (!match || version < 1 || !prior || !node.reads.includes(prior))
      diagnostics.push(
        issue(
          'invalid-part-version',
          `Node '${node.id}' does not read its preceding part version.`,
          [node.id],
          node,
        ),
      );
  }
  return diagnostics;
}

function sourceOrder(
  left: CompilationGraphNode,
  right: CompilationGraphNode,
): number {
  return (
    left.sourceOrder - right.sourceOrder || left.id.localeCompare(right.id)
  );
}

/** Already ordered graphs need only a scan. For invalid input report the
 * first mismatch against the full sort, which may precede the first inversion. */
function orderingDiagnostics(
  graph: CompilationGraph,
): CompilationGraphDiagnostic[] {
  if (
    graph.nodes.every(
      (node, index) =>
        index === 0 || sourceOrder(graph.nodes[index - 1], node) <= 0,
    )
  )
    return [];
  const sorted = [...graph.nodes].sort(sourceOrder);
  const mismatch = sorted.findIndex(
    (node, index) => node.id !== graph.nodes[index]?.id,
  );
  if (mismatch < 0) return [];
  const node = graph.nodes[mismatch];
  return [
    issue(
      'nondeterministic-order',
      'Graph nodes are not in stable source/ID order.',
      node ? [node.id] : [],
      node,
    ),
  ];
}

/** Report all blocked IDs, including downstream readers waiting on a cycle. */
function cycleDiagnostics(
  graph: CompilationGraph,
  nodes: ReadonlyMap<string, CompilationGraphNode>,
): CompilationGraphDiagnostic[] {
  const state = cycleState(graph);
  if (visitAcyclicNodes(state) === graph.nodes.length) return [];
  const cycleIds = [...state.incomingEdges]
    .filter(([, count]) => count > 0)
    .map(([id]) => id)
    .sort();
  return [
    issue(
      'cycle',
      `Compilation graph contains a cycle involving ${cycleIds.join(', ')}.`,
      cycleIds,
      nodes.get(cycleIds[0] ?? ''),
    ),
  ];
}

type CycleState = {
  incomingEdges: Map<string, number>;
  dependents: Map<string, string[]>;
};

/** Builds the incoming-edge counts and outgoing adjacency used by cycle checks. */
function cycleState(graph: CompilationGraph): CycleState {
  const incomingEdges = new Map<string, number>();
  for (const node of graph.nodes) incomingEdges.set(node.id, 0);
  const dependents = new Map<string, string[]>();
  for (const edge of graph.edges) {
    if (!incomingEdges.has(edge.from) || !incomingEdges.has(edge.to)) continue;
    incomingEdges.set(edge.to, (incomingEdges.get(edge.to) ?? 0) + 1);
    const targets = dependents.get(edge.from);
    if (targets) targets.push(edge.to);
    else dependents.set(edge.from, [edge.to]);
  }
  return { incomingEdges, dependents };
}

/**
 * Kahn's algorithm leaves the same blocked nodes regardless of removal order.
 * Count every edge, including parallel edges, and sort only the final diagnostic.
 */
function visitAcyclicNodes(state: CycleState): number {
  const ready: string[] = [];
  for (const [id, count] of state.incomingEdges)
    if (count === 0) ready.push(id);
  // An empty ID terminates the original ordered walk on malformed input.
  const hasEmptyId = state.incomingEdges.has('');
  let visited = 0;
  while (ready.length > 0) {
    const id = hasEmptyId ? ready.sort().shift() : ready.pop();
    if (!id) break;
    visited++;
    for (const dependent of state.dependents.get(id) ?? []) {
      const next = state.incomingEdges.get(dependent)! - 1;
      state.incomingEdges.set(dependent, next);
      if (next === 0) ready.push(dependent);
    }
  }
  return visited;
}

/** Keep the node location when possible and isolate diagnostics from graph arrays. */
function issue(
  code: CompilationGraphDiagnosticCode,
  message: string,
  nodeIds: readonly string[],
  node?: CompilationGraphNode,
): CompilationGraphDiagnostic {
  return {
    code,
    message,
    nodeIds: [...nodeIds],
    span: node?.span ?? FALLBACK_SPAN,
  };
}

/** Match diagnostics across graph construction and worker completion orders. */
function diagnosticOrder(
  left: CompilationGraphDiagnostic,
  right: CompilationGraphDiagnostic,
): number {
  return (
    left.span.file.localeCompare(right.span.file) ||
    left.span.line - right.span.line ||
    left.span.col - right.span.col ||
    left.code.localeCompare(right.code) ||
    left.message.localeCompare(right.message)
  );
}
