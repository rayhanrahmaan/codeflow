/**
 * Splits a C printf/scanf format string into text and conversions.
 *
 * Grammar (a small hand-written scanner, no regular expressions):
 *   format      → ( text | "%%" | conversion )*
 *   conversion  → "%" flags width? ( "." precision )? specifier
 *   flags       → ( "-" | "0" )*
 *   width       → digit+
 *   precision   → digit+
 *   specifier   → "d" | "i" | "f" | "lf" | "c" | "s"
 *
 * `%%` is the text "%". Any other specifier (%x, %u, %e, %ld, %p ...) is a
 * real C conversion that this compiler does not support.
 */
import type { FormatConversion, FormatSpecifier } from "../ast/astTypes";
export { conversionText } from "../ast/astTypes";
import { isDigit } from "../lexer/characters";

/** One piece of a format string: plain text, or a conversion. */
export type FormatPiece =
  { kind: "text"; text: string } | { kind: "conversion"; conversion: FormatConversion };

/** The result of `parseFormat`: the pieces, or why the format is invalid. */
export type FormatParse =
  { ok: true; pieces: FormatPiece[] } | { ok: false; message: string; unsupported: boolean };

/** The supported specifiers, longest first so "lf" wins over a lone "l". */
const SPECIFIERS: readonly FormatSpecifier[] = ["lf", "d", "i", "f", "c", "s"];

/** Parses the DECODED text of a format string (escapes already replaced). */
export function parseFormat(format: string): FormatParse {
  const pieces: FormatPiece[] = [];
  let text = "";
  let index = 0;
  while (index < format.length) {
    const ch = format.charAt(index);
    if (ch !== "%") {
      text += ch;
      index++;
      continue;
    }
    if (format.charAt(index + 1) === "%") {
      text += "%";
      index += 2;
      continue;
    }
    const scanned = scanConversion(format, index + 1);
    if (!scanned.ok) return scanned;
    if (text !== "") pieces.push({ kind: "text", text });
    text = "";
    pieces.push({ kind: "conversion", conversion: scanned.conversion });
    index = scanned.end;
  }
  if (text !== "") pieces.push({ kind: "text", text });
  return { ok: true, pieces };
}

/** Scans one conversion after its '%' (at `start`). */
function scanConversion(
  format: string,
  start: number,
): { ok: true; conversion: FormatConversion; end: number } | Extract<FormatParse, { ok: false }> {
  let index = start;
  let flags = "";
  while (format.charAt(index) === "-" || format.charAt(index) === "0") {
    flags += format.charAt(index++);
  }
  const width = scanNumber(format, index);
  index = width.end;
  let precision: number | null = null;
  if (format.charAt(index) === ".") {
    const digits = scanNumber(format, index + 1);
    precision = digits.value ?? 0;
    index = digits.end;
  }
  const specifier = SPECIFIERS.find((letters) => format.startsWith(letters, index));
  if (specifier === undefined) {
    return unknownConversion(format, start - 1, index);
  }
  const conversion = { specifier, flags, width: width.value, precision };
  return { ok: true, conversion, end: index + specifier.length };
}

/** A run of digits at `start` (value null if there is none). */
function scanNumber(format: string, start: number): { value: number | null; end: number } {
  let end = start;
  while (isDigit(format.charAt(end))) end++;
  const value = end === start ? null : Number(format.slice(start, end));
  return { value, end };
}

/** The error for a '%' that is not followed by a supported conversion. */
function unknownConversion(
  format: string,
  percent: number,
  letterIndex: number,
): Extract<FormatParse, { ok: false }> {
  if (letterIndex >= format.length) {
    return {
      ok: false,
      message: "The format string ends with an incomplete conversion '%'",
      unsupported: false,
    };
  }
  const end = format.charAt(letterIndex) === "l" ? letterIndex + 2 : letterIndex + 1;
  const written = format.slice(percent, Math.min(end, format.length));
  return { ok: false, message: `The conversion '${written}'`, unsupported: true };
}
