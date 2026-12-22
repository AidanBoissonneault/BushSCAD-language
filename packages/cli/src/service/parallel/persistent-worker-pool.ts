import { fork, type ChildProcess } from 'node:child_process';
import type { OcctTraceEvent } from '@bushscad/ir';
import type {
  ParallelBuildOutput,
  ParallelBuildTask,
  ParallelComponentOutput,
  ParallelComponentTask,
  ParallelExportOutput,
  ParallelExportTask,
  ParallelPoolStatus,
  ParallelWorkerMessage,
  ParallelWorkerRequest,
} from './worker-protocol.js';
import {
  PoolExecutionRecorder,
  type PoolExecutionMetrics,
} from './pool-execution-metrics.js';
import type {
  PendingPoolTask,
  PoolTaskOutput,
  WorkerSlot,
} from './pool-worker-slot.js';
import { createPoolStatus } from './pool-status.js';
import { forwardSchedulerTrace } from '../tracing/scheduler-trace-identity.js';
import { sourceMappedWorkerError } from './worker-errors.js';

/** Owns persistent child processes that each initialize and retain one OCCT. */
export class PersistentOcctWorkerPool {
  private readonly slots: WorkerSlot[] = [];
  private disposed = false;
  private nextSlotId = 1;
  private nextTaskId = 1;
  private peakAggregateWorkerRssBytes = 0;
  private execution: PoolExecutionMetrics = new PoolExecutionRecorder().finish(
    0,
  );
  private idleTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly desiredWorkers: number,
    private readonly onStatus?: (status: ParallelPoolStatus) => void,
    private readonly workerEntryPath = process.argv[1],
    private readonly idleTimeoutMs = 300_000,
  ) {}

  /** Starts every configured worker without waiting for the first compile. */
  warm(): void {
    if (this.disposed || this.slots.length > 0) return;
    this.clearIdleTimer();
    for (let index = 0; index < this.desiredWorkers; index++) this.spawnSlot();
    this.publishStatus();
  }

  /** Runs source-ordered tasks on the healthy ready subset. */
  async build(
    tasks: readonly Omit<ParallelBuildTask, 'taskId'>[],
    onTrace?: (event: OcctTraceEvent) => void,
  ): Promise<ParallelBuildOutput[]> {
    return this.runAcrossReadySlots(tasks, (slot, task) =>
      this.dispatchTask<ParallelBuildOutput>(
        slot,
        { kind: 'build', task: { ...task, taskId: this.nextTaskId++ } },
        onTrace,
      ),
    );
  }

  /** Builds transferable component artifacts across every healthy ready worker. */
  async prepareComponents(
    tasks: readonly Omit<ParallelComponentTask, 'taskId'>[],
    onTrace?: (event: OcctTraceEvent) => void,
    onComplete?: (output: ParallelComponentOutput) => Promise<void> | void,
  ): Promise<ParallelComponentOutput[]> {
    return this.runAcrossReadySlots(
      tasks,
      (slot, task) =>
        this.dispatchTask<ParallelComponentOutput>(
          slot,
          {
            kind: 'prepare-component',
            task: { ...task, taskId: this.nextTaskId++ },
          },
          onTrace,
        ),
      onComplete,
    );
  }

  /** Executes classic deterministic export inside one warm worker. */
  async export(
    task: Omit<ParallelExportTask, 'taskId'>,
  ): Promise<ParallelExportOutput> {
    const [slot] = await this.waitForReadyWorkers();
    if (!slot) throw new Error('No parallel OCCT worker is ready.');
    const recorder = new PoolExecutionRecorder();
    const dispatchedAt = recorder.dispatch();
    try {
      const output = await this.dispatchTask<ParallelExportOutput>(slot, {
        kind: 'export',
        task: { ...task, taskId: this.nextTaskId++ },
      });
      recorder.complete(dispatchedAt, output);
      return output;
    } finally {
      this.execution = recorder.finish(1);
    }
  }

  /** Returns measurements for the most recently completed scheduling phase. */
  executionMetrics(): PoolExecutionMetrics {
    return { ...this.execution };
  }

  /**
   * Report the current worker counts without exposing process handles.
   */
  snapshot(): ParallelPoolStatus {
    return createPoolStatus(
      this.slots,
      this.disposed,
      this.desiredWorkers,
      this.peakAggregateWorkerRssBytes,
    );
  }

  /**
   * Prevent worker restarts before rejecting pending work and closing IPC.
   */
  dispose(): void {
    this.disposed = true;
    this.clearIdleTimer();
    for (const slot of this.slots) {
      this.stopWorkerSlot(slot, 'Parallel OCCT worker pool stopped.');
    }
    this.slots.length = 0;
    this.publishStatus();
  }

  /**
   * Advanced IPC keeps geometry buffers typed across the process boundary.
   */
  private spawnSlot(): void {
    const workerProcess: ChildProcess = fork(
      this.workerEntryPath,
      ['--parallel-occt-worker'],
      {
        env: { ...globalThis.process.env, ELECTRON_RUN_AS_NODE: '1' },
        silent: true,
        serialization: 'advanced',
      },
    );
    const slot: WorkerSlot = {
      id: this.nextSlotId++,
      process: workerProcess,
      state: 'warming',
      startupMs: 0,
      rssBytes: 0,
    };
    this.slots.push(slot);
    workerProcess.on('message', (message: ParallelWorkerMessage) =>
      this.onWorkerMessage(slot, message),
    );
    workerProcess.stderr?.on('data', (chunk: Buffer) =>
      globalThis.process.stderr.write(
        `[BushSCAD parallel worker] ${String(chunk)}`,
      ),
    );
    workerProcess.on('exit', () => this.onWorkerExit(slot));
  }

  /**
   * Startup, progress and completion messages have different ownership rules.
   */
  private onWorkerMessage(
    slot: WorkerSlot,
    message: ParallelWorkerMessage,
  ): void {
    switch (message.kind) {
      case 'ready':
        slot.startupMs = message.startupMs;
        this.updateSlotMemory(slot, message.workerRssBytes);
        slot.state = 'ready';
        this.publishStatus();
        this.scheduleIdleShutdown();
        break;
      case 'trace':
        forwardSchedulerTrace(slot, message.taskId, message.event);
        return;
      case 'result':
      case 'component-result':
      case 'export-result':
        this.finishTask(slot, message.output.taskId, (pending) => {
          this.updateSlotMemory(slot, message.output.workerRssBytes);
          pending.resolve(message.output);
        });
        break;
      case 'error':
        this.finishTask(slot, message.taskId, (pending) =>
          pending.reject(
            sourceMappedWorkerError(message.message, message.span),
          ),
        );
    }
  }

  /**
   * Only unexpected exits need a replacement OCCT runtime.
   */
  private onWorkerExit(slot: WorkerSlot): void {
    slot.pending?.reject(new Error(`Parallel OCCT worker ${slot.id} exited.`));
    slot.pending = undefined;
    slot.state = 'failed';
    this.publishStatus();
    if (!this.disposed && !slot.intentionalStop) this.spawnSlot();
  }

  /**
   * Delayed messages and send callbacks cannot release a newer owner's slot.
   */
  private finishTask(
    slot: WorkerSlot,
    taskId: number,
    settle: (task: PendingPoolTask) => void,
  ): void {
    const pending = slot.pending;
    if (pending?.taskId !== taskId) return;
    settle(pending);
    slot.pending = undefined;
    slot.state = 'ready';
    this.scheduleIdleShutdown();
    this.publishStatus();
  }

  /**
   * Let compilation begin as soon as any worker has initialized OCCT.
   */
  private async waitForReadyWorkers(): Promise<WorkerSlot[]> {
    this.warm();
    while (!this.disposed) {
      const ready = this.slots.filter((slot) => slot.state === 'ready');
      if (ready.length > 0) return ready;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    return [];
  }

  /**
   * Register ownership before sending. Serialization can throw immediately,
   * while a channel error may arrive after another task has claimed the slot.
   */
  private dispatchTask<TOutput extends PoolTaskOutput>(
    slot: WorkerSlot,
    request: Exclude<ParallelWorkerRequest, { kind: 'shutdown' }>,
    onTrace?: (event: OcctTraceEvent) => void,
  ): Promise<TOutput> {
    this.clearIdleTimer();
    const { taskId } = request.task;
    slot.state = 'busy';
    this.publishStatus();
    return new Promise((resolve, reject) => {
      slot.pending = {
        taskId,
        sourceIndex:
          'sourceIndex' in request.task ? request.task.sourceIndex : undefined,
        resolve: (output) => resolve(output as TOutput),
        reject,
        onTrace,
      };
      const sent = (error: Error | null): void => {
        if (error)
          this.finishTask(slot, taskId, (pending) => pending.reject(error));
      };
      try {
        slot.process.send(request, sent);
      } catch (error) {
        sent(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  /** Preserves task order while sharing work over the current healthy subset. */
  private async runAcrossReadySlots<TTask, TOutput extends PoolTaskOutput>(
    tasks: readonly TTask[],
    runTask: (slot: WorkerSlot, task: TTask) => Promise<TOutput>,
    onComplete?: (output: TOutput) => Promise<void> | void,
  ): Promise<TOutput[]> {
    const slots = await this.waitForReadyWorkers();
    if (slots.length === 0)
      throw new Error('No parallel OCCT worker is ready.');
    const outputs: TOutput[] = [];
    const completionWork: Promise<void>[] = [];
    const recorder = new PoolExecutionRecorder();
    let nextIndex = 0;
    /**
     * Each worker accepts its next task only after completing the previous one.
     */
    const runSlot = async (slot: WorkerSlot): Promise<void> => {
      while (nextIndex < tasks.length) {
        const index = nextIndex++;
        const dispatchedAt = recorder.dispatch();
        const output = await runTask(slot, tasks[index]);
        recorder.complete(dispatchedAt, output);
        outputs[index] = output;
        if (onComplete) {
          completionWork.push(Promise.resolve(onComplete(output)));
        }
      }
    };
    try {
      await Promise.all(slots.map(runSlot));
      await Promise.all(completionWork);
      return outputs;
    } finally {
      this.execution = recorder.finish(slots.length);
    }
  }

  /**
   * Compute the peak from simultaneous measurements across the pool.
   */
  private updateSlotMemory(slot: WorkerSlot, rssBytes: number): void {
    slot.rssBytes = rssBytes;
    this.peakAggregateWorkerRssBytes = Math.max(
      this.peakAggregateWorkerRssBytes,
      this.aggregateWorkerRssBytes(),
    );
  }

  /**
   * Include every current worker in the session memory estimate.
   */
  private aggregateWorkerRssBytes(): number {
    return this.slots.reduce((total, slot) => total + slot.rssBytes, 0);
  }

  /**
   * Avoid computing telemetry when no status consumer is attached.
   */
  private publishStatus(): void {
    this.onStatus?.(this.snapshot());
  }

  /** Starts the idle countdown only while every warm worker is ready. */
  private scheduleIdleShutdown(): void {
    this.clearIdleTimer();
    if (
      this.disposed ||
      this.idleTimeoutMs <= 0 ||
      this.slots.length === 0 ||
      this.slots.some((slot) => slot.state !== 'ready')
    ) {
      return;
    }
    this.idleTimer = setTimeout(
      () => this.stopIdleWorkers(),
      this.idleTimeoutMs,
    );
  }

  /** Releases every worker after the configured idle window; later work warms a new pool. */
  private stopIdleWorkers(): void {
    this.idleTimer = undefined;
    if (
      this.disposed ||
      this.slots.length === 0 ||
      this.slots.some((slot) => slot.state !== 'ready')
    ) {
      return;
    }
    const idleSlots = this.slots.splice(0);
    for (const slot of idleSlots) {
      slot.intentionalStop = true;
      this.stopWorkerSlot(slot, 'Parallel OCCT worker idled out.');
    }
    this.publishStatus();
  }

  /** Shuts down one child and rejects its task while preserving pool recovery policy. */
  private stopWorkerSlot(slot: WorkerSlot, reason: string): void {
    if (slot.process.connected) {
      try {
        slot.process.send?.({ kind: 'shutdown' }, () => undefined);
      } catch {
        // A worker may already be exiting or have crashed.
      }
    }
    if (!slot.process.killed) slot.process.kill();
    slot.pending?.reject(new Error(reason));
  }

  /** Cancels a pending countdown when new work or disposal takes ownership. */
  private clearIdleTimer(): void {
    if (this.idleTimer === undefined) return;
    clearTimeout(this.idleTimer);
    this.idleTimer = undefined;
  }
}
