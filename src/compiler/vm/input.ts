/**
 * The program's standard input: a string of values separated by whitespace
 * (spaces, tabs, newlines), read one value per `read` instruction, like
 * scanf("%d"), cin >> x and Scanner.nextInt().
 *
 *   int          optional sign, then digits: 42, -7
 *   float/double optional sign, digits, optional '.' and digits: 3, -2.5
 *   bool         true / false (also 1 / 0)
 *   char         the next character that is not whitespace
 *
 * A missing or malformed value is a runtime error (VmFault).
 */
import type { TypeName } from "../ast/astTypes";
import { isDigit } from "../lexer/characters";
import { VmFault } from "./operations";
import { convertTo, intValue, type ScalarValue } from "./values";

/** True for the characters that separate input values. */
function isSpace(ch: string): boolean {
  return ch === " " || ch === "\t" || ch === "\n" || ch === "\r";
}

/** `[+-]? digits` */
function isIntegerText(text: string): boolean {
  const body = text.startsWith("-") || text.startsWith("+") ? text.slice(1) : text;
  return body.length > 0 && [...body].every(isDigit);
}

/** `[+-]? digits ( "." digits )?`  (also accepts "5." and ".5") */
function isDecimalText(text: string): boolean {
  const body = text.startsWith("-") || text.startsWith("+") ? text.slice(1) : text;
  const parts = body.split(".");
  const digits = parts.join("");
  return parts.length <= 2 && digits.length > 0 && [...digits].every(isDigit);
}

export class InputReader {
  private readonly text: string;
  private position = 0;

  constructor(text: string) {
    this.text = text;
  }

  /** Reads one value of `type` for variable `name` (used in error messages). */
  read(type: TypeName, name: string): ScalarValue {
    this.skipSpaces();
    if (this.position >= this.text.length) {
      throw new VmFault(`Input ended: no ${type} value left to read into '${name}'`);
    }
    if (type === "char") {
      return { kind: "char", value: this.text.charCodeAt(this.position++) };
    }
    const word = this.nextWord();
    const value = parseInput(word, type);
    if (value === null) {
      throw new VmFault(
        `Invalid input '${word}': expected ${type === "int" ? "an" : "a"} ${type} value for '${name}'`,
      );
    }
    return value;
  }

  private skipSpaces(): void {
    while (this.position < this.text.length && isSpace(this.text.charAt(this.position))) {
      this.position++;
    }
  }

  private nextWord(): string {
    const start = this.position;
    while (this.position < this.text.length && !isSpace(this.text.charAt(this.position))) {
      this.position++;
    }
    return this.text.slice(start, this.position);
  }
}

/** Parses one input word as `type`, or returns null if it does not fit. */
function parseInput(word: string, type: Exclude<TypeName, "char">): ScalarValue | null {
  switch (type) {
    case "int":
      return isIntegerText(word) ? intValue(Number(word)) : null;
    case "float":
    case "double":
      return isDecimalText(word) ? convertTo({ kind: "float", value: Number(word) }, type) : null;
    case "bool":
      if (word === "true" || word === "1") return { kind: "bool", value: true };
      if (word === "false" || word === "0") return { kind: "bool", value: false };
      return null;
  }
}
