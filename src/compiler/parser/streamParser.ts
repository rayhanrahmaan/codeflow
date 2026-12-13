/**
 * Recursive-descent functions for C++'s `using` line and stream statements:
 *
 *   usingDirective → "using" "namespace" "std" ";"
 *   coutStatement  → streamName ( "<<" outputItem )+ ";"
 *   cinStatement   → streamName ( ">>" target )+ ";"
 *   streamName     → ( "std" "::" )? ( "cout" | "cin" )
 *   outputItem     → STRING | endl | additive
 *   endl           → ( "std" "::" )? "endl"
 *   target         → IDENTIFIER ( "[" expression "]" )?
 *
 * An output item is an ADDITIVE expression, as in C++, where `<<` binds
 * tighter than comparisons: `cout << a + b` works, `cout << (a < b)` needs
 * the parentheses. `endl` is the text "\n". The statements produce the same
 * Output and Input nodes as C's printf and scanf, with no conversions (each
 * value is printed in C++'s default format, chosen by its type).
 */
import type {
  AssignTarget,
  EndlUse,
  InputNode,
  OutputItem,
  OutputNode,
  UsingNode,
} from "../ast/astTypes";
import {
  SYN_MALFORMED_ARRAY,
  SYN_MALFORMED_IO,
  SYN_MISSING_SEMICOLON,
} from "../diagnostics/errorCodes";
import { stringLiteralValue } from "../lexer/characters";
import type { Token } from "../lexer/tokenTypes";
import { parseAdditive, parseExpression } from "./expressionParser";
import { describeToken, type ParserState } from "./parserState";

/** The std names that the subset knows: the two streams and endl. */
export const STREAM_NAMES: readonly string[] = ["cout", "cin", "endl"];

/**
 * If the next tokens are a stream name (`cout`, `std::cout`, ...), returns
 * the bare name ("cout"), else null. Nothing is consumed.
 */
export function peekStdName(state: ParserState): { name: string; qualified: boolean } | null {
  if (state.peek().lexeme === "std" && state.peekAhead(1).type === "SCOPE") {
    return { name: state.peekAhead(2).lexeme, qualified: true };
  }
  return state.check("IDENTIFIER") ? { name: state.peek().lexeme, qualified: false } : null;
}

/** Consumes `std ::` if present. */
function skipStdPrefix(state: ParserState): void {
  if (state.peek().lexeme === "std" && state.peekAhead(1).type === "SCOPE") {
    state.advance();
    state.advance();
  }
}

/**
 * usingDirective → "using" "namespace" "std" ";"
 * Other forms (`using std::cout;`, another namespace) are UNS001.
 */
export function parseUsing(state: ParserState): UsingNode {
  return state.traced("usingDirective", () => {
    const usingToken = state.advance();
    if (state.peek().lexeme !== "namespace") {
      const hint = "write using namespace std; or the prefix std::";
      throw state.unsupported("using declarations of single names", "are", hint);
    }
    state.advance();
    const name = state.expect("IDENTIFIER", SYN_MALFORMED_IO, "after 'using namespace'");
    if (name.lexeme !== "std") {
      throw state.unsupported("Namespaces other than std", "are", "", name);
    }
    state.expectSemicolon(SYN_MISSING_SEMICOLON, "after 'using namespace std'");
    return {
      kind: "Using",
      namespace: name.lexeme,
      line: usingToken.line,
      column: usingToken.column,
    };
  });
}

/** coutStatement → streamName ( "<<" outputItem )+ ";" */
export function parseCoutStatement(state: ParserState): OutputNode {
  return state.traced("coutStatement", () => {
    const start = state.peek();
    const form = streamForm(state);
    const items: OutputItem[] = [];
    const endls: EndlUse[] = [];
    expectStreamOperator(state, "LSHIFT", form);
    do {
      items.push(parseOutputItem(state, endls));
    } while (state.match("LSHIFT"));
    state.expectSemicolon(SYN_MISSING_SEMICOLON, `after ${form} statement`);
    return { kind: "Output", form, items, endls, line: start.line, column: start.column };
  });
}

/** cinStatement → streamName ( ">>" target )+ ";" */
export function parseCinStatement(state: ParserState): InputNode {
  return state.traced("cinStatement", () => {
    const start = state.peek();
    const form = streamForm(state);
    const targets: AssignTarget[] = [];
    expectStreamOperator(state, "RSHIFT", form);
    do {
      targets.push(parseCinTarget(state));
    } while (state.match("RSHIFT"));
    state.expectSemicolon(SYN_MISSING_SEMICOLON, `after ${form} statement`);
    return {
      kind: "Input",
      form,
      targets: targets.map((target) => ({
        kind: "InputTarget",
        target,
        conversion: null,
        line: target.line,
        column: target.column,
      })),
      line: start.line,
      column: start.column,
    };
  });
}

/** Consumes the stream name and returns how it was written: "cout" or "std::cout". */
function streamForm(state: ParserState): string {
  const qualified = state.peek().lexeme === "std";
  skipStdPrefix(state);
  const name = state.advance().lexeme;
  return qualified ? `std::${name}` : name;
}

/** The first `<<` (cout) or `>>` (cin); SYN011 if it is missing or the wrong one. */
function expectStreamOperator(state: ParserState, type: "LSHIFT" | "RSHIFT", form: string): void {
  if (state.match(type)) return;
  const operator = type === "LSHIFT" ? "<<" : ">>";
  throw state.errorAtCurrent(
    SYN_MALFORMED_IO,
    `Expected '${operator}' after ${form} but found ${describeToken(state.peek())}`,
  );
}

/** outputItem → STRING | endl | additive   (each endl is also added to `endls`) */
function parseOutputItem(state: ParserState, endls: EndlUse[]): OutputItem {
  const token = state.peek();
  if (state.match("STRING_LITERAL")) {
    return textItem(stringLiteralValue(token.lexeme), token);
  }
  const std = peekStdName(state);
  if (std?.name === "endl") {
    skipStdPrefix(state);
    state.advance();
    const form = std.qualified ? "std::endl" : "endl";
    endls.push({ form, line: token.line, column: token.column });
    return textItem("\n", token);
  }
  const value = parseAdditive(state);
  return { kind: "OutputValue", value, conversion: null, line: value.line, column: value.column };
}

function textItem(value: string, at: Token): OutputItem {
  return { kind: "StringLiteral", value, line: at.line, column: at.column };
}

/** target → IDENTIFIER ( "[" expression "]" )?   (what `cin >>` reads into) */
function parseCinTarget(state: ParserState): AssignTarget {
  if (!state.check("IDENTIFIER")) {
    throw state.errorAtCurrent(
      SYN_MALFORMED_IO,
      `cin >> needs a variable or an array element but found ${describeToken(state.peek())}`,
    );
  }
  const name = state.advance();
  const array = {
    kind: "Identifier" as const,
    name: name.lexeme,
    line: name.line,
    column: name.column,
  };
  if (!state.match("LBRACKET")) {
    return array;
  }
  const index = parseExpression(state);
  state.expect("RBRACKET", SYN_MALFORMED_ARRAY, `to close the index of array '${name.lexeme}'`);
  return { kind: "Index", array, index, line: name.line, column: name.column };
}
