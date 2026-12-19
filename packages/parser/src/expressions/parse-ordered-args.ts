import type { Expr } from '@bushscad/ir';
import type { Parser } from '../core/parser.js';

type OrderedArgSlot<Name extends string> = {
  name: Name;
  aliases?: readonly string[];
  enumValues?: readonly string[];
  required?: boolean;
  positional?: boolean;
};

type ParsedOrderedArgs<Name extends string> = Partial<Record<Name, Expr>>;

/** Mixed labels and positional values share slots. Leave a trailing placement for the sketch parser. */
export function parseOrderedExprArgs<Name extends string>(
  p: Parser,
  callName: string,
  slots: readonly OrderedArgSlot<Name>[],
): ParsedOrderedArgs<Name> {
  const result: ParsedOrderedArgs<Name> = {};

  while (!p.check('RPAREN', 'EOF')) {
    if (isNamedArgStart(p)) {
      parseNamedArg(p, callName, slots, result);
    } else {
      parsePositionalArg(p, callName, slots, result);
    }
    if (p.check('COMMA') && p.peek(1).kind === 'AT_SIGN') break;
    if (!p.eat('COMMA')) break;
  }

  for (const slot of slots) {
    if (slot.required && !result[slot.name]) {
      p.addError(
        `${callName}() requires argument '${slot.name}'`,
        p.peek().span,
      );
      result[slot.name] = missingArgStub(p);
    }
  }
  return result;
}

/** These signatures are short. Search backwards to preserve last-label precedence without building a map per call. */
function canonicalName<Name extends string>(
  slots: readonly OrderedArgSlot<Name>[],
  label: string,
): Name | undefined {
  for (let i = slots.length - 1; i >= 0; i--) {
    const slot = slots[i];
    if (slot.name === label || slot.aliases?.includes(label)) return slot.name;
  }
}

function isNamedArgStart(p: Parser): boolean {
  return p.isNamedArgToken(p.peek()) && p.peek(1).kind === 'COLON';
}

/** Consume the value before reporting a bad label to preserve nested diagnostics. */
function parseNamedArg<Name extends string>(
  p: Parser,
  callName: string,
  slots: readonly OrderedArgSlot<Name>[],
  result: ParsedOrderedArgs<Name>,
): void {
  const nameToken = p.advance();
  p.advance();
  const canonical = canonicalName(slots, nameToken.value);
  const value = p.parseExpr();
  if (!canonical) {
    p.addError(
      `${callName}() does not accept argument '${nameToken.value}'`,
      nameToken.span,
    );
    return;
  }
  if (result[canonical]) {
    p.addError(
      `${callName}() got duplicate argument '${canonical}'`,
      nameToken.span,
    );
    return;
  }
  result[canonical] = value;
}

/** Bare enum values take priority over the next free positional slot, even when duplicated. */
function parsePositionalArg<Name extends string>(
  p: Parser,
  callName: string,
  slots: readonly OrderedArgSlot<Name>[],
  result: ParsedOrderedArgs<Name>,
): void {
  const token = p.peek();
  if (token.kind === 'IDENT') {
    const name = enumSlot(slots, result, token.value);
    if (name !== undefined) {
      if (result[name]) {
        p.advance();
        p.addError(
          `${callName}() got duplicate argument '${name}'`,
          token.span,
        );
      } else result[name] = p.parseExpr();
      return;
    }
  }
  const slot = slots.find(
    (candidate) => candidate.positional !== false && !result[candidate.name],
  );
  const value = p.parseExpr();
  if (!slot) {
    p.addError(
      `${callName}() accepts at most ${positionalSlotCount(slots)} positional argument(s)`,
      value.span,
    );
    return;
  }
  result[slot.name] = value;
}

/** Prefer an unclaimed enum slot if two parameters admit the same spelling. */
function enumSlot<Name extends string>(
  slots: readonly OrderedArgSlot<Name>[],
  result: ParsedOrderedArgs<Name>,
  value: string,
): Name | undefined {
  let duplicate: Name | undefined;
  for (const slot of slots) {
    if (slot.positional !== false || !slot.enumValues?.includes(value))
      continue;
    if (!result[slot.name]) return slot.name;
    duplicate ??= slot.name;
  }
  return duplicate;
}

function positionalSlotCount(slots: readonly OrderedArgSlot<string>[]): number {
  return slots.filter((slot) => slot.positional !== false).length;
}

function missingArgStub(p: Parser): Expr {
  const span = p.peek().span;
  return { kind: 'number', value: 0, span };
}
