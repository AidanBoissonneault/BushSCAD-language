import type {
  CompileError,
  ObjectOperation,
  Program,
  ResolvedSelectorKind,
  SketchPrimitive,
} from '@bushscad/ir';
import type { Scope } from './scope.js';

export type ResolveResult = {
  ast: Program;
  errors: CompileError[];
};

/** A missing source returns null so the resolver can diagnose the import site. */
export type FileLoader = (path: string) => string | null;

/** Missing assets use null to distinguish them from empty binary files. */
export type AssetLoader = (path: string) => Uint8Array | null;

export type SymKind =
  | 'var'
  | 'env'
  | 'font'
  | 'shape'
  | 'sketch'
  | 'path'
  | 'obj'
  | 'component'
  | 'part'
  | 'fn'
  | 'binding'
  | 'plane'
  | 'anchor'
  | 'param'
  | 'fit'
  | 'joint'
  | 'surface';

/** Component prefixes belong to the exact set of segments visible at binding time.
 * An imported or inline object can replace this binding without sharing stale names. */
export interface ObjectProfile {
  segments: ReadonlySet<string>;
  components?: ReadonlySet<string>;
}

/** Nested resolutions need a shared import stack to detect cycles across files. */
export interface State {
  errors: CompileError[];
  importStack: string[];
  loadFile: FileLoader;
  loadAsset?: AssetLoader;
  globalParts: Set<string>;
  globalAnchors: Set<string>;
  selectorAliases: Map<string, ResolvedSelectorKind>;
  profileSketchSegments: Map<string, ReadonlySet<string> | SketchPrimitive>;
  objectProfiles: Map<string, ObjectProfile>;
  inComponent: boolean;
  inWithinLoop: boolean;
  resolveInlineObjectOperation: (
    operation: ObjectOperation,
    profileName: string,
    scope: Scope,
    state: State,
  ) => void;
}
