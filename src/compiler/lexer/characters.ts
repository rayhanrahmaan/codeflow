/**
 * Character classes used by the lexer's DFA. Written as plain comparisons
 * (no regular expressions) so each test is easy to read and explain.
 */

/** `[0-9]` */
export function isDigit(ch: string): boolean {
  return ch >= "0" && ch <= "9";
}

/** `[A-Za-z_]`: characters that may START an identifier. */
export function isIdentifierStart(ch: string): boolean {
  return (ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_";
}

/** `[A-Za-z0-9_]`: characters that may CONTINUE an identifier. */
export function isIdentifierPart(ch: string): boolean {
  return isIdentifierStart(ch) || isDigit(ch);
}

/**
 * Shows a character in an error message: printable ASCII as `'@'`, anything
 * else (control characters, non-ASCII) also with its code point, e.g.
 * `'é' (U+00E9)`, so invisible characters are still identifiable.
 */
export function describeCharacter(text: string): string {
  const codePoint = text.codePointAt(0) ?? 0;
  const isPrintableAscii = codePoint >= 0x20 && codePoint <= 0x7e;
  if (isPrintableAscii) {
    return `'${text}'`;
  }
  const hex = codePoint.toString(16).toUpperCase().padStart(4, "0");
  const visible = codePoint < 0x20 || codePoint === 0x7f ? "" : `'${text}' `;
  return `${visible}(U+${hex})`;
}
