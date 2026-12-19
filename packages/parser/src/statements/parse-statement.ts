import type { ComponentStatement, TopLevelStatement } from '@bushscad/ir';
import type { Parser } from '../core/parser.js';
import type { TokenKind } from '../core/token-types.js';
import {
  parseAnchor,
  parseSpatialAnchor,
  parsePlane,
} from './parse-spatial-declarations.js';
import { parseIf, parseFor } from './parse-control-flow.js';
import { parseCallStatement, parseReturn, parseFn } from './parse-functions.js';
import { parseAssert } from './parse-assert.js';
import { parseFitDecl } from '../objects/parse-fit.js';
import {
  parseFillet,
  parseChamfer,
  parseDraft,
} from './details/parse-modifier.js';
import { parseShell } from './details/parse-shell.js';
import { parseThread } from './parse-thread.js';
import { parseMirror } from '../objects/parse-mirror.js';
import { parsePattern } from '../objects/parse-patterns.js';
import { parseTransform } from '../objects/transform/parse-transform.js';
import { parsePlace } from '../objects/parse-place.js';
import {
  parseRotate,
  parseRef,
  parseUseDecl,
  parseExport,
  parseImport,
  parsePart,
} from './parse-top-level.js';
import {
  parseAnonymousObjectOperation,
  parseObj,
} from '../objects/parse-object-ops.js';
import { parseSketch } from '../sketch/parse-sketch.js';
import { parsePath } from '../paths/parse-paths.js';
import { parseSurfaceDecl } from '../geometry/parse-surface.js';
import {
  parseEnv,
  parseVar,
  isDefeatureStart,
  isHealStart,
  parseDefeature,
  parseHeal,
  isShapeImportStart,
  parseFontImport,
  parseShapeImport,
} from './parse-declarations.js';
import { isJointDeclStart, parseJointDecl } from '../objects/parse-joint.js';
import {
  parseMetadataAssignment,
  rejectThisMetadataAssignment,
} from './parse-metadata.js';
import { parseDrawingDecl } from '../geometry/parse-drawing.js';

type SharedStatement = Extract<ComponentStatement, TopLevelStatement>;
const shared: Partial<Record<TokenKind, (p: Parser) => SharedStatement>> = {
  VAR: parseVar,
  ENV: parseEnv,
  USE: parseUseDecl,
  SKETCH: parseSketch,
  SURFACE: parseSurfaceDecl,
  PATH: parsePath,
  OBJ: parseObj,
  AT_SIGN: parseSpatialAnchor,
  REF: parseRef,
  ROTATE: parseRotate,
  FILLET: parseFillet,
  CHAMFER: parseChamfer,
  SHELL: parseShell,
  DRAFT: parseDraft,
  THREAD: parseThread,
  PLACE: parsePlace,
  PATTERN: parsePattern,
  MIRROR: parseMirror,
  TRANSFORM: parseTransform,
  ASSERT: parseAssert,
  FIT: parseFitDecl,
  FN: (p) => parseFn(p, false),
};

/** Built-in solids must win over ordinary calls, while contextual keywords can still be names. */
function parseShared(p: Parser, kind: TokenKind): SharedStatement | null {
  const parser = shared[kind];
  if (parser) return parser(p);
  const object = parseAnonymousObjectOperation(p);
  if (object || kind !== 'IDENT') return object;
  if (isJointDeclStart(p)) return parseJointDecl(p);
  if (isHealStart(p)) return parseHeal(p);
  if (isDefeatureStart(p)) return parseDefeature(p);
  return null;
}

/** Imports and drawings belong only at the root. Preserve the identifier span for unknown names. */
export function parseTopLevelStatement(p: Parser): TopLevelStatement | null {
  const t = p.peek();
  const statement = parseShared(p, t.kind);
  if (statement) return statement;
  switch (t.kind) {
    case 'PART':
      return parsePart(p);
    case 'IMPORT':
      return isShapeImportStart(p) ? parseShapeImport(p) : parseImport(p);
    case 'EXPORT':
      return parseExport(p);
    case 'DRAWING':
      return parseDrawingDecl(p);
    case 'IDENT':
      if (p.isFontImportStart()) return parseFontImport(p);
      return p.fail(`Unexpected token '${t.value}'`, t.span);
    default:
      return p.fail(`Unexpected top-level token '${t.kind}'`, t.span);
  }
}

/** Inside a body, part metadata is legal even though nested part declarations are forbidden. */
export function parseComponentStatement(p: Parser): ComponentStatement | null {
  const t = p.peek();
  const statement = parseShared(p, t.kind);
  if (statement) return statement;
  switch (t.kind) {
    case 'FOR':
      return parseFor(p);
    case 'IF':
      return parseIf(p);
    case 'RETURN':
      return parseReturn(p);
    case 'ANCHOR':
      return parseAnchor(p);
    case 'PLANE':
      return parsePlane(p);
    case 'COLOR':
      return p.fail(
        "Loose 'color:' statements were removed; use part.color = #rrggbb",
        t.span,
      );
    case 'MATERIAL':
      return p.fail(
        "Loose 'material:' statements were removed; use part.material = 'name'",
        t.span,
      );
    case 'PART':
      if (p.peek(1).kind === 'DOT') return parseMetadataAssignment(p);
      return p.fail('Nested part declarations are not valid here', t.span);
    case 'THIS':
      if (p.peek(1).kind === 'DOT') return rejectThisMetadataAssignment(p);
      return p.fail('Unexpected this statement', t.span);
    case 'IDENT':
      if (p.peek(1).kind === 'DOT') return parseMetadataAssignment(p);
      if (p.peek(1).kind === 'LPAREN') return parseCallStatement(p);
      return p.fail(`Unexpected token '${t.value}'`, t.span);
    default:
      return p.fail(`Unexpected component statement token '${t.kind}'`, t.span);
  }
}

/** Recovery can restart at a declaration or body keyword. Bare identifiers need lookahead to avoid stopping midway through an expression. */
export function isReturnEntryStart(p: Parser): boolean {
  const k = p.peek().kind;
  if (
    shared[k] ||
    p.check('PART', 'FOR', 'IF', 'RETURN', 'ANCHOR', 'PLANE') ||
    p.check('COLOR', 'MATERIAL', 'THIS')
  )
    return true;
  return (
    k === 'IDENT' &&
    ((p.peek(1).kind === 'IDENT' && p.peek(2).kind === 'LPAREN') ||
      p.peek(1).kind === 'ASSIGN' ||
      p.peek(1).kind === 'DOT' ||
      p.peek(1).kind === 'LPAREN')
  );
}
