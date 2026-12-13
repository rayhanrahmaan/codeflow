/**
 * Type rules of C's printf and scanf conversions (SEM018).
 *
 *   conversion   printf accepts            scanf reads into
 *   %d %i        int, char, bool           int
 *   %f           float, double             float
 *   %lf          float, double             double
 *   %c           char, int                 char
 *
 * printf receives VALUES, and C promotes char and bool to int and float to
 * double, so printf is lenient. scanf receives ADDRESSES and writes through
 * them, so the variable's type must match the conversion exactly.
 * (%s never reaches this check: the parser only allows it for a string literal.)
 */
import { conversionText, type FormatConversion, type FormatSpecifier } from "../ast/astTypes";
import type { ExpressionType } from "./typeRules";

/** Which function the conversion belongs to. */
export type FormatUse = "printf" | "scanf";

/** True if `use` with `specifier` accepts an argument of `type`. */
export function formatAccepts(
  use: FormatUse,
  specifier: FormatSpecifier,
  type: ExpressionType,
): boolean {
  return use === "printf" ? printfAccepts(specifier, type) : type === SCANF_TYPES[specifier];
}

function printfAccepts(specifier: FormatSpecifier, type: ExpressionType): boolean {
  switch (specifier) {
    case "d":
    case "i":
      return type === "int" || type === "char" || type === "bool";
    case "f":
    case "lf":
      return type === "float" || type === "double";
    case "c":
      return type === "char" || type === "int";
    case "s":
      return false;
  }
}

/** The one type each scanf conversion reads into. */
const SCANF_TYPES: Record<FormatSpecifier, ExpressionType | null> = {
  d: "int",
  i: "int",
  f: "float",
  lf: "double",
  c: "char",
  s: null,
};

/** What a conversion expects, for messages, e.g. "%d expects an int". */
export function formatExpectation(use: FormatUse, conversion: FormatConversion): string {
  const written = conversionText(conversion);
  if (use === "scanf") {
    const type = SCANF_TYPES[conversion.specifier];
    return `${written} reads into ${type === "int" ? "an" : "a"} ${type ?? "string"} variable`;
  }
  switch (conversion.specifier) {
    case "f":
    case "lf":
      return `${written} expects a float or double`;
    case "c":
      return `${written} expects a char`;
    default:
      return `${written} expects an int`;
  }
}
