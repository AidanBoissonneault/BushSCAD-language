import type { ConstraintDecl, Expr } from '@bushscad/ir';
import { addError } from '../core/errors.js';
import type { State } from '../core/types.js';

type Definition = {
  constraint: ConstraintDecl;
  status?: 'visiting' | 'reported' | 'done';
};

type Step = Expr | Definition;

/** Traverse dependencies as their identifiers are encountered. A definition
 * below its expression on the stack marks the end of the active path, so
 * neither arithmetic depth nor chains of named values consume call frames. */
export function reportDimensionCycles(
  constraints: readonly ConstraintDecl[],
  names: ReadonlySet<string>,
  state: State,
): void {
  const definitions = new Map<string, Definition>();
  for (const constraint of constraints) {
    // Duplicate names were diagnosed earlier. The last value still drives the check.
    if (constraint.name) definitions.set(constraint.name, { constraint });
  }

  const pending: Step[] = [];
  for (const definition of definitions.values()) {
    if (definition.status) continue;
    enterDefinition(definition, pending, state);
    followDependencies(pending, definitions, names, state);
  }
}

/** A measurement with no driving constraint is a leaf. Names rejected
 * during scope checks must not introduce edges to other definitions. */
function followDependencies(
  pending: Step[],
  definitions: ReadonlyMap<string, Definition>,
  names: ReadonlySet<string>,
  state: State,
): void {
  while (pending.length) {
    const step = pending.pop()!;
    if (!('kind' in step)) {
      step.status = 'done';
    } else if (step.kind === 'identifier') {
      if (!names.has(step.name)) continue;
      const dependency = definitions.get(step.name);
      if (dependency) enterDefinition(dependency, pending, state);
    } else {
      scheduleOperands(step, pending);
    }
  }
}

/** Only an edge back into the active path is cyclic. Repeated uses of
 * that same definition must produce just one diagnostic at its declaration. */
function enterDefinition(
  definition: Definition,
  pending: Step[],
  state: State,
): void {
  const { constraint, status } = definition;
  if (status === 'visiting') {
    definition.status = 'reported';
    addError(
      state,
      `Cyclic sketch dimension reference involving '${constraint.name}'`,
      constraint.span,
    );
  } else if (!status && constraint.value) {
    definition.status = 'visiting';
    pending.push(definition, constraint.value);
  }
}

/** Reverse the push order so diagnostics follow source order, including
 * both conditional branches and positional arguments before named ones. */
function scheduleOperands(expr: Expr, pending: Step[]): void {
  switch (expr.kind) {
    case 'binary':
      pending.push(expr.right, expr.left);
      break;
    case 'unary':
      pending.push(expr.operand);
      break;
    case 'ternary':
      pending.push(expr.else, expr.then, expr.condition);
      break;
    case 'unit':
      pending.push(expr.value);
      break;
    case 'tuple':
      pending.push(expr.y, expr.x);
      break;
    default:
      scheduleCollection(expr, pending);
  }
}

/** Only interpolations introduce dependencies in a template. Lists and
 * function arguments contribute every element, including named values. */
function scheduleCollection(expr: Expr, pending: Step[]): void {
  switch (expr.kind) {
    case 'list':
      pushValues(expr.items, pending);
      break;
    case 'call':
      for (let i = expr.namedArgs.length - 1; i >= 0; i--)
        pending.push(expr.namedArgs[i].value);
      pushValues(expr.args, pending);
      break;
    case 'template':
      for (let i = expr.parts.length - 1; i >= 0; i--) {
        const part = expr.parts[i];
        if (part.kind === 'expression') pending.push(part.expression);
      }
  }
}

function pushValues(values: readonly Expr[], pending: Step[]): void {
  for (let i = values.length - 1; i >= 0; i--) pending.push(values[i]);
}
