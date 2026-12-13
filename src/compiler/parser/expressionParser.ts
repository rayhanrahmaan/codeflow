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
 *
 * The C, C++ and Java modes (LanguageRules.extendedSyntax) add three levels:
 *   assignExpr (lowest, right-associative)  `=  +=  -=  *=  /=  %=`
 *   prefix `++ --` in `unary`, and postfix `x++ x--` in `postfix` (highest)
 * and make the relational operators left-associative, as in C.
 */
import {
  SCANNER_METHODS,
  type AssignOperator,
  type AssignTarget,
  type BinaryOperator,
  type CallNode,
  type ExpressionNode,
  type ScannerMethod,
  type UpdateOperator,
} from "../ast/astTypes";
import {
  SYN_CHAINED_RELATIONAL,
  SYN_EXPECTED_EXPRESSION,
  SYN_INVALID_ASSIGNMENT_TARGET,
  SYN_MALFORMED_ARRAY,
  SYN_MISSING_PAREN,
} from "../diagnostics/errorCodes";
import { charLiteralValue } from "../lexer/characters";
import type { Token, TokenType } from "../lexer/tokenTypes";
import { C_IO_FUNCTIONS } from "./ioParser";
import { STREAM_NAMES } from "./streamParser";
import { describeToken, type ParseError, type ParserState } from "./parserState";

const RELATIONAL_OPERATORS: readonly TokenType[] = ["LT", "GT", "LE", "GE"];

/** Assignment operator tokens and the operator each one stands for. */
const ASSIGN_OPERATORS: ReadonlyMap<TokenType, AssignOperator> = new Map<TokenType, AssignOperator>(
  [
    ["ASSIGN", "="],
    ["PLUS_ASSIGN", "+="],
    ["MINUS_ASSIGN", "-="],
    ["STAR_ASSIGN", "*="],
    ["SLASH_ASSIGN", "/="],
    ["PERCENT_ASSIGN", "%="],
  ],
);

/**
 * expression → logicalOr       (mini)
 * expression → assignExpr      (C, C++, Java)
 */
export function parseExpression(state: ParserState): ExpressionNode {
  return state.traced("expression", () =>
    state.rules.extendedSyntax ? parseAssignExpr(state) : parseLogicalOr(state),
  );
}

/**
 * assignExpr → logicalOr ( ( "=" | "+=" | "-=" | "*=" | "/=" | "%=" ) assignExpr )?
 *
 * Right-associative: `a = b = 0` is `a = (b = 0)`, because the right side
 * calls assignExpr again. The left side must be a variable (SYN008).
 */
export function parseAssignExpr(state: ParserState): ExpressionNode {
  return state.traced("assignExpr", () => {
    const left = parseLogicalOr(state);
    const operator = ASSIGN_OPERATORS.get(state.peek().type);
    if (operator === undefined) {
      return left;
    }
    const operatorToken = state.peek();
    const target = requireVariable(state, left, `the left side of '${operator}'`);
    state.advance();
    const value = parseAssignExpr(state);
    return {
      kind: "AssignExpr",
      operator,
      target,
      value,
      line: operatorToken.line,
      column: operatorToken.column,
    };
  });
}

/**
 * Checks that `node` is a variable or an array element, the only things that
 * can be assigned or incremented. Otherwise reports SYN008 at the current
 * token and throws.
 */
function requireVariable(state: ParserState, node: ExpressionNode, what: string): AssignTarget {
  if (node.kind === "Identifier" || node.kind === "Index") {
    return node;
  }
  throw state.errorAtCurrent(
    SYN_INVALID_ASSIGNMENT_TARGET,
    `Invalid assignment target: ${what} must be a variable`,
  );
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
 * relational → additive ( ( "<" | ">" | "<=" | ">=" ) additive )?     (mini)
 * relational → additive ( ( "<" | ">" | "<=" | ">=" ) additive )*     (C, C++, Java)
 *
 * In mini, note the `?` (at most ONE operator), not `*`: relational
 * operators are non-associative, so `a < b < c` is a syntax error (SYN006).
 * C, C++ and Java follow C: left-associative, `(a < b) < c`; the semantic
 * analyzer then decides whether the types allow it.
 */
export function parseRelational(state: ParserState): ExpressionNode {
  if (state.rules.extendedSyntax) {
    return state.traced("relational", () =>
      parseLeftAssociative(state, RELATIONAL_OPERATORS, parseShiftOperand),
    );
  }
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

/**
 * An additive expression that may not be followed by `<<` or `>>` (C++):
 * shifts exist only in cout and cin statements (UNS001 elsewhere).
 */
function parseShiftOperand(state: ParserState): ExpressionNode {
  const operand = parseAdditive(state);
  if (state.checkAny(["LSHIFT", "RSHIFT"])) {
    const hint = "they can only follow cout and cin";
    throw state.unsupported("The shift operators '<<' and '>>' in expressions", "are", hint);
  }
  return operand;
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

/** `operand ( op operand )*` for the given operators: a left-associative level. */
function parseLeftAssociative(
  state: ParserState,
  operators: readonly TokenType[],
  parseOperand: (state: ParserState) => ExpressionNode,
): ExpressionNode {
  let left = parseOperand(state);
  while (state.match(...operators)) {
    const operator = state.previous();
    const right = parseOperand(state);
    left = makeBinary(operator, left, right);
  }
  return left;
}

/**
 * unary → ( "!" | "-" ) unary | primary                         (mini)
 * unary → ( "!" | "-" ) unary | ( "++" | "--" ) unary | postfix (C, C++, Java)
 */
export function parseUnary(state: ParserState): ExpressionNode {
  return state.traced("unary", () => {
    if (state.rules.extendedSyntax && state.match("INCREMENT", "DECREMENT")) {
      const operator = state.previous();
      const operand = parseUnary(state);
      const target = requireVariable(state, operand, `the operand of '${operator.lexeme}'`);
      return makeUpdate(operator, target, true);
    }
    if (state.rules.pointerSyntax && state.checkAny(["STAR", "AMPERSAND"])) {
      throw pointerOperatorError(state);
    }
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
    return state.rules.extendedSyntax ? parsePostfix(state) : parsePrimary(state);
  });
}

/**
 * postfix → primary ( "[" expression "]" | "++" | "--" )*   (C, C++, Java)
 * Only an array variable can be indexed, and only once (one dimension).
 */
export function parsePostfix(state: ParserState): ExpressionNode {
  return state.traced("postfix", () => {
    let node = parsePrimary(state);
    while (state.checkAny(["INCREMENT", "DECREMENT", "LBRACKET"])) {
      if (state.check("LBRACKET")) {
        node = parseIndex(state, node);
        continue;
      }
      const target = requireVariable(state, node, `the operand of '${state.peek().lexeme}'`);
      const operator = state.advance();
      node = makeUpdate(operator, target, false);
    }
    return node;
  });
}

/** `array "[" expression "]"`, after `array` was parsed. The current token is '['. */
function parseIndex(state: ParserState, array: ExpressionNode): ExpressionNode {
  if (array.kind === "Index") {
    throw state.unsupported("Multi-dimensional arrays");
  }
  if (array.kind !== "Identifier") {
    throw state.errorAtCurrent(
      SYN_MALFORMED_ARRAY,
      "Only an array variable can be indexed with '[ ]'",
    );
  }
  state.advance(); // "["
  const index = parseExpression(state);
  state.expect("RBRACKET", SYN_MALFORMED_ARRAY, `to close the index of '${array.name}'`);
  return { kind: "Index", array, index, line: array.line, column: array.column };
}

/** call → IDENTIFIER "(" ( expression ( "," expression )* )? ")"   (current token is '(') */
function parseCall(state: ParserState, name: Token): CallNode {
  return state.traced("call", () => {
    state.advance(); // "("
    const args: ExpressionNode[] = [];
    if (!state.check("RPAREN")) {
      do {
        args.push(parseExpression(state));
      } while (state.match("COMMA"));
    }
    state.expect("RPAREN", SYN_MISSING_PAREN, `to close the call of '${name.lexeme}'`);
    return { kind: "Call", callee: name.lexeme, args, line: name.line, column: name.column };
  });
}

/**
 * memberAccess → IDENTIFIER "." "length"                     (array length)
 *              | IDENTIFIER "." scannerMethod "(" ")"       (sc.nextInt(), ...)
 *              | "Main" "." call                            (Main.f(x))
 * (Java; the current token is '.'.) Any other use of '.' is UNS001.
 */
function parseMemberAccess(state: ParserState, object: Token): ExpressionNode {
  return state.traced("memberAccess", () => {
    state.advance(); // "."
    const member = state.expect("IDENTIFIER", SYN_EXPECTED_EXPRESSION, `after '${object.lexeme}.'`);
    const position = { line: object.line, column: object.column };
    const name = member.lexeme;
    if (name === "length" && !state.check("LPAREN")) {
      const array = { kind: "Identifier" as const, name: object.lexeme, ...position };
      return { kind: "ArrayLength", array, ...position };
    }
    if (isScannerMethod(name) && state.check("LPAREN")) {
      state.advance();
      state.expect(
        "RPAREN",
        SYN_MISSING_PAREN,
        `after '${object.lexeme}.${name}(': Scanner methods take no arguments`,
      );
      return { kind: "ScannerRead", scanner: object.lexeme, method: name, ...position };
    }
    if (object.lexeme === "Main" && state.check("LPAREN")) {
      return parseCall(state, member);
    }
    throw memberAccessError(state, object.lexeme, name, member);
  });
}

function isScannerMethod(name: string): name is ScannerMethod {
  return Object.hasOwn(SCANNER_METHODS, name);
}

/** UNS001 for a use of '.' outside the subset (System.out in an expression, other methods). */
function memberAccessError(
  state: ParserState,
  object: string,
  member: string,
  at: Token,
): ParseError {
  if (object === "System") {
    const hint = "call System.out.println as a statement of its own";
    return state.unsupported(`System.${member} inside an expression`, "is", hint, at);
  }
  if (
    ["next", "nextLine", "nextLong", "nextChar", "hasNext", "hasNextInt", "close"].includes(member)
  ) {
    const hint = "use nextInt(), nextDouble(), nextFloat() or nextBoolean()";
    return state.unsupported(`The Scanner method ${member}()`, "is", hint, at);
  }
  const hint = "only array.length, Scanner methods and Main.method() use '.'";
  return state.unsupported(
    `Fields and methods of objects ('${object}.${member}')`,
    "are",
    hint,
    at,
  );
}

/** Builds an UpdateExpr node (`++x`, `x--`, ...), positioned at the operator. */
function makeUpdate(operator: Token, target: AssignTarget, prefix: boolean): ExpressionNode {
  const symbol: UpdateOperator = operator.type === "INCREMENT" ? "++" : "--";
  return {
    kind: "UpdateExpr",
    operator: symbol,
    prefix,
    target,
    line: operator.line,
    column: operator.column,
  };
}

/** Type keywords that, right after '(', mean a cast such as `(double) x` (unsupported). */
const CAST_TYPES: readonly TokenType[] = [
  "KW_INT",
  "KW_FLOAT",
  "KW_DOUBLE",
  "KW_CHAR",
  "KW_BOOL",
  "KW_VOID",
];

function isCastType(type: TokenType): boolean {
  return CAST_TYPES.includes(type);
}

/**
 * Skips `( type )` of a rejected cast, so that recovery does not restart at
 * the type keyword as if it began a declaration.
 */
function skipCast(state: ParserState): void {
  state.skipToken();
  state.skipToken();
  if (state.check("RPAREN")) state.skipToken();
}

/**
 * C++: UNS001 for `cout`, `cin` or `endl` inside an expression, and for any
 * other `std::` name (`std::string`, `std::max`, ...). Null otherwise.
 */
function stdNameError(state: ParserState): ParseError | null {
  if (!state.rules.stdNamespace) return null;
  const token = state.peek();
  const qualified = token.lexeme === "std" && state.peekAhead(1).type === "SCOPE";
  const name = qualified ? state.peekAhead(2).lexeme : token.lexeme;
  if (STREAM_NAMES.includes(name)) {
    const hint = "use cout and cin only as statements of their own";
    return state.unsupported(`${name} inside an expression`, "is", hint);
  }
  if (!qualified) return null;
  const hint = "only std::cout, std::cin and std::endl are";
  return state.unsupported(`The name std::${name}`, "is", hint);
}

/** UNS001 for a prefix `*` (dereference) or `&` (address-of) outside scanf (C, C++). */
function pointerOperatorError(state: ParserState): ParseError {
  if (state.check("STAR")) {
    return state.unsupported("Pointers (the '*' dereference operator)");
  }
  const hint = "'&' is only allowed before a variable in scanf";
  return state.unsupported("Pointers and the address-of operator '&'", "are", hint);
}

/**
 * primary → INT_LITERAL | FLOAT_LITERAL | "true" | "false"
 *         | IDENTIFIER | "(" expression ")"
 *         | CHAR_LITERAL | call                (C, C++, Java)
 *         | memberAccess                       (Java)
 *
 * A STRING_LITERAL here is UNS001: strings can only be printed.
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
      case "CHAR_LITERAL":
        state.advance();
        return {
          kind: "CharLiteral",
          value: charLiteralValue(token.lexeme),
          raw: token.lexeme,
          ...position,
        };
      case "STRING_LITERAL":
        throw state.unsupported("String values", "are", "a string literal can only be printed");
      case "IDENTIFIER": {
        const wordError = state.unsupportedWord() ?? stdNameError(state);
        if (wordError !== null) throw wordError;
        if (state.rules.io === "printf" && C_IO_FUNCTIONS.includes(token.lexeme)) {
          const hint = `call ${token.lexeme} as a statement of its own`;
          throw state.unsupported(`${token.lexeme} inside an expression`, "is", hint);
        }
        state.advance();
        if (state.rules.extendedSyntax && state.check("LPAREN")) {
          return parseCall(state, token);
        }
        if (state.check("DOT")) {
          return parseMemberAccess(state, token);
        }
        return { kind: "Identifier", name: token.lexeme, ...position };
      }
      case "LPAREN": {
        if (state.rules.extendedSyntax && isCastType(state.peekAhead(1).type)) {
          const error = state.unsupported("Casts", "are", "write 1.0 * x to get a double");
          skipCast(state);
          throw error;
        }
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
export function makeBinary(
  operator: Token,
  left: ExpressionNode,
  right: ExpressionNode,
): ExpressionNode {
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
