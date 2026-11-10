/** Implements the modifiers behavior owned by the OCCT bridge. */

import { FuseBridge } from '../fuse/fuse.js';

import type { IROp, IRDraft, OcctError, ValidationResult } from '@bushscad/ir';

import { FaceLabelMap } from '../../topology/face-labels.js';

import { parseFaceRef } from '../../core/program-utils.js';

import {
  isOcctError,
  occtError,
  rawErrorMessage,
} from '../../core/occt-errors.js';

import {
  canApplyDeferredPartModifiers,
  splitDeferredPartModifiers,
} from '../modifier-deferral.js';

import {
  pushOpError,
  pushOpStart,
  pushOpSuccess,
  snapshotBodies,
  type OcctBuildTrace,
} from '../build-trace.js';

import type {
  EdgeSelection,
  BlendModifierOp,
  GroupBuildState,
  ModifierOp,
  OC,
} from '../../bridge/bridge-types.js';

export abstract class ModifiersBridge extends FuseBridge {
  protected override flushModifiersWithTrace(
    state: GroupBuildState,
    partName: string,
    trace?: OcctBuildTrace,
  ): void {
    if (!trace || state.pendingModifiers.length === 0) {
      this.flushModifiers(state);
      return;
    }

    const phaseOps = [...state.pendingModifiers];
    const phaseOp = {
      kind: 'modifiers',
      target: phaseOps.map((op) => `${op.kind}:${op.target}`).join(', '),
      span: phaseOps[0]?.span ?? { file: '(occt)', line: 1, col: 1 },
    } as unknown as IROp;
    const before = snapshotBodies(state);
    const startedAt = Date.now();
    pushOpStart(trace, partName, phaseOp, before);
    try {
      this.flushModifiers(state);
    } catch (err) {
      const message = isOcctError(err)
        ? (err as OcctError).message
        : rawErrorMessage(err);
      pushOpError(
        trace,
        partName,
        phaseOp,
        before,
        message,
        isOcctError(err) ? (err as OcctError).span : phaseOp.span,
        Date.now() - startedAt,
      );
      throw err;
    }
    pushOpSuccess(
      trace,
      partName,
      phaseOp,
      before,
      snapshotBodies(state),
      Date.now() - startedAt,
    );
  }

  protected override flushModifiers(state: GroupBuildState): void {
    if (state.pendingModifiers.length === 0) return;
    const phaseOps = state.pendingModifiers.splice(0);
    if (canApplyDeferredPartModifiers(state, phaseOps)) {
      this.applyDeferredPartModifierPhase(state, phaseOps);
    } else if (state.partSolidOwner && state.partSolidComponents.size > 2) {
      this.applySplitPartModifierPhase(state, phaseOps);
    } else {
      this.applyFlushedModifierPhase(state, phaseOps);
    }
  }

  protected override applySplitPartModifierPhase(
    state: GroupBuildState,
    phaseOps: ModifierOp[],
  ): void {
    const { deferredPrefix, fusedSuffix } = splitDeferredPartModifiers(
      state,
      phaseOps,
    );
    if (deferredPrefix.length > 0) {
      this.applyDeferredPartModifierPhase(state, deferredPrefix);
    }
    if (fusedSuffix.length > 0) {
      this.applyFlushedModifierPhase(state, fusedSuffix);
    }
    if (fusedSuffix.length === 0 && deferredPrefix.length === 0) {
      this.applyFlushedModifierPhase(state, phaseOps);
    }
  }

  protected override applyFlushedModifierPhase(
    state: GroupBuildState,
    ops: ModifierOp[],
  ): void {
    this.flushPartSolid(state, ops[0]?.span);
    this.applyFusedModifierPhase(state, ops);
  }

  protected override applyDeferredPartModifierPhase(
    state: GroupBuildState,
    ops: ModifierOp[],
  ): void {
    this.applyModifierPhase(
      state,
      ops,
      state.labelMap,
      (name) =>
        state.partSolidAliasComponents.get(name) ?? this.ownerFor(state, name),
      (name, shape) => this.replaceDeferredPartComponent(state, name, shape),
      (validation) => state.modifierValidations.push(validation),
    );
  }

  protected override applyFusedModifierPhase(
    state: GroupBuildState,
    ops: ModifierOp[],
  ): void {
    this.applyModifierPhase(
      state,
      ops,
      state.labelMap,
      (name) => this.ownerFor(state, name),
      (name, shape) => this.replaceBody(state, name, shape),
      (validation) => state.modifierValidations.push(validation),
    );
  }

  protected override replaceDeferredPartComponent(
    state: GroupBuildState,
    name: string,
    shape: OC,
  ): void {
    const component = state.partSolidAliasComponents.get(name);
    if (!component) {
      this.replaceBody(state, name, shape);
      return;
    }
    state.partSolidComponents.set(component, shape);
    for (const [alias, aliasComponent] of state.partSolidAliasComponents) {
      if (aliasComponent === component) {
        this.registerPartSolidAliasComponent(state, alias, shape);
      }
    }
    const owner = state.partSolidOwner;
    if (owner) state.bodyShapes.set(owner, shape);
  }

  protected override applyModifierPhase(
    state: GroupBuildState,
    ops: ModifierOp[],
    labelMap: FaceLabelMap,
    ownerFor: (name: string) => string,
    replaceBody: (name: string, shape: OC) => void,
    recordValidation: (validation: ValidationResult) => void,
  ): void {
    this.applyDraftModifiers(ops, labelMap, ownerFor, replaceBody);
    this.applyOrderedBlendModifiers(
      state,
      ops.filter(isBlendModifier),
      labelMap,
      ownerFor,
      replaceBody,
      recordValidation,
    );
  }

  /** Groups draft operations by current owner before applying each draft phase. */
  private applyDraftModifiers(
    ops: ModifierOp[],
    labelMap: FaceLabelMap,
    ownerFor: (name: string) => string,
    replaceBody: (name: string, shape: OC) => void,
  ): void {
    const draftGroups = new Map<string, IRDraft[]>();
    for (const op of ops) {
      if (op.kind !== 'draft') continue;
      const parsed = parseFaceRef(op.target);
      assertModifierTarget(labelMap, op);
      const owner = ownerFor(parsed.objName);
      const drafts = draftGroups.get(owner) ?? [];
      drafts.push(op);
      draftGroups.set(owner, drafts);
    }
    for (const [owner, drafts] of draftGroups)
      this.applyDraftPhase(owner, drafts, labelMap, replaceBody);
  }

  /** Applies fillet and chamfer calls in source order, preserving per-call batches. */
  private applyOrderedBlendModifiers(
    state: GroupBuildState,
    blendOps: BlendModifierOp[],
    labelMap: FaceLabelMap,
    ownerFor: (name: string) => string,
    replaceBody: (name: string, shape: OC) => void,
    recordValidation: (validation: ValidationResult) => void,
  ): void {
    const featureFilletSelections = new Map<string, EdgeSelection[]>();
    for (let index = 0; index < blendOps.length;) {
      const result = this.applyBlendBatchAt(
        state,
        blendOps,
        index,
        featureFilletSelections,
        labelMap,
        ownerFor,
        replaceBody,
        recordValidation,
      );
      index = result.nextIndex;
      if (result.first.kind === 'fillet' && result.objectName !== result.owner)
        featureFilletSelections.set(result.owner, [
          ...(featureFilletSelections.get(result.owner) ?? []),
          ...result.selections,
        ]);
    }
  }

  /** Applies one blend batch and returns the next unconsumed modifier index. */
  private applyBlendBatchAt(
    state: GroupBuildState,
    blendOps: BlendModifierOp[],
    index: number,
    featureFilletSelections: Map<string, EdgeSelection[]>,
    labelMap: FaceLabelMap,
    ownerFor: (name: string) => string,
    replaceBody: (name: string, shape: OC) => void,
    recordValidation: (validation: ValidationResult) => void,
  ): {
    first: BlendModifierOp;
    objectName: string;
    owner: string;
    nextIndex: number;
    selections: EdgeSelection[];
  } {
    const first = blendOps[index];
    if (!first)
      throw new Error('Missing blend modifier at the requested index.');
    const objectName = parseFaceRef(first.target).objName;
    assertModifierTarget(labelMap, first);
    const owner = ownerFor(objectName);
    const { batch, nextIndex } = collectBlendBatch(
      blendOps,
      index,
      first,
      owner,
      labelMap,
      ownerFor,
    );
    const excludedEdges =
      first.kind === 'chamfer' && objectName !== owner
        ? (featureFilletSelections.get(owner) ?? []).map(
            (selection) => selection.edge,
          )
        : [];
    const selections = this.applyBlendModifierPhase(
      first.kind,
      owner,
      batch,
      labelMap,
      replaceBody,
      recordValidation,
      state,
      excludedEdges,
    );
    return { first, objectName, owner, nextIndex, selections };
  }
}

/** Collects selectors that belong to the same authored multi-edge call. */
function collectBlendBatch(
  blendOps: BlendModifierOp[],
  startIndex: number,
  first: BlendModifierOp,
  owner: string,
  labelMap: FaceLabelMap,
  ownerFor: (name: string) => string,
): { batch: BlendModifierOp[]; nextIndex: number } {
  const batch = [first];
  let nextIndex = startIndex + 1;
  while (first.modifierBatchId !== undefined) {
    const next = blendOps[nextIndex];
    if (!belongsToBlendBatch(next, first, owner, ownerFor)) break;
    assertModifierTarget(labelMap, next);
    batch.push(next);
    nextIndex++;
  }
  return { batch, nextIndex };
}

/** Checks whether the next selector belongs to the active source call. */
function belongsToBlendBatch(
  next: BlendModifierOp | undefined,
  first: BlendModifierOp,
  owner: string,
  ownerFor: (name: string) => string,
): next is BlendModifierOp {
  if (
    !next ||
    next.kind !== first.kind ||
    next.modifierBatchId !== first.modifierBatchId
  )
    return false;
  return ownerFor(parseFaceRef(next.target).objName) === owner;
}

/** Validates the named shape before any modifier uses its current topology. */
function assertModifierTarget(labelMap: FaceLabelMap, op: ModifierOp): void {
  const parsed = parseFaceRef(op.target);
  if (!labelMap.getShape(parsed.objName))
    throw occtError(
      `Unknown object '${parsed.objName}' for ${op.kind}`,
      op.span,
    );
}

/** Narrows the modifier stream to operations with ordered edge blend semantics. */
function isBlendModifier(op: ModifierOp): op is BlendModifierOp {
  return op.kind === 'fillet' || op.kind === 'chamfer';
}
