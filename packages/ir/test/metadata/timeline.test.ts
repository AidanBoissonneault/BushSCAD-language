import { describe, expect, it } from 'vitest';
import {
  groupOpsToTimelineSteps,
  timelineOperationName,
  timelineTargetName,
} from '../../src/metadata/timeline.js';

const span = { file: 'model.bscd', line: 2, col: 1 };

describe('shared timeline projection', () => {
  it('shares line diagnostics across rows without sharing mutable lists', () => {
    const feature = { kind: 'extrude', objName: 'body', span };
    const error = { message: 'first', span: { ...span, col: 9 } };
    const failed = { ...error, passed: false, severity: 'warning' as const };
    const steps = groupOpsToTimelineSteps(
      {
        ops: [
          feature,
          feature,
          { kind: 'fillet', target: 'body.top', span },
          { ...feature, span: { ...span, file: 'other.bscd' } },
        ],
      } as never,
      [error, { message: 'second', span }],
      [{ ...failed, passed: true }, failed],
    );
    expect(steps).toHaveLength(3);
    expect(steps[0].label).toMatch(/\u00d72$/);
    expect(steps[0].opIndices).toEqual([0, 1]);
    for (const step of steps.slice(0, 2)) {
      expect(step.errors.map((e) => e.message)).toEqual(['first', 'second']);
      expect(step.validations).toEqual([failed]);
    }
    expect(steps[0].errors).not.toBe(steps[1].errors);
    expect(steps[0].validations).not.toBe(steps[1].validations);
    expect(steps[2].errors).toEqual([]);
    expect(steps[2].validations).toEqual([]);
  });

  it('pairs a sketch with its feature and exposes literal parameters', () => {
    const steps = groupOpsToTimelineSteps(
      {
        ops: [
          { kind: 'sketch', name: 'profile', span },
          {
            kind: 'extrude',
            objName: 'body',
            span,
            paramSpans: { distance: { literal: '12', span } },
          },
        ],
      } as never,
      [],
    );
    expect(steps).toHaveLength(1);
    expect(steps[0]?.opIndices).toEqual([0, 1]);
    expect(steps[0]?.editableParams).toEqual([
      { name: 'distance', literal: '12', span },
    ]);
    expect(timelineOperationName(steps[0]!.icon)).toBe('Extrude');
    expect(timelineTargetName(steps[0]!)).toBe('body');
  });
});
