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

/** Escape letters allowed after a backslash in a character or string literal: \n \t \r \0 \\ \' \" */
const ESCAPES: ReadonlyMap<string, number> = new Map([
  ["n", 10],
  ["t", 9],
  ["r", 13],
  ["0", 0],
  ["\\", 92],
  ["'", 39],
  ['"', 34],
]);

/** True if `letter` may follow a backslash in a character literal. */
export function isValidEscape(letter: string): boolean {
  return ESCAPES.has(letter);
}

/**
 * The character code of a VALID character literal, e.g. `'a'` -> 97,
 * `'\n'` -> 10. `raw` includes the quotes (it is the token's lexeme).
 */
export function charLiteralValue(raw: string): number {
  const body = raw.slice(1, -1);
  if (body.startsWith("\\")) {
    return ESCAPES.get(body.charAt(1)) ?? 0;
  }
  return body.charCodeAt(0);
}

/**
 * The text of a VALID string literal with its escapes replaced, e.g.
 * `"a\tb\n"` -> a, tab, b, newline. `raw` includes the quotes.
 */
export function stringLiteralValue(raw: string): string {
  const body = raw.slice(1, -1);
  let text = "";
  for (let index = 0; index < body.length; index++) {
    const ch = body.charAt(index);
    if (ch === "\\") {
      index++;
      text += String.fromCharCode(ESCAPES.get(body.charAt(index)) ?? 0);
    } else {
      text += ch;
    }
  }
  return text;
}
