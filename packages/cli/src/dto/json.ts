import type { CompileError } from '@bushscad/ir';

type MaybeErrorResult = {
  ok: boolean;
  errors?: CompileError[];
};

/** Error instances keep their message in a non-enumerable property. */
export function stringifyCliResult<T extends MaybeErrorResult>(
  result: T,
): string {
  if (result.ok || !result.errors) return stringifyProgramData(result);
  return stringifyProgramData({
    ...result,
    errors: result.errors.map(({ message, span }) => ({ message, span })),
  });
}

/** Both the service and its build cache use compact JSON in insertion order.
 * Only exceptionally deep formulas or sketch trees need an explicit stack. */
export function stringifyProgramData(data: object): string {
  try {
    return JSON.stringify(data);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return deepProgramJson(data, error);
  }
}

type JsonFrame = {
  value: object;
  keys: string[] | null;
  length: number;
  index: number;
  emitted: boolean;
};

/** Walk plain DTO records a field at a time so wide coordinate arrays need
 * just one frame. Keep shared leaves legal by tracking only open containers. */
function deepProgramJson(data: object, overflow: RangeError): string {
  const text: string[] = [];
  const active = new Set<object>();
  const stack: JsonFrame[] = [];
  function open(value: object): void {
    if (active.has(value)) throw overflow;
    active.add(value);
    const keys = Array.isArray(value) ? null : Object.keys(value);
    const length = keys ? keys.length : (value as unknown[]).length;
    stack.push({ value, keys, length, index: 0, emitted: false });
    text.push(keys ? '{' : '[');
  }

  open(data);
  while (stack.length) {
    const frame = stack[stack.length - 1];
    if (frame.index === frame.length) {
      active.delete(frame.value);
      stack.pop();
      text.push(frame.keys ? '}' : ']');
      continue;
    }
    const child = appendJsonField(frame, text);
    if (child) open(child);
  }
  return text.join('');
}

/** Missing array slots occupy an index, while omitted record fields must
 * leave neither a key nor a separator. Only nested containers need a frame. */
function appendJsonField(frame: JsonFrame, text: string[]): object | undefined {
  const index = frame.index++;
  const key = frame.keys ? frame.keys[index] : String(index);
  const encoded = jsonFieldValue(frame.value, key);
  if (frame.keys && encoded === undefined) return;
  if (frame.emitted) text.push(',');
  frame.emitted = true;
  if (frame.keys) text.push(JSON.stringify(key), ':');
  if (typeof encoded === 'object') return encoded;
  text.push(encoded ?? 'null');
}

/** Honor a field's own JSON projection before deciding if it needs a
 * container. The native encoder still owns all scalar escaping and rounding. */
function jsonFieldValue(
  parent: object,
  key: string,
): object | string | undefined {
  let value = (parent as Record<string, unknown>)[key];
  if (
    value &&
    typeof value === 'object' &&
    'toJSON' in value &&
    typeof value.toJSON === 'function'
  )
    value = value.toJSON(key);
  return value !== null && typeof value === 'object'
    ? value
    : JSON.stringify(value);
}
