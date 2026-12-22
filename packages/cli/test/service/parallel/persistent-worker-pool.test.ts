import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import type { ChildProcess } from 'node:child_process';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const forkMock = vi.hoisted(() => vi.fn());
vi.mock('node:child_process', () => ({ fork: forkMock }));

import { PersistentOcctWorkerPool } from '../../../src/service/parallel/persistent-worker-pool.js';
import { sampleBuildTask } from '../../fixtures/worker-tasks.js';

type FakeWorker = EventEmitter & {
  connected: boolean;
  killed: boolean;
  stderr: PassThrough;
  send: ChildProcess['send'];
  kill: ChildProcess['kill'];
};

let workers: FakeWorker[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  workers = [];
  forkMock.mockReset().mockImplementation(() => {
    const worker = new EventEmitter() as FakeWorker;
    Object.assign(worker, {
      connected: true,
      killed: false,
      stderr: new PassThrough(),
      send: vi.fn((message: { kind?: string }) => {
        if (message.kind === 'shutdown') worker.kill();
      }),
      kill: vi.fn(() => {
        worker.connected = false;
        worker.killed = true;
        queueMicrotask(() => worker.emit('exit', 0, null));
        return true;
      }),
    });
    workers.push(worker);
    queueMicrotask(() =>
      worker.emit('message', {
        kind: 'ready',
        startupMs: 1,
        workerRssBytes: 10,
      }),
    );
    return worker;
  });
});

afterEach(() => {
  vi.useRealTimers();
});

/** Resolve startup before dispatch so the tests can drive each IPC callback. */
async function readyPool(): Promise<PersistentOcctWorkerPool> {
  const pool = new PersistentOcctWorkerPool(1, undefined, 'worker.js', 100);
  pool.warm();
  await Promise.resolve();
  return pool;
}

function exportTask() {
  const { program, assets } = sampleBuildTask();
  return {
    program,
    assets,
    drawingProgram: { drawings: [] },
    format: 'step' as const,
  };
}

describe('worker dispatch', () => {
  it('releases a worker after a synchronous send failure and accepts a subsequent export', async () => {
    const pool = await readyPool();
    const worker = workers[0];
    const send = vi.mocked(worker.send);
    send.mockImplementationOnce(() => {
      throw new RangeError('cannot serialize');
    });
    await expect(pool.build([sampleBuildTask()])).rejects.toThrow(
      'cannot serialize',
    );
    expect(pool.snapshot().state).toBe('ready');
    const next = pool.export(exportTask());
    await Promise.resolve();
    expect(pool.snapshot().state).toBe('busy');
    worker.emit('message', {
      kind: 'error',
      taskId: 1,
      message: 'late failure',
    });
    expect(pool.snapshot().state).toBe('busy');
    worker.emit('message', {
      kind: 'export-result',
      output: {
        taskId: 2,
        buffers: [],
        drawings: [],
        elapsedMs: 3,
        workerCpuMs: 1,
        workerRssBytes: 12,
      },
    });
    await expect(next).resolves.toMatchObject({ taskId: 2 });
    expect(forkMock).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(100);
    expect(pool.snapshot().state).toBe('stopped');
    pool.dispose();
  });

  it('releases component and export slots when the channel reports an asynchronous error', async () => {
    const pool = await readyPool();
    const send = vi.mocked(workers[0].send);
    send.mockImplementation((...args) => {
      const callback = args.at(-1);
      if (typeof callback === 'function')
        queueMicrotask(() => callback(new Error('send failed')));
      return false;
    });
    const component = {
      ...sampleBuildTask(),
      name: 'base_plate',
      recipeDigest: 'base',
      semanticConsumerIds: [],
    };
    await expect(pool.prepareComponents([component])).rejects.toThrow(
      'send failed',
    );
    expect(pool.snapshot().state).toBe('ready');
    await expect(pool.export(exportTask())).rejects.toThrow('send failed');
    expect(pool.snapshot().state).toBe('ready');
    pool.dispose();
  });
});

describe('warm worker idle snoozing', () => {
  it('stops idle workers after the timeout and warms them on demand', async () => {
    const pool = new PersistentOcctWorkerPool(1, undefined, 'worker.js', 100);
    pool.warm();
    await Promise.resolve();
    expect(pool.snapshot().state).toBe('ready');

    await vi.advanceTimersByTimeAsync(99);
    expect(pool.snapshot().state).toBe('ready');
    await vi.advanceTimersByTimeAsync(1);
    expect(pool.snapshot().state).toBe('stopped');
    expect(workers[0]?.kill).toHaveBeenCalledOnce();

    pool.warm();
    await Promise.resolve();
    expect(forkMock).toHaveBeenCalledTimes(2);
    expect(pool.snapshot().state).toBe('ready');
    pool.dispose();
  });

  it('keeps warm workers when the timeout is disabled', async () => {
    const pool = new PersistentOcctWorkerPool(1, undefined, 'worker.js', 0);
    pool.warm();
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(pool.snapshot().state).toBe('ready');
    expect(workers[0]?.kill).not.toHaveBeenCalled();
    pool.dispose();
  });
});
