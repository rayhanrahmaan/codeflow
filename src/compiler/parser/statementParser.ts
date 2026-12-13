/**
 * Recursive-descent functions for the STATEMENT rules of the grammar.
 * One function per rule; each JSDoc quotes the production it implements.
 * The full grammar is in docs/grammar.md.
 */
import type {
  ArrayDeclNode,
  AssignNode,
  BlockNode,
  BreakNode,
  ContinueNode,
  DeclListNode,
  DoWhileNode,
  ExpressionNode,
  ExprStmtNode,
  ForInit,
  ForNode,
  FunctionDeclNode,
  IfNode,
  ParamNode,
  PrintNode,
  ProgramNode,
  ReturnNode,
  ReturnType,
  StatementNode,
  TypeName,
  VarDeclNode,
  WhileNode,
} from "../ast/astTypes";
import {
  SYN_INVALID_STATEMENT_START,
  SYN_MALFORMED_ARRAY,
  SYN_MALFORMED_DECLARATION_OR_ASSIGNMENT,
  SYN_MALFORMED_DIRECTIVE,
  SYN_MISSING_BRACE,
  SYN_MISSING_PAREN,
  SYN_MISSING_SEMICOLON,
  SYN_NESTED_FUNCTION,
} from "../diagnostics/errorCodes";
import { parseExpression } from "./expressionParser";
import { parseDirective, parsePrintfStatement, parseScanfStatement } from "./ioParser";
import { parseCinStatement, parseCoutStatement, parseUsing, peekStdName } from "./streamParser";
import type { Token, TokenType } from "../lexer/tokenTypes";
import { describeToken, ParseError, type ParserState } from "./parserState";
import { skipTemplateArguments, synchronize } from "./recovery";
import {
  parseJavaStatement,
  parseJavaTopLevelItem,
  skipJavaTopLevelItem,
  unknownTypeError,
} from "./javaParser";

/**
 * program → statement* EOF                                  (mini)
 * program → ( directive | functionDef )* EOF                (C: no globals)
 * program → ( directive | usingDirective | functionDef )* EOF   (C++)
 * program → import* classDecl EOF                           (Java, see javaParser.ts)
 */
export function parseProgram(state: ParserState): ProgramNode {
  return state.traced("program", () => {
    const statements = parseStatementList(state, false);
    return { kind: "Program", statements, line: 1, column: 1 };
  });
}

/**
 * The `statement*` part of `program` and `block`. This loop is where
 * panic-mode recovery happens: if a statement fails, its ParseError is caught
 * here, the parser synchronizes, and the loop parses the next statement.
 *
 * Inside a block the loop also stops at '}' (the block then consumes it).
 */
export function parseStatementList(state: ParserState, insideBlock: boolean): StatementNode[] {
  const statements: StatementNode[] = [];
  while (!state.isAtEnd() && !(insideBlock && state.check("RBRACE"))) {
    const statementStart = state.position();
    if (state.rules.extendedSyntax) state.startItem();
    try {
      const topLevel = !insideBlock && state.rules.extendedSyntax;
      statements.push(topLevel ? parseTopLevelItem(state, statements) : parseStatement(state));
    } catch (error) {
      if (!(error instanceof ParseError)) {
        throw error; // a real bug, not a syntax error: do not hide it
      }
      if (!insideBlock && state.rules.topLevel === "class") {
        skipJavaTopLevelItem(state, statementStart);
      } else {
        synchronize(state, statementStart);
      }
    }
  }
  return statements;
}

/**
 * One item at the top level of the program (C, C++, Java): a preprocessor
 * line, a function definition, or (where LanguageRules.topLevel allows it)
 * a statement. In C a statement here is UNS001: no global variables.
 * Java has its own items (imports and the class); `before` are the items
 * parsed so far (a second class is an error).
 */
function parseTopLevelItem(state: ParserState, before: readonly StatementNode[]): StatementNode {
  if (state.rules.topLevel === "class") {
    const hasClass = before.some((item) => item.kind === "ClassDecl");
    return parseJavaTopLevelItem(state, hasClass);
  }
  if (state.check("DIRECTIVE")) return parseDirective(state);
  if (state.rules.stdNamespace && state.peek().lexeme === "using") return parseUsing(state);
  if (startsFunctionDefinition(state)) return parseFunctionDef(state);
  if (state.rules.topLevel === "functions") throw outsideFunctionError(state);
  return parseStatement(state);
}

/** UNS001 for a declaration or statement outside every function (C). */
function outsideFunctionError(state: ParserState): ParseError {
  if (state.check("RBRACE")) {
    return state.errorAtCurrent(
      SYN_INVALID_STATEMENT_START,
      "Unexpected '}' without a matching '{'",
    );
  }
  const wordError = state.unsupportedWord();
  if (wordError !== null) {
    skipToItemEnd(state);
    return wordError;
  }
  if (state.checkAny(TYPE_KEYWORDS)) {
    const hint = "declare variables inside a function such as main";
    return state.unsupported("Global variables", "are", hint);
  }
  const hint = `put them inside ${state.rules.mainSignature} { ... }`;
  return state.unsupported("Statements outside functions", "are", hint);
}

/** True if the next tokens are `( type | void ) IDENTIFIER "("`: a function definition. */
function startsFunctionDefinition(state: ParserState): boolean {
  const startsWithType = state.checkAny(TYPE_KEYWORDS) || state.check("KW_VOID");
  return (
    startsWithType &&
    state.peekAhead(1).type === "IDENTIFIER" &&
    state.peekAhead(2).type === "LPAREN"
  );
}

/**
 * functionDef → ( type | "void" ) IDENTIFIER "(" params? ")" block
 * params      → "void" | param ( "," param )*
 *
 * Java methods come here after their modifiers (`modifiers`, positioned at
 * `start`); their parameter list may be main's `String[] args`.
 */
export function parseFunctionDef(
  state: ParserState,
  modifiers: string[] | null = null,
  start: Token = state.peek(),
): FunctionDeclNode {
  return state.traced("functionDef", () => {
    const returnType: ReturnType = state.match("KW_VOID") ? "void" : parseType(state);
    const nameToken = state.advance(); // IDENTIFIER, checked by startsFunctionDefinition
    state.advance(); // "("
    const stringArgs = parseStringArgs(state, nameToken.lexeme);
    const params = stringArgs === null ? parseParams(state) : [];
    state.expect("RPAREN", SYN_MISSING_PAREN, `after the parameters of '${nameToken.lexeme}'`);
    if (state.check("SEMICOLON")) {
      const hint = "remove it; a function can be called before its definition";
      throw state.unsupported("Function prototypes (declarations without a body)", "are", hint);
    }
    if (!state.check("LBRACE")) {
      throw state.errorAfterPrevious(
        SYN_MISSING_BRACE,
        `Expected '{' to start the body of '${nameToken.lexeme}' but found ${describeToken(state.peek())}`,
      );
    }
    const body = parseBlock(state);
    const node: FunctionDeclNode = {
      kind: "FunctionDecl",
      returnType,
      name: nameToken.lexeme,
      params,
      body,
      endLine: body.endLine,
      line: start.line,
      column: start.column,
    };
    if (modifiers !== null) node.modifiers = modifiers;
    if (stringArgs !== null) node.stringArgs = stringArgs;
    return node;
  });
}

/**
 * Java: `String [ ] IDENTIFIER` as the whole parameter list of main; returns
 * the parameter's name, or null if the list does not start with `String`.
 * `String` parameters anywhere else are UNS001.
 */
function parseStringArgs(state: ParserState, functionName: string): string | null {
  if (state.rules.topLevel !== "class" || state.peek().lexeme !== "String") return null;
  if (functionName !== "main" || state.peekAhead(1).type !== "LBRACKET") {
    throw state.unsupported("String parameters", "are", "only main(String[] args) has one");
  }
  state.advance(); // String
  state.advance(); // "["
  state.expect("RBRACKET", SYN_MALFORMED_ARRAY, "after 'String['");
  const name = state.expect(
    "IDENTIFIER",
    SYN_MALFORMED_DECLARATION_OR_ASSIGNMENT,
    "after 'String[]'",
  );
  if (state.check("COMMA")) {
    throw state.errorAtCurrent(
      SYN_MALFORMED_DECLARATION_OR_ASSIGNMENT,
      "main takes only the parameter String[] args",
    );
  }
  return name.lexeme;
}

/** params → "void" | param ( "," param )*   (empty if the next token is ")") */
function parseParams(state: ParserState): ParamNode[] {
  if (state.check("KW_VOID") && state.peekAhead(1).type === "RPAREN") {
    state.advance();
    return [];
  }
  const params: ParamNode[] = [];
  if (state.check("RPAREN")) {
    return params;
  }
  do {
    params.push(parseParam(state));
  } while (state.match("COMMA"));
  return params;
}

/** param → type IDENTIFIER   (array parameters are not supported) */
function parseParam(state: ParserState): ParamNode {
  return state.traced("param", () => {
    const typeToken = state.peek();
    if (!state.checkAny(TYPE_KEYWORDS)) {
      throw state.errorAtCurrent(
        SYN_MALFORMED_DECLARATION_OR_ASSIGNMENT,
        `Expected a parameter type such as 'int' but found ${describeToken(typeToken)}`,
      );
    }
    const paramType = parseType(state);
    rejectPointer(state);
    if (state.check("LBRACKET")) {
      throw state.unsupported("Array parameters");
    }
    const nameToken = state.expect(
      "IDENTIFIER",
      SYN_MALFORMED_DECLARATION_OR_ASSIGNMENT,
      `after parameter type '${paramType}'`,
    );
    if (state.check("LBRACKET")) {
      throw state.unsupported("Array parameters");
    }
    return {
      kind: "Param",
      paramType,
      name: nameToken.lexeme,
      line: typeToken.line,
      column: typeToken.column,
    };
  });
}

/**
 * After an unsupported top-level item such as `struct P { int x; };`: skips
 * up to the ';' that ends it (outside any braces), so the members inside its
 * braces are not reported as global variables. Recovery then consumes the ';'.
 */
function skipToItemEnd(state: ParserState): void {
  let depth = 0;
  while (!state.isAtEnd() && !(depth === 0 && state.check("SEMICOLON"))) {
    if (state.check("LBRACE")) depth++;
    if (state.check("RBRACE")) depth--;
    state.skipToken();
    if (depth < 0) return;
  }
}

/** UNS001 for `int *p` (C, C++) and `int &r` (C++): pointers and references are not supported. */
function rejectPointer(state: ParserState): void {
  if (state.rules.pointerSyntax && state.check("STAR")) {
    throw state.unsupported("Pointers");
  }
  if (state.rules.stdNamespace && state.check("AMPERSAND")) {
    throw state.unsupported("References");
  }
}

/** Type keywords that start a declaration (char and double exist only outside mini). */
export const TYPE_KEYWORDS: readonly TokenType[] = [
  "KW_INT",
  "KW_FLOAT",
  "KW_BOOL",
  "KW_CHAR",
  "KW_DOUBLE",
];

/**
 * Tokens that can start an expression statement in the C, C++ and Java modes
 * (FIRST(expression) without IDENTIFIER, which is handled on its own).
 */
const EXPRESSION_START_TOKENS: readonly TokenType[] = [
  "INCREMENT",
  "DECREMENT",
  "LPAREN",
  "MINUS",
  "NOT",
  "INT_LITERAL",
  "FLOAT_LITERAL",
  "CHAR_LITERAL",
  "BOOL_LITERAL",
];

/**
 * statement → declaration | assignment | ifStatement | whileStatement
 *           | printStatement | block
 *
 * C, C++ and Java add:
 *           | expressionStatement | forStatement | doWhileStatement
 *           | breakStatement | continueStatement
 * and an IDENTIFIER starts an expressionStatement (`x = 1;`, `i++;`).
 *
 * One token of lookahead is enough to choose: the FIRST sets of the
 * alternatives do not overlap (see docs/grammar.md, section 5).
 */
export function parseStatement(state: ParserState): StatementNode {
  return state.traced("statement", () => {
    const token = state.peek();
    switch (token.type) {
      case "KW_INT":
      case "KW_FLOAT":
      case "KW_BOOL":
      case "KW_CHAR":
      case "KW_DOUBLE":
        if (startsFunctionDefinition(state)) throw nestedFunctionError(state);
        return parseDeclaration(state);
      case "KW_VOID":
        if (startsFunctionDefinition(state)) throw nestedFunctionError(state);
        throw state.errorAtCurrent(
          SYN_INVALID_STATEMENT_START,
          "Unexpected 'void': 'void' can only be the return type of a function",
        );
      case "KW_RETURN":
        return parseReturnStatement(state);
      case "IDENTIFIER":
        return state.rules.extendedSyntax
          ? parseIdentifierStatement(state)
          : parseAssignment(state);
      case "DIRECTIVE":
        throw state.errorAtCurrent(
          SYN_MALFORMED_DIRECTIVE,
          "A preprocessor line such as #include must be at the top level of the file, not inside a function or block",
        );
      case "KW_FOR":
        return parseForStatement(state);
      case "KW_DO":
        return parseDoWhileStatement(state);
      case "KW_BREAK":
      case "KW_CONTINUE":
        return parseJumpStatement(state);
      case "KW_IF":
        return parseIfStatement(state);
      case "KW_WHILE":
        return parseWhileStatement(state);
      case "KW_PRINT":
        return parsePrintStatement(state);
      case "LBRACE":
        return parseBlock(state);
      case "KW_ELSE":
        throw state.errorAtCurrent(
          SYN_INVALID_STATEMENT_START,
          "Unexpected 'else' without a matching 'if'",
        );
      case "RBRACE":
        throw state.errorAtCurrent(
          SYN_INVALID_STATEMENT_START,
          "Unexpected '}' without a matching '{'",
        );
      default:
        if (state.rules.extendedSyntax && state.checkAny(EXPRESSION_START_TOKENS)) {
          return parseExpressionStatement(state);
        }
        throw state.errorAtCurrent(
          SYN_INVALID_STATEMENT_START,
          `Unexpected ${describeToken(token)}: ${statementStartHint(state)}`,
        );
    }
  });
}

/**
 * A statement that starts with a name (C, C++, Java): an unsupported word
 * (UNS001, e.g. `struct`), printf/scanf in C, cout/cin in C++,
 * System.out / Scanner / final in Java, or an expression statement.
 */
function parseIdentifierStatement(state: ParserState): StatementNode {
  if (state.rules.io === "println") {
    const java = parseJavaStatement(state);
    if (java !== null) return java;
  }
  const wordError = state.unsupportedWord();
  if (wordError !== null) {
    skipTemplateArguments(state);
    throw wordError;
  }
  if (state.rules.io === "println") {
    const typeError = unknownTypeError(state);
    if (typeError !== null) throw typeError;
  }
  if (state.rules.stdNamespace) {
    const stream = parseStreamStatement(state);
    if (stream !== null) return stream;
  }
  const name = state.peek().lexeme;
  if (state.rules.io === "printf" && state.peekAhead(1).type === "LPAREN") {
    if (name === "printf") return parsePrintfStatement(state);
    if (name === "scanf") return parseScanfStatement(state);
  }
  return parseExpressionStatement(state);
}

/**
 * C++: `cout << ...;` or `cin >> ...;` (also with `std::`), or null if the
 * statement is something else. `using` here, or another `std::` name, is an error.
 */
function parseStreamStatement(state: ParserState): StatementNode | null {
  if (state.peek().lexeme === "using") {
    throw state.errorAtCurrent(
      SYN_MALFORMED_DIRECTIVE,
      "'using namespace std;' must be at the top level of the file, not inside a function or block",
    );
  }
  const std = peekStdName(state);
  if (std?.name === "cout") return parseCoutStatement(state);
  if (std?.name === "cin") return parseCinStatement(state);
  return null;
}

/** SYN009 for `int f(...) {` inside a function or block. */
function nestedFunctionError(state: ParserState): ParseError {
  return state.errorAtCurrent(
    SYN_NESTED_FUNCTION,
    `Function '${state.peekAhead(1).lexeme}' must be defined at the top level, not inside another function or block`,
  );
}

/** returnStatement → "return" expression? ";"   (C, C++, Java) */
export function parseReturnStatement(state: ParserState): ReturnNode {
  return state.traced("returnStatement", () => {
    const returnToken = state.advance();
    const value = state.check("SEMICOLON") ? null : parseExpression(state);
    state.expectSemicolon(SYN_MISSING_SEMICOLON, "after return statement");
    return { kind: "Return", value, line: returnToken.line, column: returnToken.column };
  });
}

/** The "what may start a statement" hint of SYN005, for the current mode. */
function statementStartHint(state: ParserState): string {
  return state.rules.extendedSyntax
    ? "a statement must start with a type, a variable name, 'if', 'while', 'do', 'for', 'break', 'continue', 'return' or '{'"
    : "a statement must start with a type, a variable name, 'if', 'while', 'print' or '{'";
}

/**
 * declaration → type IDENTIFIER ( "=" expression )? ";"                 (mini)
 * declaration → type declarator ( "," declarator )* ";"                 (C, C++, Java)
 * declarator  → IDENTIFIER ( "=" expression )?
 *
 * One variable gives a VarDecl node, several give a DeclList node.
 */
export function parseDeclaration(state: ParserState): Declarator | DeclListNode {
  if (!state.rules.extendedSyntax) {
    return parseSingleDeclaration(state);
  }
  return state.traced("declaration", () => {
    const declaration = parseDeclarators(state);
    const last = declarationNames(declaration).pop() ?? "";
    state.expectSemicolon(SYN_MISSING_SEMICOLON, `after declaration of '${last}'`);
    return declaration;
  });
}

/** One declared variable or array. */
type Declarator = VarDeclNode | ArrayDeclNode;

/** The variable names of a declaration, in order. */
function declarationNames(declaration: Declarator | DeclListNode): string[] {
  return declaration.kind === "DeclList"
    ? declaration.declarations.map((item) => item.name)
    : [declaration.name];
}

/**
 * `type declarator ( "," declarator )*` without the final ';' (shared by
 * declarations and the init part of `for`). The current token is the type.
 */
function parseDeclarators(state: ParserState): Declarator | DeclListNode {
  const typeToken = state.peek();
  const varType = parseType(state);
  const arrayType = parseJavaArrayType(state);
  const declarations = [parseDeclarator(state, varType, typeToken, arrayType)];
  while (state.match("COMMA")) {
    declarations.push(parseDeclarator(state, varType, state.peek(), arrayType));
  }
  if (declarations.length === 1) {
    return declarations[0];
  }
  return { kind: "DeclList", declarations, line: typeToken.line, column: typeToken.column };
}

/**
 * Java: the `[]` of an array type such as `int[] a`; true if it is there.
 * A size inside the brackets is SYN010 (Java writes it after `new`).
 */
function parseJavaArrayType(state: ParserState): boolean {
  if (state.rules.topLevel !== "class" || !state.check("LBRACKET")) return false;
  state.advance(); // "["
  if (state.check("INT_LITERAL")) {
    throw state.errorAtCurrent(
      SYN_MALFORMED_ARRAY,
      "In Java the size of an array goes after new, e.g. int[] a = new int[5];",
    );
  }
  state.expect("RBRACKET", SYN_MALFORMED_ARRAY, "after '[' in the array type");
  if (state.check("LBRACKET")) {
    const error = state.unsupported("Multi-dimensional arrays");
    while (!state.isAtEnd() && !state.check("SEMICOLON")) state.skipToken();
    throw error;
  }
  return true;
}

/**
 * declarator → IDENTIFIER ( "=" expression )?
 *            | IDENTIFIER "[" INT_LITERAL? "]" ( "=" "{" expression ( "," expression )* "}" )?
 * Java (after `type []`, or with `[]` after the name):
 * declarator → IDENTIFIER "=" ( "new" type "[" INT_LITERAL "]" | "{" expression ( "," expression )* "}" )
 * The first declarator is positioned at the type keyword (as in mini), the
 * others at their own name.
 */
function parseDeclarator(
  state: ParserState,
  varType: TypeName,
  position: Token,
  javaArray: boolean,
): Declarator {
  return state.traced("declarator", () => {
    rejectPointer(state);
    const nameToken = state.expect(
      "IDENTIFIER",
      SYN_MALFORMED_DECLARATION_OR_ASSIGNMENT,
      `after type '${varType}'`,
    );
    if (javaArray || (state.rules.topLevel === "class" && parseJavaArrayType(state))) {
      return parseJavaArrayDeclarator(state, varType, nameToken, position);
    }
    if (state.check("LBRACKET")) {
      return parseArrayDeclarator(state, varType, nameToken, position);
    }
    const initializer = state.match("ASSIGN") ? parseExpression(state) : null;
    return {
      kind: "VarDecl",
      varType,
      name: nameToken.lexeme,
      initializer,
      line: position.line,
      column: position.column,
    };
  });
}

/**
 * The array part of a declarator, from '['. The size must be an integer
 * literal (UNS001 otherwise); without a size, the initializer list gives it.
 */
function parseArrayDeclarator(
  state: ParserState,
  elementType: TypeName,
  nameToken: Token,
  position: Token,
): ArrayDeclNode {
  const name = nameToken.lexeme;
  state.advance(); // "["
  let size: number | null = null;
  if (state.check("INT_LITERAL")) {
    size = Number(state.advance().lexeme);
  } else if (!state.check("RBRACKET")) {
    throw state.unsupported("Variable-length arrays (the size must be an integer literal)");
  }
  state.expect("RBRACKET", SYN_MALFORMED_ARRAY, `to close the size of array '${name}'`);
  if (state.check("LBRACKET")) {
    throw state.unsupported("Multi-dimensional arrays");
  }
  const initializer = state.match("ASSIGN") ? parseInitializerList(state, name) : null;
  if (size === null && initializer === null) {
    const message = `Array '${name}' needs a size, e.g. ${name}[10], or an initializer list`;
    throw state.errorAfterPrevious(SYN_MALFORMED_ARRAY, message);
  }
  return {
    kind: "ArrayDecl",
    elementType,
    name,
    size: size ?? initializer?.length ?? 0,
    initializer,
    line: position.line,
    column: position.column,
  };
}

/**
 * Java: the initializer of an array declarator, from the name on:
 *   "=" "new" type "[" INT_LITERAL "]"
 *   "=" "new" type "[" "]" initializerList
 *   "=" initializerList
 * An array without an initializer, or with a size that is not an integer
 * literal, is an error (SYN010 / UNS001).
 */
function parseJavaArrayDeclarator(
  state: ParserState,
  elementType: TypeName,
  nameToken: Token,
  position: Token,
): ArrayDeclNode {
  const name = nameToken.lexeme;
  const typeName = elementType === "bool" ? state.rules.boolName : elementType;
  if (!state.match("ASSIGN")) {
    throw state.errorAfterPrevious(
      SYN_MALFORMED_ARRAY,
      `Array '${name}' needs a size: ${typeName}[] ${name} = new ${typeName}[10]; or a list such as {1, 2, 3}`,
    );
  }
  let size: number | null = null;
  let initializer: ExpressionNode[] | null = null;
  if (state.peek().lexeme === "new") {
    state.advance();
    size = parseNewArraySize(state, elementType, typeName, name);
    if (size === null) initializer = parseInitializerList(state, name);
  } else {
    initializer = parseInitializerList(state, name);
  }
  return {
    kind: "ArrayDecl",
    elementType,
    name,
    size: size ?? initializer?.length ?? 0,
    initializer,
    line: position.line,
    column: position.column,
  };
}

/**
 * After `new` in a Java array declaration: `type "[" INT_LITERAL? "]"`.
 * Returns the size, or null for `new int[] { ... }` (the list follows).
 */
function parseNewArraySize(
  state: ParserState,
  elementType: TypeName,
  typeName: string,
  name: string,
): number | null {
  const typeToken = state.peek();
  if (!state.checkAny(TYPE_KEYWORDS)) {
    throw state.errorAtCurrent(
      SYN_MALFORMED_ARRAY,
      `Expected '${typeName}' after 'new' for array '${name}' but found ${describeToken(typeToken)}`,
    );
  }
  if (parseType(state) !== elementType) {
    throw state.errorAtToken(
      typeToken,
      SYN_MALFORMED_ARRAY,
      `Array '${name}' of type ${typeName}[] must be created with new ${typeName}[...], not new ${typeToken.lexeme}[...]`,
    );
  }
  state.expect("LBRACKET", SYN_MALFORMED_ARRAY, `after 'new ${typeName}'`);
  if (state.match("RBRACKET")) return null;
  if (!state.check("INT_LITERAL")) {
    throw state.unsupported("Variable-length arrays (the size must be an integer literal)");
  }
  const size = Number(state.advance().lexeme);
  state.expect("RBRACKET", SYN_MALFORMED_ARRAY, `to close the size of array '${name}'`);
  if (state.check("LBRACKET")) {
    throw state.unsupported("Multi-dimensional arrays");
  }
  return size;
}

/** initializerList → "{" expression ( "," expression )* "}" */
function parseInitializerList(state: ParserState, name: string): ExpressionNode[] {
  return state.traced("initializerList", () => {
    if (state.check("STRING_LITERAL")) {
      throw state.unsupported("Strings (a char array initialized with a string literal)");
    }
    state.expect("LBRACE", SYN_MALFORMED_ARRAY, `to start the initializer list of array '${name}'`);
    const values = [parseExpression(state)];
    while (state.match("COMMA")) {
      values.push(parseExpression(state));
    }
    state.expect("RBRACE", SYN_MISSING_BRACE, `to close the initializer list of array '${name}'`);
    return values;
  });
}

/** Mini: declaration → type IDENTIFIER ( "=" expression )? ";" */
function parseSingleDeclaration(state: ParserState): VarDeclNode {
  return state.traced("declaration", () => {
    const typeToken = state.peek();
    const varType = parseType(state);
    const nameToken = state.expect(
      "IDENTIFIER",
      SYN_MALFORMED_DECLARATION_OR_ASSIGNMENT,
      `after type '${varType}'`,
    );
    const initializer = state.match("ASSIGN") ? parseExpression(state) : null;
    state.expectSemicolon(SYN_MISSING_SEMICOLON, `after declaration of '${nameToken.lexeme}'`);
    return {
      kind: "VarDecl",
      varType,
      name: nameToken.lexeme,
      initializer,
      line: typeToken.line,
      column: typeToken.column,
    };
  });
}

/**
 * type → "int" | "float" | "bool"                       (mini)
 *      | "char" | "double" | "boolean" (Java's bool)    (C, C++, Java)
 * Only called when the current token is a type keyword.
 */
export function parseType(state: ParserState): TypeName {
  return state.traced("type", () => {
    const token = state.advance();
    switch (token.type) {
      case "KW_FLOAT":
        return "float";
      case "KW_BOOL":
        return "bool";
      case "KW_CHAR":
        return "char";
      case "KW_DOUBLE":
        return "double";
      default:
        return "int";
    }
  });
}

/**
 * expressionStatement → expression ";"   (C, C++, Java)
 *
 * `x = e;` becomes an Assign node (the same node mini uses), anything else
 * (`i++;`, `x += 2;`, `a = b = 0;`) an ExprStmt node.
 */
export function parseExpressionStatement(state: ParserState): AssignNode | ExprStmtNode {
  return state.traced("expressionStatement", () => {
    const start = state.peek();
    const expression = parseExpression(state);
    state.expectSemicolon(SYN_MISSING_SEMICOLON, "after expression");
    return toStatement(expression, start);
  });
}

/** Wraps an expression used as a statement (see parseExpressionStatement). */
function toStatement(expression: ExpressionNode, start: Token): AssignNode | ExprStmtNode {
  if (
    expression.kind === "AssignExpr" &&
    expression.operator === "=" &&
    expression.target.kind === "Identifier"
  ) {
    const { target, value } = expression;
    return { kind: "Assign", name: target.name, value, line: target.line, column: target.column };
  }
  return { kind: "ExprStmt", expression, line: start.line, column: start.column };
}

/**
 * forStatement → "for" "(" forInit? ";" expression? ";" expression? ")" statement
 * forInit      → type declarator ( "," declarator )* | expression
 */
export function parseForStatement(state: ParserState): ForNode {
  return state.traced("forStatement", () => {
    const forToken = state.advance();
    state.expect("LPAREN", SYN_MISSING_PAREN, "after 'for'");
    const init = parseForInit(state);
    state.expect("SEMICOLON", SYN_MISSING_SEMICOLON, "after the 'for' initializer");
    const condition = state.check("SEMICOLON") ? null : parseExpression(state);
    state.expect("SEMICOLON", SYN_MISSING_SEMICOLON, "after the 'for' condition");
    const update = state.check("RPAREN") ? null : parseExpression(state);
    state.expect("RPAREN", SYN_MISSING_PAREN, "after the 'for' update");
    const body = parseStatement(state);
    return {
      kind: "For",
      init,
      condition,
      update,
      body,
      endLine: state.previous().line,
      line: forToken.line,
      column: forToken.column,
    };
  });
}

/** The optional first part of a `for`, without its ';'. */
function parseForInit(state: ParserState): ForInit | null {
  if (state.check("SEMICOLON")) {
    return null;
  }
  if (state.checkAny(TYPE_KEYWORDS)) {
    return parseDeclarators(state);
  }
  const start = state.peek();
  return toStatement(parseExpression(state), start);
}

/** doWhileStatement → "do" statement "while" "(" expression ")" ";" */
export function parseDoWhileStatement(state: ParserState): DoWhileNode {
  return state.traced("doWhileStatement", () => {
    const doToken = state.advance();
    const body = parseStatement(state);
    state.expect("KW_WHILE", SYN_INVALID_STATEMENT_START, "after the body of 'do'");
    state.expect("LPAREN", SYN_MISSING_PAREN, "after 'while'");
    const condition = parseExpression(state);
    state.expect("RPAREN", SYN_MISSING_PAREN, "after the 'do-while' condition");
    state.expectSemicolon(SYN_MISSING_SEMICOLON, "after 'do-while' statement");
    return { kind: "DoWhile", body, condition, line: doToken.line, column: doToken.column };
  });
}

/**
 * breakStatement    → "break" ";"
 * continueStatement → "continue" ";"
 * (That they appear inside a loop is checked by the semantic analyzer.)
 */
export function parseJumpStatement(state: ParserState): BreakNode | ContinueNode {
  const isBreak = state.check("KW_BREAK");
  return state.traced(isBreak ? "breakStatement" : "continueStatement", () => {
    const keyword = state.advance();
    state.expectSemicolon(SYN_MISSING_SEMICOLON, `after '${keyword.lexeme}'`);
    const position = { line: keyword.line, column: keyword.column };
    return isBreak ? { kind: "Break", ...position } : { kind: "Continue", ...position };
  });
}

/** assignment → IDENTIFIER "=" expression ";" */
export function parseAssignment(state: ParserState): AssignNode {
  return state.traced("assignment", () => {
    const nameToken = state.advance();
    state.expect(
      "ASSIGN",
      SYN_MALFORMED_DECLARATION_OR_ASSIGNMENT,
      `after variable name '${nameToken.lexeme}'`,
    );
    const value = parseExpression(state);
    state.expectSemicolon(SYN_MISSING_SEMICOLON, `after assignment to '${nameToken.lexeme}'`);
    return {
      kind: "Assign",
      name: nameToken.lexeme,
      value,
      line: nameToken.line,
      column: nameToken.column,
    };
  });
}

/**
 * ifStatement → "if" "(" expression ")" statement ( "else" statement )?
 *
 * Dangling else: after the then-branch we check for `else` greedily, so an
 * `else` always belongs to the NEAREST unmatched `if`.
 */
export function parseIfStatement(state: ParserState): IfNode {
  return state.traced("ifStatement", () => {
    const ifToken = state.advance();
    state.expect("LPAREN", SYN_MISSING_PAREN, "after 'if'");
    const condition = parseExpression(state);
    state.expect("RPAREN", SYN_MISSING_PAREN, "after the 'if' condition");
    const thenBranch = parseStatement(state);
    const elseBranch = state.match("KW_ELSE") ? parseStatement(state) : null;
    return {
      kind: "If",
      condition,
      thenBranch,
      elseBranch,
      line: ifToken.line,
      column: ifToken.column,
    };
  });
}

/** whileStatement → "while" "(" expression ")" statement */
export function parseWhileStatement(state: ParserState): WhileNode {
  return state.traced("whileStatement", () => {
    const whileToken = state.advance();
    state.expect("LPAREN", SYN_MISSING_PAREN, "after 'while'");
    const condition = parseExpression(state);
    state.expect("RPAREN", SYN_MISSING_PAREN, "after the 'while' condition");
    const body = parseStatement(state);
    return { kind: "While", condition, body, line: whileToken.line, column: whileToken.column };
  });
}

/** printStatement → "print" expression ";" */
export function parsePrintStatement(state: ParserState): PrintNode {
  return state.traced("printStatement", () => {
    const printToken = state.advance();
    const expression = parseExpression(state);
    state.expectSemicolon(SYN_MISSING_SEMICOLON, "after print statement");
    return { kind: "Print", expression, line: printToken.line, column: printToken.column };
  });
}

/**
 * block → "{" statement* "}"
 *
 * If the input ends before the closing '}', SYN003 is reported (always, even
 * in panic mode) but the block and its statements are KEPT in the AST, so
 * later phases can still analyze them.
 */
export function parseBlock(state: ParserState): BlockNode {
  return state.traced("block", () => {
    const openBrace = state.advance();
    const statements = parseStatementList(state, true);

    let endLine: number;
    if (state.check("RBRACE")) {
      endLine = state.advance().line;
    } else {
      const { line, column } = state.positionAfterPrevious();
      const message = `Expected '}' to close the block opened at line ${openBrace.line} but found ${describeToken(state.peek())}`;
      state.report(SYN_MISSING_BRACE, message, line, column, true);
      endLine = state.previous().line;
    }

    return {
      kind: "Block",
      statements,
      endLine,
      line: openBrace.line,
      column: openBrace.column,
    };
  });
}
