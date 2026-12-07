/**
 * Recursive-descent functions for the EXPRESSION rules of the grammar.
 *
 * There is one function per precedence level, from lowest (logicalOr) to
 * highest (primary). A function only calls the NEXT-higher level, so
 * operators of higher precedence end up deeper in the tree and are
 * evaluated first.
 *
 * Left-recursive rules such as `additive → additive "+" multiplicative` are
 * written as loops: `additive → multiplicative ( "+" multiplicative )*`.
 * Each loop iteration makes the tree built so far the LEFT child of the new
 * node, which gives left associativity: a - b - c  =  (a - b) - c.
 */
import type { BinaryOperator, ExpressionNode } from "../ast/astTypes";
import {
  SYN_CHAINED_RELATIONAL,
  SYN_EXPECTED_EXPRESSION,
  SYN_MISSING_PAREN,
} from "../diagnostics/errorCodes";
import type { Token, TokenType } from "../lexer/tokenTypes";
import { describeToken, type ParserState } from "./parserState";

const RELATIONAL_OPERATORS: readonly TokenType[] = ["LT", "GT", "LE", "GE"];

/** expression → logicalOr */
export function parseExpression(state: ParserState): ExpressionNode {
  return state.traced("expression", () => parseLogicalOr(state));
}

/** logicalOr → logicalAnd ( "||" logicalAnd )* */
export function parseLogicalOr(state: ParserState): ExpressionNode {
  return state.traced("logicalOr", () => {
    let left = parseLogicalAnd(state);
    while (state.match("OR")) {
      const operator = state.previous();
      const right = parseLogicalAnd(state);
      left = makeBinary(operator, left, right);
    }
    return left;
  });
}

/** logicalAnd → equality ( "&&" equality )* */
export function parseLogicalAnd(state: ParserState): ExpressionNode {
  return state.traced("logicalAnd", () => {
    let left = parseEquality(state);
    while (state.match("AND")) {
      const operator = state.previous();
      const right = parseEquality(state);
      left = makeBinary(operator, left, right);
    }
    return left;
  });
}

/** equality → relational ( ( "==" | "!=" ) relational )* */
export function parseEquality(state: ParserState): ExpressionNode {
  return state.traced("equality", () => {
    let left = parseRelational(state);
    while (state.match("EQ", "NE")) {
      const operator = state.previous();
      const right = parseRelational(state);
      left = makeBinary(operator, left, right);
    }
    return left;
  });
}

/**
 * relational → additive ( ( "<" | ">" | "<=" | ">=" ) additive )?
 *
 * Note the `?` (at most ONE operator), not `*`: relational operators are
 * non-associative, so `a < b < c` is a syntax error (SYN006).
 */
export function parseRelational(state: ParserState): ExpressionNode {
  return state.traced("relational", () => {
    const left = parseAdditive(state);
    if (!state.match(...RELATIONAL_OPERATORS)) {
      return left;
    }
    const operator = state.previous();
    const right = parseAdditive(state);
    if (state.checkAny(RELATIONAL_OPERATORS)) {
      throw state.errorAtCurrent(
        SYN_CHAINED_RELATIONAL,
        "Relational operators cannot be chained: use '&&' to combine comparisons, e.g. 'a < b && b < c'",
      );
    }
    return makeBinary(operator, left, right);
  });
}

/** additive → multiplicative ( ( "+" | "-" ) multiplicative )* */
export function parseAdditive(state: ParserState): ExpressionNode {
  return state.traced("additive", () => {
    let left = parseMultiplicative(state);
    while (state.match("PLUS", "MINUS")) {
      const operator = state.previous();
      const right = parseMultiplicative(state);
      left = makeBinary(operator, left, right);
    }
    return left;
  });
}

/** multiplicative → unary ( ( "*" | "/" | "%" ) unary )* */
export function parseMultiplicative(state: ParserState): ExpressionNode {
  return state.traced("multiplicative", () => {
    let left = parseUnary(state);
    while (state.match("STAR", "SLASH", "PERCENT")) {
      const operator = state.previous();
      const right = parseUnary(state);
      left = makeBinary(operator, left, right);
    }
    return left;
  });
}

/** unary → ( "!" | "-" ) unary | primary */
export function parseUnary(state: ParserState): ExpressionNode {
  return state.traced("unary", () => {
    if (state.match("NOT", "MINUS")) {
      const operator = state.previous();
      const operand = parseUnary(state);
      return {
        kind: "UnaryOp",
        operator: operator.type === "NOT" ? "!" : "-",
        operand,
        line: operator.line,
        column: operator.column,
      };
    }
    return parsePrimary(state);
  });
}

/**
 * primary → INT_LITERAL | FLOAT_LITERAL | "true" | "false"
 *         | IDENTIFIER | "(" expression ")"
 *
 * Parentheses only group: the inner expression is returned directly, so no
 * node is created for them.
 */
export function parsePrimary(state: ParserState): ExpressionNode {
  return state.traced("primary", () => {
    const token = state.peek();
    const position = { line: token.line, column: token.column };
    switch (token.type) {
      case "INT_LITERAL":
        state.advance();
        return { kind: "IntLiteral", value: Number(token.lexeme), raw: token.lexeme, ...position };
      case "FLOAT_LITERAL":
        state.advance();
        return {
          kind: "FloatLiteral",
          value: Number(token.lexeme),
          raw: token.lexeme,
          ...position,
        };
      case "BOOL_LITERAL":
        state.advance();
        return { kind: "BoolLiteral", value: token.lexeme === "true", ...position };
      case "IDENTIFIER":
        state.advance();
        return { kind: "Identifier", name: token.lexeme, ...position };
      case "LPAREN": {
        state.advance();
        const inner = parseExpression(state);
        state.expect("RPAREN", SYN_MISSING_PAREN, `to close '(' opened at line ${token.line}`);
        return inner;
      }
      default:
        throw state.errorAtCurrent(
          SYN_EXPECTED_EXPRESSION,
          `Expected an expression but found ${describeToken(token)}`,
        );
    }
  });
}

/** Builds a BinaryOp node, positioned at its operator token. */
function makeBinary(operator: Token, left: ExpressionNode, right: ExpressionNode): ExpressionNode {
  return {
    kind: "BinaryOp",
    operator: toBinaryOperator(operator.type),
    left,
    right,
    line: operator.line,
    column: operator.column,
  };
}

/** Maps an operator token type to the operator symbol stored in the AST. */
function toBinaryOperator(type: TokenType): BinaryOperator {
  switch (type) {
    case "PLUS":
      return "+";
    case "MINUS":
      return "-";
    case "STAR":
      return "*";
    case "SLASH":
      return "/";
    case "PERCENT":
      return "%";
    case "LT":
      return "<";
    case "GT":
      return ">";
    case "LE":
      return "<=";
    case "GE":
      return ">=";
    case "EQ":
      return "==";
    case "NE":
      return "!=";
    case "AND":
      return "&&";
    case "OR":
      return "||";
    default:
      throw new Error(`Internal error: ${type} is not a binary operator`);
  }
}
