/**
 * Recursive-descent functions for Java's program form and its input/output:
 *
 *   program      → importDecl* classDecl EOF
 *   importDecl   → IMPORT "java" "." "util" "." ( "Scanner" | "*" ) ";"
 *   classDecl    → "public"? "class" "Main" "{" method* "}"
 *   method       → modifier* ( type | "void" ) IDENTIFIER "(" params? ")" block
 *   modifier     → "public" | "private" | "protected" | "static" | "final"
 *   printStmt    → "System" "." "out" "." ( "println" | "print" ) "(" printArg? ")" ";"
 *   printArg     → term ( ( "+" | "-" ) term )*      (when the argument holds a string)
 *   term         → STRING | multiplicative
 *   scannerDecl  → "Scanner" IDENTIFIER "=" "new" "Scanner" "(" "System" "." "in" ")" ";"
 *   finalDecl    → "final" declaration
 *
 * Every method must be `static` (there are no objects). `main` must be
 * `public static void main(String[] args)`; that is the only place where
 * `String` is allowed.
 *
 * A println argument that contains a string literal is split the way Java
 * evaluates `+` from left to right: the terms before the first string are
 * added as numbers, every term after it is turned into text on its own.
 * So `"x=" + a + b` prints a and b one after the other, while
 * `a + b + "!"` prints their sum.
 */
import type {
  ClassDeclNode,
  DeclListNode,
  ExpressionNode,
  FunctionDeclNode,
  ImportNode,
  OutputItem,
  OutputNode,
  ScannerDeclNode,
  StatementNode,
  StringLiteralNode,
  VarDeclNode,
  ArrayDeclNode,
} from "../ast/astTypes";
import {
  SYN_MALFORMED_CLASS,
  SYN_MALFORMED_DECLARATION_OR_ASSIGNMENT,
  SYN_MALFORMED_IO,
  SYN_MISSING_BRACE,
  SYN_MISSING_PAREN,
  SYN_MISSING_SEMICOLON,
} from "../diagnostics/errorCodes";
import { stringLiteralValue } from "../lexer/characters";
import type { Token, TokenType } from "../lexer/tokenTypes";
import { makeBinary, parseExpression, parseMultiplicative } from "./expressionParser";
import { describeToken, ParseError, type ParserState } from "./parserState";
import { parseDeclaration, parseFunctionDef, TYPE_KEYWORDS } from "./statementParser";

/** The imports the subset accepts (both make Scanner available). */
export const JAVA_IMPORTS: readonly string[] = ["java.util.Scanner", "java.util.*"];

/**
 * The word that starts an import line. Written as a template literal on
 * purpose: tests/unit/purity.test.ts scans the compiler for module imports
 * with a regular expression that a quoted import followed by a quote matches.
 */
const IMPORT_WORD = `import`;

/** Modifiers accepted before a method; only `static` changes anything. */
const METHOD_MODIFIERS: readonly string[] = ["public", "private", "protected", "static", "final"];

// -----------------------------------------------------------------------------
// Program form
// -----------------------------------------------------------------------------

/**
 * One item at the top level of a Java program: an import or the class.
 * Anything else is SYN013 (all code must be inside `public class Main`).
 * After an error the caller skips the item with `skipJavaTopLevelItem`.
 */
export function parseJavaTopLevelItem(state: ParserState, hasClass: boolean): StatementNode {
  const token = state.peek();
  if (token.lexeme === IMPORT_WORD) return parseImport(state);
  if (token.lexeme === "public" || token.lexeme === "class") {
    if (hasClass) {
      throw state.unsupported("More than one class", "is", "put every method inside class Main");
    }
    return parseClass(state);
  }
  if (state.check("RBRACE")) {
    throw state.errorAtCurrent("SYN005", "Unexpected '}' without a matching '{'");
  }
  throw state.errorAtCurrent(
    SYN_MALFORMED_CLASS,
    `Unexpected ${describeToken(token)}: Java code must be inside 'public class Main { ... }'`,
  );
}

/**
 * Recovery after a broken top-level item (Java): skips the rest of the item
 * as a whole, like a broken class member, so the class that follows is
 * parsed normally. Always makes progress.
 */
export function skipJavaTopLevelItem(state: ParserState, start: number): void {
  skipMember(state);
  if (state.position() === start && !state.isAtEnd()) state.skipToken();
}

/** importDecl → IMPORT "java" "." "util" "." ( "Scanner" | "*" ) ";"   (IMPORT: the word import) */
function parseImport(state: ParserState): ImportNode {
  return state.traced("importDecl", () => {
    const importToken = state.advance();
    const parts: string[] = [];
    do {
      if (state.match("STAR")) {
        parts.push("*");
        break;
      }
      parts.push(
        state.expect("IDENTIFIER", SYN_MALFORMED_CLASS, "in the name of the imported class").lexeme,
      );
    } while (state.match("DOT"));
    const name = parts.join(".");
    if (!JAVA_IMPORTS.includes(name)) {
      throw state.unsupported(
        `The import ${name}`,
        "is",
        "only import java.util.Scanner; can be used",
        importToken,
      );
    }
    state.expectSemicolon(SYN_MISSING_SEMICOLON, `after 'import ${name}'`);
    return { kind: "Import", name, line: importToken.line, column: importToken.column };
  });
}

/** classDecl → "public"? "class" "Main" "{" method* "}" */
function parseClass(state: ParserState): ClassDeclNode {
  return state.traced("classDecl", () => {
    const start = state.peek();
    if (start.lexeme === "public") state.advance();
    expectWord(state, "class", "to start the class");
    const name = state.expect("IDENTIFIER", SYN_MALFORMED_CLASS, "after 'class'");
    if (name.lexeme !== "Main") {
      state.errorAtToken(
        name,
        SYN_MALFORMED_CLASS,
        `The class must be named Main (the file is Main.java), not '${name.lexeme}'`,
      );
    }
    if (state.peek().lexeme === "extends" || state.peek().lexeme === "implements") {
      state.unsupported("Inheritance (extends, implements)", "is");
      while (!state.isAtEnd() && !state.check("LBRACE")) state.skipToken();
    }
    state.expect("LBRACE", SYN_MISSING_BRACE, `to start the body of class ${name.lexeme}`);
    const methods = parseClassBody(state);
    const endLine = state.peek().line;
    if (!state.match("RBRACE")) {
      state.errorAfterPrevious(
        SYN_MISSING_BRACE,
        `Expected '}' to close class ${name.lexeme} but found ${describeToken(state.peek())}`,
      );
    }
    return {
      kind: "ClassDecl",
      name: name.lexeme,
      methods,
      endLine,
      line: start.line,
      column: start.column,
    };
  });
}

/**
 * method* up to the '}' of the class. A broken member is skipped as a whole
 * (up to its ';' or the '}' of its body) and parsing goes on with the next.
 */
function parseClassBody(state: ParserState): FunctionDeclNode[] {
  const methods: FunctionDeclNode[] = [];
  while (!state.isAtEnd() && !state.check("RBRACE")) {
    state.startItem();
    const start = state.position();
    try {
      methods.push(parseMethod(state));
    } catch (error) {
      if (!(error instanceof ParseError)) throw error;
      skipMember(state);
      if (state.position() === start && !state.check("RBRACE")) state.skipToken();
    }
  }
  return methods;
}

/** method → modifier* ( type | "void" ) IDENTIFIER "(" params? ")" block */
function parseMethod(state: ParserState): FunctionDeclNode {
  const start = state.peek();
  const modifiers: string[] = [];
  while (METHOD_MODIFIERS.includes(state.peek().lexeme)) {
    modifiers.push(state.advance().lexeme);
  }
  const startsWithType = state.checkAny(TYPE_KEYWORDS) || state.check("KW_VOID");
  const isMethod =
    startsWithType &&
    state.peekAhead(1).type === "IDENTIFIER" &&
    state.peekAhead(2).type === "LPAREN";
  if (!isMethod) throw memberError(state);
  if (!modifiers.includes("static")) {
    throw state.unsupported(
      "Instance methods (methods without 'static')",
      "are",
      "declare the method static",
      start,
    );
  }
  return parseFunctionDef(state, modifiers, start);
}

/**
 * The error for a class member that is not a static method (the caller
 * then skips the member): a nested class, a field, an unsupported word, or
 * SYN013 for anything else.
 */
function memberError(state: ParserState): ParseError {
  const token = state.peek();
  if (["class", "interface", "enum", "record"].includes(token.lexeme)) {
    return state.unsupported("Nested classes", "are");
  }
  if (state.checkAny(TYPE_KEYWORDS)) {
    const hint = "declare variables inside a method such as main";
    return state.unsupported("Fields (variables declared outside methods)", "are", hint);
  }
  return (
    state.unsupportedWord() ??
    state.errorAtCurrent(
      SYN_MALFORMED_CLASS,
      `Expected a method such as 'static int f() { ... }' in class Main but found ${describeToken(token)}`,
    )
  );
}

/**
 * Skips the rest of a broken class member: up to and including its ';' or
 * the '}' that closes its body. Stops before a '}' that closes the class.
 */
function skipMember(state: ParserState): void {
  const skipped: string[] = [];
  let depth = 0;
  while (!state.isAtEnd()) {
    if (state.check("RBRACE") && depth === 0) break;
    const token = state.skipToken();
    skipped.push(token.lexeme);
    if (token.type === "LBRACE") depth++;
    if (token.type === "RBRACE" && --depth === 0) break;
    if (token.type === "SEMICOLON" && depth === 0) break;
  }
  state.recordRecovery(skipped);
}

/** Consumes the word `word` (an IDENTIFIER such as "class"), or SYN013. */
function expectWord(state: ParserState, word: string, context: string): Token {
  if (state.peek().lexeme === word) return state.advance();
  throw state.errorAtCurrent(
    SYN_MALFORMED_CLASS,
    `Expected '${word}' ${context} but found ${describeToken(state.peek())}`,
  );
}

// -----------------------------------------------------------------------------
// Statements
// -----------------------------------------------------------------------------

/**
 * The Java statements that start with a name: `System.out.println(...)`,
 * `Scanner sc = new Scanner(System.in);` and `final int x = 1;`. Null if
 * the statement is something else (an expression statement).
 */
export function parseJavaStatement(state: ParserState): StatementNode | null {
  const name = state.peek().lexeme;
  if (name === "System" && state.peekAhead(1).type === "DOT") return parsePrintStatement(state);
  if (name === "Scanner" && state.peekAhead(1).type === "IDENTIFIER") {
    return parseScannerDecl(state);
  }
  if (name === "final") return parseFinalDeclaration(state);
  return null;
}

/**
 * UNS001 for `Type name ...` where Type is a class name the subset does not
 * know (`Object o`, `Point p`); null if the statement does not look like one.
 * Called after the unsupported-word check.
 */
export function unknownTypeError(state: ParserState): ParseError | null {
  if (state.peekAhead(1).type !== "IDENTIFIER") return null;
  const hint = "use int, double, float, char or boolean";
  return state.unsupported(`The type '${state.peek().lexeme}'`, "is", hint);
}

/** printStmt → "System" "." "out" "." ( "println" | "print" ) "(" printArg? ")" ";" */
function parsePrintStatement(state: ParserState): OutputNode {
  return state.traced("printStatement", () => {
    const start = state.advance(); // System
    state.advance(); // "."
    const stream = state.expect("IDENTIFIER", SYN_MALFORMED_IO, "after 'System.'");
    if (stream.lexeme !== "out") {
      const feature =
        stream.lexeme === "in"
          ? "System.in outside new Scanner(System.in)"
          : `System.${stream.lexeme}`;
      throw state.unsupported(feature, "is", "print with System.out", stream);
    }
    state.expect("DOT", SYN_MALFORMED_IO, "after 'System.out'");
    const method = state.expect("IDENTIFIER", SYN_MALFORMED_IO, "after 'System.out.'");
    if (method.lexeme !== "println" && method.lexeme !== "print") {
      const hint = "use System.out.print and System.out.println";
      throw state.unsupported(`System.out.${method.lexeme}`, "is", hint, method);
    }
    const form = `System.out.${method.lexeme}`;
    state.expect("LPAREN", SYN_MISSING_PAREN, `after ${form}`);
    const items = state.check("RPAREN") ? [] : parsePrintArgument(state);
    if (items.length === 0 && method.lexeme === "print") {
      throw state.errorAtCurrent(SYN_MALFORMED_IO, "System.out.print needs a value to print");
    }
    if (state.check("COMMA")) {
      const message = `${form} takes one argument: join the values with +`;
      throw state.errorAtCurrent(SYN_MALFORMED_IO, message);
    }
    state.expect("RPAREN", SYN_MISSING_PAREN, `to close ${form}(`);
    state.expectSemicolon(SYN_MISSING_SEMICOLON, `after ${form}(...)`);
    if (method.lexeme === "println") items.push(textItem("\n", method));
    return { kind: "Output", form, items, endls: [], line: start.line, column: start.column };
  });
}

/**
 * The argument of print/println as output items. Without a string literal
 * it is one ordinary expression (one value). With one, it is the chain
 * `term ( + term )*` split as Java evaluates it (see the file comment).
 */
function parsePrintArgument(state: ParserState): OutputItem[] {
  if (!argumentHasString(state)) {
    const value = parseExpression(state);
    return [valueItem(value)];
  }
  const items: OutputItem[] = [];
  let numbers: ExpressionNode | null = null; // the sum before the first string
  let afterString = false;
  let operator: Token | null = null;
  do {
    if (afterString && operator?.type === "MINUS") {
      throw state.errorAtToken(
        operator,
        SYN_MALFORMED_IO,
        "'-' cannot follow a string; put the arithmetic in parentheses, e.g. \"x = \" + (a - b)",
      );
    }
    const term = parseTerm(state);
    if (term.kind === "StringLiteral") {
      if (numbers !== null) items.push(valueItem(numbers));
      numbers = null;
      afterString = true;
      items.push(term);
    } else if (afterString) {
      items.push(valueItem(term));
    } else {
      numbers = numbers === null || operator === null ? term : makeBinary(operator, numbers, term);
    }
    operator = state.checkAny(["PLUS", "MINUS"]) ? state.advance() : null;
  } while (operator !== null);
  return items;
}

/** term → STRING | multiplicative */
function parseTerm(state: ParserState): StringLiteralNode | ExpressionNode {
  const token = state.peek();
  if (state.match("STRING_LITERAL")) return textItem(stringLiteralValue(token.lexeme), token);
  return parseMultiplicative(state);
}

/** True if a string literal appears before the ')' that closes the print call. */
function argumentHasString(state: ParserState): boolean {
  let depth = 0;
  for (let offset = 0; ; offset++) {
    const type: TokenType = state.peekAhead(offset).type;
    if (type === "STRING_LITERAL") return true;
    if (type === "LPAREN") depth++;
    if (type === "RPAREN" && depth-- === 0) return false;
    if (type === "SEMICOLON" || type === "EOF") return false;
  }
}

function textItem(value: string, at: Token): StringLiteralNode {
  return { kind: "StringLiteral", value, line: at.line, column: at.column };
}

function valueItem(value: ExpressionNode): OutputItem {
  return { kind: "OutputValue", value, conversion: null, line: value.line, column: value.column };
}

/** scannerDecl → "Scanner" IDENTIFIER "=" "new" "Scanner" "(" "System" "." "in" ")" ";" */
function parseScannerDecl(state: ParserState): ScannerDeclNode {
  return state.traced("scannerDecl", () => {
    const start = state.advance(); // Scanner
    const name = state.advance(); // IDENTIFIER
    const expected: readonly string[] = ["=", "new", "Scanner", "(", "System", ".", "in", ")"];
    for (const lexeme of expected) {
      if (state.peek().lexeme !== lexeme) {
        throw state.errorAtCurrent(
          SYN_MALFORMED_IO,
          `Expected '= new Scanner(System.in)' to create Scanner '${name.lexeme}' but found ${describeToken(state.peek())}`,
        );
      }
      state.advance();
    }
    state.expectSemicolon(
      SYN_MISSING_SEMICOLON,
      `after the declaration of Scanner '${name.lexeme}'`,
    );
    return { kind: "ScannerDecl", name: name.lexeme, line: start.line, column: start.column };
  });
}

/**
 * finalDecl → "final" declaration
 * Every variable must have an initializer (UNS001 otherwise: a final
 * variable assigned later is not supported). Arrays are allowed and stay
 * ordinary arrays (their elements can change, as in Java).
 */
function parseFinalDeclaration(state: ParserState): StatementNode {
  const finalToken = state.advance();
  if (!state.checkAny(TYPE_KEYWORDS)) {
    throw state.errorAtCurrent(
      SYN_MALFORMED_DECLARATION_OR_ASSIGNMENT,
      `Expected a type after 'final' but found ${describeToken(state.peek())}`,
    );
  }
  const declaration = parseDeclaration(state);
  const markFinal = (item: VarDeclNode | ArrayDeclNode): VarDeclNode | ArrayDeclNode => {
    if (item.kind === "ArrayDecl") return item;
    if (item.initializer === null) {
      state.unsupported(
        "final variables without an initializer",
        "are",
        `give '${item.name}' its value in the declaration`,
        finalToken,
      );
    }
    return { ...item, isFinal: true };
  };
  if (declaration.kind === "DeclList") {
    const list: DeclListNode = {
      ...declaration,
      declarations: declaration.declarations.map(markFinal),
    };
    return list;
  }
  return markFinal(declaration);
}
