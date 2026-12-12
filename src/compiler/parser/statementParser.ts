/**
 * Recursive-descent functions for the STATEMENT rules of the grammar.
 * One function per rule; each JSDoc quotes the production it implements.
 * The full grammar is in docs/grammar.md.
 */
import type {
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
  IfNode,
  PrintNode,
  ProgramNode,
  StatementNode,
  TypeName,
  VarDeclNode,
  WhileNode,
} from "../ast/astTypes";
import {
  SYN_INVALID_STATEMENT_START,
  SYN_MALFORMED_DECLARATION_OR_ASSIGNMENT,
  SYN_MISSING_BRACE,
  SYN_MISSING_PAREN,
  SYN_MISSING_SEMICOLON,
} from "../diagnostics/errorCodes";
import { parseExpression } from "./expressionParser";
import type { Token, TokenType } from "../lexer/tokenTypes";
import { describeToken, ParseError, type ParserState } from "./parserState";
import { synchronize } from "./recovery";

/** program → statement* EOF */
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
    try {
      statements.push(parseStatement(state));
    } catch (error) {
      if (!(error instanceof ParseError)) {
        throw error; // a real bug, not a syntax error: do not hide it
      }
      synchronize(state, statementStart);
    }
  }
  return statements;
}

/** Type keywords that start a declaration (char and double exist only outside mini). */
const TYPE_KEYWORDS: readonly TokenType[] = [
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
        return parseDeclaration(state);
      case "IDENTIFIER":
        return state.rules.extendedSyntax
          ? parseExpressionStatement(state)
          : parseAssignment(state);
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

/** The "what may start a statement" hint of SYN005, for the current mode. */
function statementStartHint(state: ParserState): string {
  return state.rules.extendedSyntax
    ? "a statement must start with a type, a variable name, 'if', 'while', 'do', 'for', 'break', 'continue' or '{'"
    : "a statement must start with a type, a variable name, 'if', 'while', 'print' or '{'";
}

/**
 * declaration → type IDENTIFIER ( "=" expression )? ";"                 (mini)
 * declaration → type declarator ( "," declarator )* ";"                 (C, C++, Java)
 * declarator  → IDENTIFIER ( "=" expression )?
 *
 * One variable gives a VarDecl node, several give a DeclList node.
 */
export function parseDeclaration(state: ParserState): VarDeclNode | DeclListNode {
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

/** The variable names of a declaration, in order. */
function declarationNames(declaration: VarDeclNode | DeclListNode): string[] {
  return declaration.kind === "VarDecl"
    ? [declaration.name]
    : declaration.declarations.map((item) => item.name);
}

/**
 * `type declarator ( "," declarator )*` without the final ';' (shared by
 * declarations and the init part of `for`). The current token is the type.
 */
function parseDeclarators(state: ParserState): VarDeclNode | DeclListNode {
  const typeToken = state.peek();
  const varType = parseType(state);
  const declarations = [parseDeclarator(state, varType, typeToken)];
  while (state.match("COMMA")) {
    declarations.push(parseDeclarator(state, varType, state.peek()));
  }
  if (declarations.length === 1) {
    return declarations[0];
  }
  return { kind: "DeclList", declarations, line: typeToken.line, column: typeToken.column };
}

/**
 * declarator → IDENTIFIER ( "=" expression )?
 * The first declarator is positioned at the type keyword (as in mini), the
 * others at their own name.
 */
function parseDeclarator(state: ParserState, varType: TypeName, position: Token): VarDeclNode {
  return state.traced("declarator", () => {
    const nameToken = state.expect(
      "IDENTIFIER",
      SYN_MALFORMED_DECLARATION_OR_ASSIGNMENT,
      `after type '${varType}'`,
    );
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
  if (expression.kind === "AssignExpr" && expression.operator === "=") {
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
