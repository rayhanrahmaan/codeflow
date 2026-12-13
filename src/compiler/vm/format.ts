/**
 * Formats values for C's printf conversions in the VM.
 *
 *   %d %i    the integer value (a char prints its code, a bool 0 or 1);
 *            a precision gives a minimum number of digits (%.3d -> 007)
 *   %f %lf   fixed-point with `precision` decimals (default 6): 2.5 -> 2.500000
 *            infinity and NaN print as inf, -inf and nan, as in C
 *   %c       the character with that code
 *   %s       the text (only string literals reach the VM, folded into the format)
 *
 * Width pads on the left with spaces; flag "-" pads on the right; flag "0"
 * pads numbers with zeros after the sign.
 *
 * Rounding: %f uses JavaScript's toFixed, which matches C except for exact
 * binary ties (e.g. 0.125 with %.2f prints 0.13; most C libraries print 0.12).
 */
import type { FormatConversion } from "../ast/astTypes";
import { isDigit } from "../lexer/characters";
import { formatValue, toNumber, type ScalarValue } from "./values";

/** The text printf prints for `value` with `conversion` (null: the default format). */
export function formatConverted(value: ScalarValue, conversion: FormatConversion | null): string {
  if (conversion === null) return formatValue(value);
  const body = conversionBody(value, conversion);
  return pad(body, conversion);
}

/** The value as the conversion writes it, before padding to the width. */
function conversionBody(value: ScalarValue, conversion: FormatConversion): string {
  const number = toNumber(value);
  switch (conversion.specifier) {
    case "d":
    case "i":
      return formatInteger(Math.trunc(number), conversion.precision);
    case "f":
    case "lf":
      return formatFixed(number, conversion.precision ?? 6);
    case "c":
      return String.fromCharCode(number);
    case "s":
      return formatValue(value);
  }
}

/** An integer with at least `digits` digits (C's precision for %d). */
function formatInteger(value: number, digits: number | null): string {
  const text = String(Math.abs(value)).padStart(digits ?? 1, "0");
  return value < 0 ? `-${text}` : text;
}

/** Fixed-point with C's names for infinity and NaN. */
function formatFixed(value: number, decimals: number): string {
  if (Number.isNaN(value)) return "nan";
  if (!Number.isFinite(value)) return value > 0 ? "inf" : "-inf";
  return value.toFixed(decimals);
}

/** Pads `body` to the conversion's width. */
function pad(body: string, conversion: FormatConversion): string {
  const width = conversion.width ?? 0;
  if (body.length >= width) return body;
  if (conversion.flags.includes("-")) return body.padEnd(width);
  const numeric = conversion.specifier !== "c" && conversion.specifier !== "s";
  if (conversion.flags.includes("0") && numeric && isDigit(body.charAt(body.length - 1))) {
    const sign = body.startsWith("-") ? "-" : "";
    return sign + body.slice(sign.length).padStart(width - sign.length, "0");
  }
  return body.padStart(width);
}
