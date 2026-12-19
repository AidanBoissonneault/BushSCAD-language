export type DecodedTemplateEscape = {
  value: string;
  length: number;
  valid: boolean;
};

const SIMPLE_ESCAPES: Readonly<Record<string, string>> = {
  '0': '\0',
  b: '\b',
  f: '\f',
  n: '\n',
  r: '\r',
  t: '\t',
  v: '\v',
};

/** The lexer needs the source width separately because cooked text can shrink or disappear. */
export function decodeTemplateEscape(
  source: string,
  start: number,
): DecodedTemplateEscape {
  const escaped = source[start + 1] ?? '';
  if (escaped === '\n') return { value: '', length: 2, valid: true };
  if (escaped === '\r') {
    return {
      value: '',
      length: source[start + 2] === '\n' ? 3 : 2,
      valid: true,
    };
  }
  const simple = SIMPLE_ESCAPES[escaped];
  if (simple !== undefined) {
    const decimalAfterZero =
      escaped === '0' && /[0-9]/.test(source[start + 2] ?? '');
    return { value: simple, length: 2, valid: !decimalAfterZero };
  }
  if (escaped === 'x') return decodeFixedHex(source, start, 2);
  if (escaped === 'u') {
    if (source[start + 2] === '{') return decodeCodePoint(source, start);
    return decodeFixedHex(source, start, 4);
  }
  return {
    value: escaped,
    length: escaped ? 2 : 1,
    valid: !/[1-9]/.test(escaped),
  };
}

/** On malformed input leave the digits for the next template text span. */
function decodeFixedHex(
  source: string,
  start: number,
  digits: 2 | 4,
): DecodedTemplateEscape {
  const raw = source.slice(start + 2, start + 2 + digits);
  if (raw.length !== digits || !/^[0-9a-fA-F]+$/.test(raw)) {
    return { value: source[start + 1] ?? '', length: 2, valid: false };
  }
  return {
    value: String.fromCodePoint(Number.parseInt(raw, 16)),
    length: digits + 2,
    valid: true,
  };
}

/** Reject out-of-range values before fromCodePoint can throw during editing. */
function decodeCodePoint(source: string, start: number): DecodedTemplateEscape {
  const close = source.indexOf('}', start + 3);
  const raw = close < 0 ? '' : source.slice(start + 3, close);
  const value = Number.parseInt(raw, 16);
  if (!/^[0-9a-fA-F]+$/.test(raw) || value > 0x10ffff) {
    return { value: 'u', length: 2, valid: false };
  }
  return {
    value: String.fromCodePoint(value),
    length: close - start + 1,
    valid: true,
  };
}
