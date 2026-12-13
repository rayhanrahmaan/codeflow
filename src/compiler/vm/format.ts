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
 * A value without a conversion (C++ `cout << x`) uses the default format of
 * its type, like cout: int as digits, char as the character, bool as 1 or
 * 0, and float/double like C's %g (6 significant digits, trailing zeros
 * removed): 2.5 -> 2.5, 3.0 -> 3, 1/3.0 -> 0.333333, 1e7 -> 1e+07.
 * Java's System.out prints like String.valueOf: a bool as true/false, a
 * char as the character, and a double like Double.toString (the shortest
 * digits that identify the value, always with a '.'): 3.0, 2.5,
 * 0.3333333333333333, 1.0E7, 1.0E-4, Infinity, NaN.
 *
 * Width pads on the left with spaces; flag "-" pads on the right; flag "0"
 * pads numbers with zeros after the sign.
 *
 * Rounding: %f uses JavaScript's toFixed, which matches C except for exact
 * binary ties (e.g. 0.125 with %.2f prints 0.13; most C libraries print 0.12).
 */
import type { FormatConversion } from "../ast/astTypes";
import type { OutputStyle } from "../codegen/tacTypes";
import { isDigit } from "../lexer/characters";
import { formatValue, toNumber, type ScalarValue } from "./values";

/** The text printed for `value` with `conversion` (null: the default format of `style`). */
export function formatConverted(
  value: ScalarValue,
  conversion: FormatConversion | null,
  style: OutputStyle = "c",
): string {
  if (conversion === null) return defaultFormat(value, style);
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

/** The text of a value printed without a conversion, in the style of `style`. */
function defaultFormat(value: ScalarValue, style: OutputStyle): string {
  switch (style) {
    case "cpp":
      return formatCout(value);
    case "java":
      return formatJava(value);
    case "c":
      return formatValue(value);
  }
}

/** How `System.out.print(value)` prints a value (Java). */
export function formatJava(value: ScalarValue): string {
  switch (value.kind) {
    case "int":
      return String(value.value);
    case "char":
      return String.fromCharCode(value.value);
    case "bool":
      return String(value.value);
    case "float":
      return formatJavaDouble(value.value);
  }
}

/**
 * Java's Double.toString: plain decimal for 0.001 <= |v| < 10^7, otherwise
 * computerized scientific notation (1.0E7). Both use the shortest digits
 * that identify the value (as JavaScript does), and always show a '.'.
 */
export function formatJavaDouble(value: number): string {
  if (Number.isNaN(value)) return "NaN";
  if (!Number.isFinite(value)) return value > 0 ? "Infinity" : "-Infinity";
  if (value === 0) return Object.is(value, -0) ? "-0.0" : "0.0";
  const size = Math.abs(value);
  if (size >= 1e-3 && size < 1e7) {
    const text = String(value);
    return text.includes(".") ? text : `${text}.0`;
  }
  const [mantissa, exponent] = value.toExponential().split("e");
  const digits = mantissa.includes(".") ? mantissa : `${mantissa}.0`;
  return `${digits}E${exponent.replace("+", "")}`;
}

/** How `cout << value` prints a value (no manipulators). */
export function formatCout(value: ScalarValue): string {
  switch (value.kind) {
    case "int":
      return String(value.value);
    case "char":
      return String.fromCharCode(value.value);
    case "bool":
      return value.value ? "1" : "0";
    case "float":
      return formatGeneral(value.value, 6);
  }
}

/**
 * C's %g with `precision` significant digits: fixed-point if the exponent
 * is between -5 and precision-1, otherwise exponential (1e+07); trailing
 * zeros and a trailing '.' are removed.
 */
export function formatGeneral(value: number, precision: number): string {
  if (Number.isNaN(value)) return "nan";
  if (!Number.isFinite(value)) return value > 0 ? "inf" : "-inf";
  if (value === 0) return Object.is(value, -0) ? "-0" : "0";
  const [mantissa, exponentText] = value.toExponential(precision - 1).split("e");
  const exponent = Number(exponentText);
  if (exponent < -4 || exponent >= precision) {
    const sign = exponent < 0 ? "-" : "+";
    const digits = String(Math.abs(exponent)).padStart(2, "0");
    return `${stripZeros(mantissa)}e${sign}${digits}`;
  }
  return stripZeros(value.toFixed(precision - 1 - exponent));
}

/** "2.500" -> "2.5", "3.000" -> "3", "120" -> "120". */
function stripZeros(text: string): string {
  if (!text.includes(".")) return text;
  let end = text.length;
  while (text.charAt(end - 1) === "0") end--;
  if (text.charAt(end - 1) === ".") end--;
  return text.slice(0, end);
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
