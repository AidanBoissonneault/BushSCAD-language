import type {
  Program,
  SketchDecl,
  TopLevelStatement,
} from './declarations.js';
import type { ComponentBody, ComponentStatement } from './control-flow.js';
import type { ASTSourceSpan } from './sourceSpan.js';

export type SketchDeclarationLocation = {
  sketch: SketchDecl;
  componentPath: string[];
  scopeSpan: ASTSourceSpan | null;
};

/**
 * Editor features need one authoritative traversal for top-level, exported,
 * component, function, loop, return, and conditional sketch declarations.
 */
export function collectSketchDeclarations(
  program: Program,
): SketchDeclarationLocation[] {
  const sketches: SketchDeclarationLocation[] = [];
  for (const statement of program.statements) {
    collectTopLevelStatement(statement, sketches, []);
  }
  return sketches;
}

/** Exports preserve ownership, while named declarations introduce a component path. */
function collectTopLevelStatement(
  statement: TopLevelStatement,
  sketches: SketchDeclarationLocation[],
  componentPath: string[],
): void {
  switch (statement.kind) {
    case 'sketch':
      sketches.push({ sketch: statement, componentPath, scopeSpan: null });
      break;
    case 'part':
    case 'refPart':
    case 'fn':
      collectComponentBody(statement.body, sketches, [
        ...componentPath,
        statement.name,
      ]);
      break;
    case 'export':
      collectTopLevelStatement(statement.statement, sketches, componentPath);
      break;
  }
}

/** Each sketch needs its immediate block span for scope-sensitive editor lookups. */
function collectComponentBody(
  body: ComponentBody,
  sketches: SketchDeclarationLocation[],
  componentPath: string[],
): void {
  for (const statement of body.statements) {
    collectComponentStatement(statement, sketches, componentPath, body.span);
  }
}

/** Loops and branches change lexical scope without adding a named component. */
function collectComponentStatement(
  statement: ComponentStatement,
  sketches: SketchDeclarationLocation[],
  componentPath: string[],
  scopeSpan: ASTSourceSpan,
): void {
  switch (statement.kind) {
    case 'sketch':
      sketches.push({ sketch: statement, componentPath, scopeSpan });
      break;
    case 'refPart':
    case 'fn':
      collectComponentBody(statement.body, sketches, [
        ...componentPath,
        statement.name,
      ]);
      break;
    case 'return':
    case 'for':
      collectComponentBody(statement.body, sketches, componentPath);
      break;
    case 'if':
      collectComponentBody(statement.then, sketches, componentPath);
      if (statement.else)
        collectComponentBody(statement.else, sketches, componentPath);
      break;
  }
}
