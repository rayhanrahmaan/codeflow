/**
 * Recursive-descent functions for the STATEMENT rules of the grammar.
 * One function per rule; each JSDoc quotes the production it implements.
 * The full grammar is in docs/grammar.md.
 */
import type {
  AssignNode,
  BlockNode,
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

/**
 * statement → declaration | assignment | ifStatement | whileStatement
 *           | printStatement | block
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
        return parseDeclaration(state);
      case "IDENTIFIER":
        return parseAssignment(state);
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
        throw state.errorAtCurrent(
          SYN_INVALID_STATEMENT_START,
          `Unexpected ${describeToken(token)}: a statement must start with a type, a variable name, 'if', 'while', 'print' or '{'`,
        );
    }
  });
}

/** declaration → type IDENTIFIER ( "=" expression )? ";" */
export function parseDeclaration(state: ParserState): VarDeclNode {
  return state.traced("declaration", () => {
    const typeToken = state.peek();
    const varType = parseType(state);
    const nameToken = state.expect(
      "IDENTIFIER",
      SYN_MALFORMED_DECLARATION_OR_ASSIGNMENT,
      `after type '${varType}'`,
    );
    const initializer = state.match("ASSIGN") ? parseExpression(state) : null;
    state.expect("SEMICOLON", SYN_MISSING_SEMICOLON, `after declaration of '${nameToken.lexeme}'`);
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

/** type → "int" | "float" | "bool"   (only called when the current token is a type keyword) */
export function parseType(state: ParserState): TypeName {
  return state.traced("type", () => {
    const token = state.advance();
    switch (token.type) {
      case "KW_FLOAT":
        return "float";
      case "KW_BOOL":
        return "bool";
      default:
        return "int";
    }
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
    state.expect("SEMICOLON", SYN_MISSING_SEMICOLON, `after assignment to '${nameToken.lexeme}'`);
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
    state.expect("SEMICOLON", SYN_MISSING_SEMICOLON, "after print statement");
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
