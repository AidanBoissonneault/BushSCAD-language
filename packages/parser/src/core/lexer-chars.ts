/** ASCII ranges keep token boundaries independent of locale. */
export function isDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}

export function isLowerAlpha(ch: string): boolean {
  return ch >= 'a' && ch <= 'z';
}

export function isHexDigit(ch: string): boolean {
  return isDigit(ch) || (ch >= 'a' && ch <= 'f') || (ch >= 'A' && ch <= 'F');
}

export function isNumberStart(ch: string, next: string): boolean {
  return isDigit(ch) || (ch === '.' && isDigit(next));
}

export function isIdentifierStart(ch: string): boolean {
  return isLowerAlpha(ch) || (ch >= 'A' && ch <= 'Z') || ch === '_';
}

export function isIdentifierChar(ch: string): boolean {
  return isIdentifierStart(ch) || isDigit(ch);
}

/** Unicode spaces must remain visible to unknown-token diagnostics. */
export function isWhitespace(ch: string): boolean {
  return ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n';
}
