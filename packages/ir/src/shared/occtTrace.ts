import type { SourceSpan } from './ir.js';

export type OcctTraceEventKind =
  | 'build-start'
  | 'part-start'
  | 'op-start'
  | 'op-success'
  | 'op-error'
  | 'cache-breakpoint'
  | 'selector-resolution'
  | 'native-boolean-batch'
  | 'native-boolean-batch-rejected'
  | 'part-success'
  | 'build-success'
  | 'build-error';

export type OcctTraceEngine = 'classic' | 'parallel';

export type OcctTracePhase =
  'build' | 'part' | 'operation' | 'selection' | 'native-boolean';

export type OcctTraceState =
  | 'queued'
  | 'waiting'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'canceled'
  | 'skipped';

export type OcctTraceEvent = {
  kind: OcctTraceEventKind;
  timestampMs: number;
  /** Additive service-level identity; absent on bridge-local legacy events. */
  schemaVersion?: 2;
  buildId?: string;
  eventId?: string;
  parentEventId?: string;
  engine?: OcctTraceEngine;
  phase?: OcctTracePhase;
  state?: OcctTraceState;
  /** Scheduler-owned identity; never inferred from event arrival order. */
  taskId?: string;
  workerId?: string;
  dependencyTaskIds?: string[];
  waitReason?: string;
  sourceIndex?: number;
  partInstanceId?: string;
  bodyOwner?: string;
  elapsedMs?: number;
  cpuMs?: number;
  partName?: string;
  opKind?: string;
  opName?: string;
  span?: SourceSpan;
  bodiesBefore?: string[];
  bodiesAfter?: string[];
  addedBodies?: string[];
  removedBodies?: string[];
  modifiedBodies?: string[];
  message?: string;
  cacheBreakpoint?: 'automatic' | 'manual';
  cacheHit?: 'component' | 'completed-build';
  requestedSelectorKind?: string;
  resolvedTopologyKind?: string;
  selectorLabel?: string;
  matchCount?: number;
  selectorPhase?: 'expanded' | 'realized';
  batchId?: string;
  batchSize?: number;
  batchMemberNames?: string[];
  batchTargetName?: string;
  nativeApi?: string;
  runParallel?: boolean;
  booleanBuildCount?: number;
  nativeConcurrencyLimit?: number;
};
