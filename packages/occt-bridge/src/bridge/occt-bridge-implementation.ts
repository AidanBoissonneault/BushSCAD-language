/** Composes the operation-specific bridge layers into the public bridge operations. */

import { PathSweepBridge } from '../operations/path-sweep/path-sweep.js';

import type {
  CompileAssets,
  IRProgram,
  OcctError,
  ExportFormat,
  DrawingProgram,
  PreparedComponentArtifact,
} from '@bushscad/ir';

import { FaceLabelMap } from '../topology/face-labels.js';

import { deleteBuiltPartShapes } from '../mesh/material-shapes.js';

import { buildFailureResult } from './build-failure-result.js';

import {
  serializeNativeBrep,
  deserializeNativeBrep,
} from './native-brep-artifacts.js';

import { isOcctError, occtError } from '../core/occt-errors.js';

import {
  createOcctBuildTrace,
  pushTraceEvent,
} from '../operations/build-trace.js';

import type {
  BuildResult,
  BuiltPart,
  ExportResult,
  PrepareComponentResult,
  OC,
} from './bridge-types.js';
import {
  componentPreparationTarget,
  componentPreparationError,
} from './occt-bridge-base.js';
import type { OcctBuildOptions } from './occt-bridge-base.js';

import { partitionByPart } from '../core/program-utils.js';
import {
  compareSolids,
  type SolidComparison,
  type PreparedComparisonRevision,
} from '../operations/compare-solids.js';

export class OcctBridgeImplementation extends PathSweepBridge {
  constructor(oc: OC) {
    super(oc);
  }

  /** Builds a complete IR program and releases native shapes after extraction. */
  build(
    program: IRProgram,
    assets: CompileAssets = { fonts: [], shapes: [] },
    drawingProgram?: DrawingProgram,
    options: OcctBuildOptions = {},
  ): BuildResult {
    const trace = options.trace
      ? createOcctBuildTrace(options.onTraceEvent)
      : undefined;
    const startedAt = Date.now();
    try {
      pushTraceEvent(trace, { kind: 'build-start' });
      this.installAssets(assets);
      const { meshes, validations, drawings, joints, interaction } =
        this.buildProgramWithValidation(
          program,
          drawingProgram,
          trace,
          options.autoColorOffset ?? 0,
          options.preparedComponents,
          options.nativeBooleanPlan,
          options.nativeBooleanConcurrencyLimit ?? 1,
        );
      pushTraceEvent(trace, {
        kind: 'build-success',
        elapsedMs: Date.now() - startedAt,
      });
      return {
        ok: true,
        meshes,
        validations,
        drawings,
        joints,
        ...(interaction ? { interaction } : {}),
        ...(trace ? { occtTraceEvents: trace.events } : {}),
      };
    } catch (e) {
      return buildFailureResult(e, trace, startedAt);
    }
  }

  /** Builds revisions with isolated assets and retains final shapes only for comparison. */
  prepareComparison(input: {
    program: IRProgram;
    assets: CompileAssets;
  }): PreparedComparisonRevision {
    if (input.program.ops.length === 0)
      return { format: 'occt-comparison-v1', shapes: [] };
    if (
      input.program.ops.every(
        (op) => op.kind === 'sketch' || op.kind === 'part',
      )
    )
      throw new Error(
        'Git Difference does not support sketch-only or drawing-only output.',
      );
    if (
      input.program.ops.some(
        (op) => op.kind === 'surface' || op.kind === 'surfaceOffset',
      )
    )
      throw new Error(
        'Git Difference supports solid models only; open surfaces are unsupported.',
      );
    this.installAssets(input.assets);
    const built = this.buildGroupsWithPartLabels(
      partitionByPart(input.program.ops),
      input.program.workplane ?? 'XY',
    ).parts;
    try {
      if (
        built.some((part) =>
          part.materialShapes.some((entry) => entry.isOpenSurface),
        )
      )
        throw new Error(
          'Git Difference supports solid models only; open surfaces are unsupported.',
        );
      const shapes = built.flatMap((part) =>
        part.materialShapes.map((entry) => entry.shape),
      );
      if (shapes.length === 0)
        throw new Error(
          'Git Difference does not support sketch-only or drawing-only output.',
        );
      return {
        format: 'occt-comparison-v1',
        shapes: shapes.map((shape) => serializeNativeBrep(this.oc, shape)),
      };
    } finally {
      deleteBuiltPartShapes(built);
    }
  }

  /** Restores lossless native artifacts and owns every native handle until comparison finishes. */
  comparePrepared(
    base: PreparedComparisonRevision | null,
    target: PreparedComparisonRevision,
  ): SolidComparison {
    const owned: OC[] = [];
    const load = (revision: PreparedComparisonRevision | null): OC[] =>
      (revision?.shapes ?? []).map((data) => {
        const shape = deserializeNativeBrep(this.oc, data);
        owned.push(shape);
        return shape;
      });
    try {
      return compareSolids(this.oc, load(base), load(target), (shape) =>
        this.extractMesh(shape),
      );
    } finally {
      for (const shape of owned) shape.delete();
    }
  }

  /** Builds both revisions through the same native artifact path used by the comparison cache. */
  compare(
    base: { program: IRProgram; assets: CompileAssets } | null,
    target: { program: IRProgram; assets: CompileAssets },
  ): SolidComparison {
    return this.comparePrepared(
      base ? this.prepareComparison(base) : null,
      this.prepareComparison(target),
    );
  }

  /** Builds one self-contained positive component and returns native BRep. */
  prepareComponent(
    program: IRProgram,
    name: string,
    semanticConsumerIds: readonly string[],
    assets: CompileAssets = { fonts: [], shapes: [] },
  ): PrepareComponentResult {
    const target = componentPreparationTarget(program, name);
    if (!target.ok) return target;
    const { group, operation } = target;
    let built: Omit<BuiltPart, 'group'> | undefined;
    try {
      this.installAssets(assets);
      built = this.buildGroup(
        group,
        new FaceLabelMap(),
        program.workplane ?? 'XY',
      );
      const shape = built.bodyShapes.get(name);
      if (!shape)
        throw occtError(
          `Prepared component '${name}' has no shape.`,
          operation.span,
        );
      const artifact: PreparedComponentArtifact = {
        format: 'occt-brep-v1',
        partName: group.name,
        name,
        operationKind:
          operation.kind as PreparedComponentArtifact['operationKind'],
        span: operation.span,
        semanticConsumerIds: [...semanticConsumerIds],
        brep: serializeNativeBrep(this.oc, shape),
      };
      return { ok: true, artifact };
    } catch (error) {
      return {
        ok: false,
        error: componentPreparationError(error, operation.span),
      };
    } finally {
      if (built) deleteBuiltPartShapes([{ group, ...built }]);
    }
  }

  /**
   * Builds the program and writes the requested geometry and drawing exports.
   */
  export(
    program: IRProgram,
    format: ExportFormat,
    assets: CompileAssets = { fonts: [], shapes: [] },
    drawingProgram?: DrawingProgram,
    options: Pick<
      OcctBuildOptions,
      'nativeBooleanPlan' | 'nativeBooleanConcurrencyLimit'
    > = {},
  ): ExportResult {
    try {
      this.installAssets(assets);
      const { buffers, drawings } = this.exportProgram(
        program,
        format,
        drawingProgram,
        options.nativeBooleanPlan,
        options.nativeBooleanConcurrencyLimit ?? 1,
      );
      return { ok: true, buffers, drawings };
    } catch (e) {
      if (isOcctError(e)) return { ok: false, error: e as OcctError };
      throw e;
    }
  }
}
