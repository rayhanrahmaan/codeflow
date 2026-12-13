/**
 * Recursive-descent functions for C's input/output statements and
 * preprocessor lines:
 *
 *   directive       → "#include" ( "<" header ">" | '"' header '"' )
 *   printfStatement → "printf" "(" STRING ( "," argument )* ")" ";"
 *   argument        → expression | STRING          (a STRING only for %s)
 *   scanfStatement  → "scanf" "(" STRING ( "," "&" target )* ")" ";"
 *   target          → IDENTIFIER ( "[" expression "]" )?
 *
 * The format string is split into text and conversions (formatString.ts) and
 * paired with the arguments here, so the AST holds what is printed in order:
 * printf("x=%d\n", x) becomes Output [text "x=", value x (%d), text "\n"].
 * A `%s` argument must be a string literal; it is folded into the text.
 */
import type {
  AssignTarget,
  FormatConversion,
  ExpressionNode,
  IncludeNode,
  InputNode,
  InputTargetNode,
  OutputItem,
  OutputNode,
  StringLiteralNode,
} from "../ast/astTypes";
import {
  SYN_MALFORMED_ARRAY,
  SYN_MALFORMED_DIRECTIVE,
  SYN_MALFORMED_IO,
  SYN_MISSING_PAREN,
  SYN_MISSING_SEMICOLON,
} from "../diagnostics/errorCodes";
import { stringLiteralValue } from "../lexer/characters";
import type { Token } from "../lexer/tokenTypes";
import { parseExpression } from "./expressionParser";
import { conversionText, parseFormat, type FormatPiece } from "./formatString";
import { describeToken, type ParserState } from "./parserState";

/** The names of C's input/output functions, which are parsed as statements. */
export const C_IO_FUNCTIONS: readonly string[] = ["printf", "scanf"];

// -----------------------------------------------------------------------------
// #include
// -----------------------------------------------------------------------------

/**
 * directive → "#include" ( "<" header ">" | '"' header '"' )
 * The lexer gives the whole line as one DIRECTIVE token; this checks it.
 * Only the headers of LanguageRules.allowedHeaders are accepted (UNS001).
 */
export function parseDirective(state: ParserState): IncludeNode {
  return state.traced("directive", () => {
    const token = state.advance();
    const text = token.lexeme.slice(1).trim();
    if (!text.startsWith("include")) {
      const word = text.split(" ")[0];
      const hint = `only #include is, but found #${word}`;
      throw state.unsupported("Preprocessor directives other than #include", "are", hint, token);
    }
    const header = includedHeader(text.slice("include".length).trim());
    const allowed = state.rules.allowedHeaders;
    if (header === null) {
      const message = `Malformed #include: write it as #include <${allowed[0]}>`;
      throw state.errorAtToken(token, SYN_MALFORMED_DIRECTIVE, message);
    }
    if (!allowed.includes(header)) {
      const list = allowed.map((name) => `<${name}>`).join(" and ");
      const hint = `only ${list} can be included`;
      throw state.unsupported(`The header <${header}>`, "is", hint, token);
    }
    return { kind: "Include", header, line: token.line, column: token.column };
  });
}

/** The header of `<name>` or `"name"`, or null if `rest` has another form. */
function includedHeader(rest: string): string | null {
  const open = rest.charAt(0);
  const close = open === "<" ? ">" : open === '"' ? '"' : null;
  if (close === null || rest.length < 3 || !rest.endsWith(close)) return null;
  const name = rest.slice(1, -1).trim();
  return name === "" || name.includes(close) ? null : name;
}

// -----------------------------------------------------------------------------
// printf
// -----------------------------------------------------------------------------

/** printfStatement → "printf" "(" STRING ( "," argument )* ")" ";" */
export function parsePrintfStatement(state: ParserState): OutputNode {
  return state.traced("printfStatement", () => {
    const printfToken = state.advance();
    state.expect("LPAREN", SYN_MISSING_PAREN, "after 'printf'");
    const formatToken = expectFormat(state, "printf");
    const args: (ExpressionNode | StringLiteralNode)[] = [];
    while (state.match("COMMA")) {
      args.push(
        state.check("STRING_LITERAL") ? stringNode(state.advance()) : parseExpression(state),
      );
    }
    state.expect("RPAREN", SYN_MISSING_PAREN, "to close the printf call");
    state.expectSemicolon(SYN_MISSING_SEMICOLON, "after printf");
    const pieces = formatPieces(state, formatToken);
    const items = pairOutput(state, printfToken, formatToken, pieces, args);
    return {
      kind: "Output",
      form: "printf",
      items,
      endls: [],
      line: printfToken.line,
      column: printfToken.column,
    };
  });
}

/** The format string, which must be the first argument (SYN011 otherwise). */
function expectFormat(state: ParserState, callee: string): Token {
  if (!state.check("STRING_LITERAL")) {
    throw state.errorAtCurrent(
      SYN_MALFORMED_IO,
      `The first argument of ${callee} must be a format string in double quotes but found ${describeToken(state.peek())}`,
    );
  }
  return state.advance();
}

/** Splits a format string token; UNS001 / SYN011 (reported, not thrown) if it is invalid. */
function formatPieces(state: ParserState, formatToken: Token): FormatPiece[] {
  const parsed = parseFormat(stringLiteralValue(formatToken.lexeme));
  if (parsed.ok) return parsed.pieces;
  if (parsed.unsupported) {
    state.unsupported(parsed.message, "is", "use %d, %i, %f, %lf, %c, %s or %%", formatToken);
  } else {
    state.errorAtToken(formatToken, SYN_MALFORMED_IO, parsed.message);
  }
  return [];
}

/**
 * Pairs the conversions of the format with the arguments, in order.
 * Problems are reported without throwing, because the whole statement
 * (including its ';') has already been read.
 */
function pairOutput(
  state: ParserState,
  printfToken: Token,
  formatToken: Token,
  pieces: readonly FormatPiece[],
  args: readonly (ExpressionNode | StringLiteralNode)[],
): OutputItem[] {
  checkArgumentCount(state, printfToken, "printf", pieces, args.length);
  const items: OutputItem[] = [];
  let argIndex = 0;
  for (const piece of pieces) {
    if (piece.kind === "text") {
      appendText(items, piece.text, formatToken);
      continue;
    }
    const arg = args[argIndex++];
    if (arg === undefined) break;
    const item = outputItem(state, piece.conversion, arg, argIndex);
    if (item?.kind === "StringLiteral") {
      appendText(items, item.value, arg);
    } else if (item !== null) {
      items.push(item);
    }
  }
  return items;
}

/** The output item for one conversion and its argument, or null after an error. */
function outputItem(
  state: ParserState,
  conversion: FormatConversion,
  arg: ExpressionNode | StringLiteralNode,
  position: number,
): OutputItem | null {
  const written = conversionText(conversion);
  if (conversion.specifier === "s") {
    if (arg.kind === "StringLiteral") {
      return { ...arg, value: padText(arg.value, conversion) };
    }
    state.unsupported("String variables", "are", "%s can only print a string literal", arg);
    return null;
  }
  if (arg.kind === "StringLiteral") {
    const message = `Argument ${position} of printf is a string literal, so its conversion must be %s, not ${written}`;
    state.report(SYN_MALFORMED_IO, message, arg.line, arg.column);
    return null;
  }
  return { kind: "OutputValue", value: arg, conversion, line: arg.line, column: arg.column };
}

/** `%5s` / `%-5s` / `%.2s` applied to a string literal. */
function padText(text: string, conversion: FormatConversion): string {
  const cut = conversion.precision === null ? text : text.slice(0, conversion.precision);
  const width = conversion.width ?? 0;
  return conversion.flags.includes("-") ? cut.padEnd(width) : cut.padStart(width);
}

/** Adds text to the items, joining it to a text item just before it. */
function appendText(items: OutputItem[], text: string, at: { line: number; column: number }): void {
  const last = items[items.length - 1];
  if (last?.kind === "StringLiteral") {
    items[items.length - 1] = { ...last, value: last.value + text };
    return;
  }
  items.push({ kind: "StringLiteral", value: text, line: at.line, column: at.column });
}

/** A string literal token as a node (its escapes replaced). */
function stringNode(token: Token): StringLiteralNode {
  const value = stringLiteralValue(token.lexeme);
  return { kind: "StringLiteral", value, line: token.line, column: token.column };
}

/** SYN011 if the number of conversions and arguments differ. */
function checkArgumentCount(
  state: ParserState,
  callToken: Token,
  callee: string,
  pieces: readonly FormatPiece[],
  argCount: number,
): void {
  const conversions = pieces.filter((piece) => piece.kind === "conversion").length;
  if (conversions !== argCount) {
    const message = `The format of ${callee} has ${conversions} conversion(s) but ${argCount} argument(s) follow it`;
    state.report(SYN_MALFORMED_IO, message, callToken.line, callToken.column);
  }
}

// -----------------------------------------------------------------------------
// scanf
// -----------------------------------------------------------------------------

/** scanfStatement → "scanf" "(" STRING ( "," "&" target )* ")" ";" */
export function parseScanfStatement(state: ParserState): InputNode {
  return state.traced("scanfStatement", () => {
    const scanfToken = state.advance();
    state.expect("LPAREN", SYN_MISSING_PAREN, "after 'scanf'");
    const formatToken = expectFormat(state, "scanf");
    const targets: AssignTarget[] = [];
    while (state.match("COMMA")) {
      targets.push(parseScanfTarget(state));
    }
    state.expect("RPAREN", SYN_MISSING_PAREN, "to close the scanf call");
    state.expectSemicolon(SYN_MISSING_SEMICOLON, "after scanf");
    const conversions = scanfConversions(state, formatToken);
    if (conversions !== null) {
      checkArgumentCount(state, scanfToken, "scanf", conversions, targets.length);
    }
    return {
      kind: "Input",
      form: "scanf",
      targets: pairInput(conversions ?? [], targets),
      line: scanfToken.line,
      column: scanfToken.column,
    };
  });
}

/** "&" target: the address of a variable or of one array element. */
function parseScanfTarget(state: ParserState): AssignTarget {
  if (!state.match("AMPERSAND")) {
    throw state.errorAtCurrent(
      SYN_MALFORMED_IO,
      `scanf needs the address of a variable: write &x, but found ${describeToken(state.peek())}`,
    );
  }
  const name = state.expect("IDENTIFIER", SYN_MALFORMED_IO, "after '&' in scanf");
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

/**
 * The conversions of a scanf format. Only conversions (%d %i %f %lf %c) and
 * spaces are allowed; text, %s, widths and flags are reported as UNS001
 * (not thrown) and give null, so no follow-up errors are reported.
 */
function scanfConversions(state: ParserState, formatToken: Token): FormatPiece[] | null {
  const pieces = formatPieces(state, formatToken);
  for (const piece of pieces) {
    const problem = scanfProblem(piece);
    if (problem !== null) {
      state.unsupported(problem[0], problem[1], problem[2], formatToken);
      return null;
    }
  }
  return pieces.filter((piece) => piece.kind === "conversion");
}

/** Why a scanf format piece is not supported, or null if it is fine. */
function scanfProblem(piece: FormatPiece): [string, "is" | "are", string] | null {
  if (piece.kind === "text") {
    return piece.text.trim() === ""
      ? null
      : [
          "Text other than spaces in a scanf format",
          "is",
          'write only conversions such as "%d %d"',
        ];
  }
  const { conversion } = piece;
  if (conversion.specifier === "s") {
    return ["Reading strings with %s", "is", "string variables do not exist in this subset"];
  }
  if (conversion.flags !== "" || conversion.width !== null || conversion.precision !== null) {
    return ["Widths and flags in scanf conversions", "are", "write a plain %d, %f, %lf or %c"];
  }
  return null;
}

/** InputTarget nodes: target i is read with conversion i. */
function pairInput(
  pieces: readonly FormatPiece[],
  targets: readonly AssignTarget[],
): InputTargetNode[] {
  return targets.map((target, index) => {
    const piece = pieces[index];
    const conversion = piece?.kind === "conversion" ? piece.conversion : null;
    return { kind: "InputTarget", target, conversion, line: target.line, column: target.column };
  });
}
