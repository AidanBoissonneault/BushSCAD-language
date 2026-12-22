import type { ParallelBuildTask } from '../../src/service/parallel/worker-protocol.js';

/** Supplies a worker task with binary assets for cache and IPC checks. */
export function sampleBuildTask(): Omit<ParallelBuildTask, 'taskId'> {
  return {
    partName: 'base_plate',
    sourceIndex: 0,
    autoColorOffset: 0,
    program: {
      ops: [],
      parts: ['base_plate'],
      baseUnitMm: 1,
      interaction: {
        version: 1,
        entrypoint: 'model.bscd',
        entities: [],
        effects: [],
        references: [],
        topology: [],
      },
    },
    assets: {
      fonts: [
        {
          name: 'test',
          sourcePath: '/fonts/test.ttf',
          fsPath: '/fonts/test.ttf',
          data: new Uint8Array([1, 2, 3]),
        },
      ],
      shapes: [],
    },
    trace: false,
  };
}
