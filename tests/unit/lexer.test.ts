/**
 * Phase 1 tests: the hand-written DFA lexer.
 */
import { describe, expect, it } from "vitest";
import { tokenize } from "../../src/compiler/lexer/lexer";
import { tokenCategory, type Token, type TokenType } from "../../src/compiler/lexer/tokenTypes";
import { formatDiagnostic } from "../../src/compiler/diagnostics/diagnostic";

/** Token types of `source`, without the final EOF. */
function typesOf(source: string): TokenType[] {
  return tokenize(source)
    .tokens.filter((t) => t.type !== "EOF")
    .map((t) => t.type);
}

/** Lexemes of `source`, without the final EOF. */
function lexemesOf(source: string): string[] {
  return tokenize(source)
    .tokens.filter((t) => t.type !== "EOF")
    .map((t) => t.lexeme);
}

/** Error codes reported for `source`, in order. */
function errorCodesOf(source: string): string[] {
  return tokenize(source).errors.map((e) => e.code);
}

/** Short "TYPE@line:col" form, handy for position checks. */
function at(token: Token): string {
  return `${token.type}@${token.line}:${token.column}`;
}

/** The manual's Section 5.5 sample program (while loop on line 7). */
const MANUAL_SAMPLE = `int x;
int y;
bool flag;
x = 10;
y = 0;
flag = true;
while (x > 0) {
    y = y + x;
    x = x - 1;
}
if (flag == true) {
    print y;
} else {
    print x;
}
`;

describe("lexer: basics", () => {
  it("empty input produces only EOF at 1:1", () => {
    const { tokens, errors } = tokenize("");
    expect(tokens).toEqual([{ type: "EOF", lexeme: "", line: 1, column: 1 }]);
    expect(errors).toEqual([]);
  });

  it("whitespace-only input produces only EOF, positioned after the whitespace", () => {
    const { tokens } = tokenize("  \t\n  ");
    expect(tokens.map(at)).toEqual(["EOF@2:3"]);
  });

  it("always ends with exactly one EOF token", () => {
    const { tokens } = tokenize("int x = 1;");
    expect(tokens.filter((t) => t.type === "EOF")).toHaveLength(1);
    expect(tokens[tokens.length - 1].type).toBe("EOF");
  });
});

describe("lexer: keywords and identifiers", () => {
  it.each([
    ["int", "KW_INT"],
    ["float", "KW_FLOAT"],
    ["bool", "KW_BOOL"],
    ["if", "KW_IF"],
    ["else", "KW_ELSE"],
    ["while", "KW_WHILE"],
    ["print", "KW_PRINT"],
    ["true", "BOOL_LITERAL"],
    ["false", "BOOL_LITERAL"],
  ])("keyword %s -> %s", (source, expected) => {
    expect(typesOf(source)).toEqual([expected]);
  });

  it.each(["intx", "iffy", "while_1", "printer", "truex", "falsey", "_int", "floats", "elseif"])(
    "keyword-prefixed word %s is one IDENTIFIER (longest match)",
    (source) => {
      expect(typesOf(source)).toEqual(["IDENTIFIER"]);
      expect(lexemesOf(source)).toEqual([source]);
    },
  );

  it("identifiers may contain underscores and digits", () => {
    expect(lexemesOf("_x a_b_1 __ x9 _9")).toEqual(["_x", "a_b_1", "__", "x9", "_9"]);
    expect(typesOf("_x a_b_1 __ x9 _9")).toEqual(Array(5).fill("IDENTIFIER"));
  });

  it("keywords are case-sensitive", () => {
    expect(typesOf("Int WHILE True")).toEqual(["IDENTIFIER", "IDENTIFIER", "IDENTIFIER"]);
  });

  it("words that are object properties (constructor, toString) are plain identifiers", () => {
    expect(typesOf("constructor toString __proto__")).toEqual(Array(3).fill("IDENTIFIER"));
  });
});

describe("lexer: operators and delimiters", () => {
  it.each([
    ["+", "PLUS"],
    ["-", "MINUS"],
    ["*", "STAR"],
    ["/", "SLASH"],
    ["%", "PERCENT"],
    ["<", "LT"],
    [">", "GT"],
    ["=", "ASSIGN"],
    ["!", "NOT"],
    ["{", "LBRACE"],
    ["}", "RBRACE"],
    ["(", "LPAREN"],
    [")", "RPAREN"],
    [";", "SEMICOLON"],
  ])("single-character %s -> %s", (source, expected) => {
    expect(typesOf(source)).toEqual([expected]);
  });

  it.each([
    ["<=", "LE"],
    [">=", "GE"],
    ["==", "EQ"],
    ["!=", "NE"],
    ["&&", "AND"],
    ["||", "OR"],
  ])("two-character %s -> %s", (source, expected) => {
    expect(typesOf(source)).toEqual([expected]);
    expect(lexemesOf(source)).toEqual([source]);
  });

  it("uses maximal munch for operator sequences", () => {
    expect(typesOf("<==")).toEqual(["LE", "ASSIGN"]);
    expect(typesOf("===")).toEqual(["EQ", "ASSIGN"]);
    expect(typesOf("!!x")).toEqual(["NOT", "NOT", "IDENTIFIER"]);
    expect(typesOf("a&&b||!c")).toEqual([
      "IDENTIFIER",
      "AND",
      "IDENTIFIER",
      "OR",
      "NOT",
      "IDENTIFIER",
    ]);
  });

  it("'< =' with a space is two tokens, not '<='", () => {
    expect(typesOf("< =")).toEqual(["LT", "ASSIGN"]);
  });

  it("tokens need no whitespace between them", () => {
    expect(typesOf("x=3.14;")).toEqual(["IDENTIFIER", "ASSIGN", "FLOAT_LITERAL", "SEMICOLON"]);
    expect(typesOf("if(x>=1){print-x;}")).toEqual([
      "KW_IF",
      "LPAREN",
      "IDENTIFIER",
      "GE",
      "INT_LITERAL",
      "RPAREN",
      "LBRACE",
      "KW_PRINT",
      "MINUS",
      "IDENTIFIER",
      "SEMICOLON",
      "RBRACE",
    ]);
  });
});

describe("lexer: number literals", () => {
  it("integers", () => {
    expect(typesOf("0 42 007 123456")).toEqual(Array(4).fill("INT_LITERAL"));
    expect(lexemesOf("0 42 007 123456")).toEqual(["0", "42", "007", "123456"]);
  });

  it("floats", () => {
    expect(typesOf("3.14 0.5 10.0")).toEqual(Array(3).fill("FLOAT_LITERAL"));
    expect(lexemesOf("3.14 0.5 10.0")).toEqual(["3.14", "0.5", "10.0"]);
  });

  it("a minus sign is a separate token (unary minus is handled by the parser)", () => {
    expect(typesOf("-5")).toEqual(["MINUS", "INT_LITERAL"]);
  });
});

describe("lexer: comments", () => {
  it("removes // line comments, including one at end of file with no newline", () => {
    expect(typesOf("x // the rest is ignored ; @ #\ny // last")).toEqual([
      "IDENTIFIER",
      "IDENTIFIER",
    ]);
  });

  it("removes /* */ block comments, even across lines", () => {
    const { tokens } = tokenize("a /* line 1\n line 2\n */ b");
    expect(tokens.map(at)).toEqual(["IDENTIFIER@1:1", "IDENTIFIER@3:5", "EOF@3:6"]);
  });

  it("handles stars inside block comments and the empty comment /**/", () => {
    expect(typesOf("/* ** / * */ x /**/ y /***/")).toEqual(["IDENTIFIER", "IDENTIFIER"]);
  });

  it("block comments do not nest: the first */ closes the comment", () => {
    expect(typesOf("/* /* */ x */")).toEqual(["IDENTIFIER", "STAR", "SLASH"]);
  });

  it("a single / is still division", () => {
    expect(typesOf("a / b")).toEqual(["IDENTIFIER", "SLASH", "IDENTIFIER"]);
  });

  it("a // inside a block comment does not matter", () => {
    expect(typesOf("/* // */ x")).toEqual(["IDENTIFIER"]);
  });
});

describe("lexer: line and column tracking", () => {
  it("tracks positions across lines", () => {
    const { tokens } = tokenize("int x;\n  x = 5;\n\nprint x;");
    expect(tokens.map(at)).toEqual([
      "KW_INT@1:1",
      "IDENTIFIER@1:5",
      "SEMICOLON@1:6",
      "IDENTIFIER@2:3",
      "ASSIGN@2:5",
      "INT_LITERAL@2:7",
      "SEMICOLON@2:8",
      "KW_PRINT@4:1",
      "IDENTIFIER@4:7",
      "SEMICOLON@4:8",
      "EOF@4:9",
    ]);
  });

  it("counts a tab as one column", () => {
    expect(tokenize("\tx").tokens.map(at)).toEqual(["IDENTIFIER@1:2", "EOF@1:3"]);
  });

  it("handles Windows CRLF line endings", () => {
    const { tokens } = tokenize("a\r\nb\r\n");
    expect(tokens.map(at)).toEqual(["IDENTIFIER@1:1", "IDENTIFIER@2:1", "EOF@3:1"]);
  });

  it("every token's lexeme appears in the source at its reported line and column", () => {
    const source = MANUAL_SAMPLE + "\n x @ 12. 1.2.3 9abc & | /* ok */ y // c\n\t3.14f\n/* open";
    const lines = source.split("\n");
    const { tokens } = tokenize(source);
    for (const token of tokens) {
      if (token.type === "EOF") continue;
      const lineText = lines[token.line - 1];
      expect(lineText.slice(token.column - 1).startsWith(token.lexeme), at(token)).toBe(true);
    }
  });

  it("tokenizes the manual sample program with the while loop on line 7", () => {
    const { tokens, errors } = tokenize(MANUAL_SAMPLE);
    expect(errors).toEqual([]);
    const whileToken = tokens.find((t) => t.type === "KW_WHILE");
    expect(whileToken && at(whileToken)).toBe("KW_WHILE@7:1");
    expect(tokens).toHaveLength(59); // 58 tokens + EOF
  });
});

describe("lexer: lexical errors", () => {
  it.each(["@", "#", "$", '"', "'", "`", ".", "~", "^", "[", "]", ",", "?", ":", "\\"])(
    "invalid character %s -> LEX001 with an ERROR token",
    (ch) => {
      const { tokens, errors } = tokenize(`x ${ch} y`);
      expect(tokens.map((t) => t.type)).toEqual(["IDENTIFIER", "ERROR", "IDENTIFIER", "EOF"]);
      expect(tokens[1].lexeme).toBe(ch);
      expect(errors).toHaveLength(1);
      expect(errors[0]).toMatchObject({
        phase: "lexical",
        severity: "error",
        code: "LEX001",
        line: 1,
        column: 3,
      });
    },
  );

  it("describes invisible and non-ASCII characters by code point", () => {
    expect(tokenize("\u0000").errors[0].message).toBe("Invalid character (U+0000)");
    expect(tokenize("é").errors[0].message).toBe("Invalid character 'é' (U+00E9)");
  });

  it("an emoji (two UTF-16 units) is ONE invalid-character error", () => {
    const { tokens, errors } = tokenize("x 😀 y");
    expect(errors).toHaveLength(1);
    expect(tokens[1]).toMatchObject({ type: "ERROR", lexeme: "😀" });
    expect(tokens[2]).toMatchObject({ type: "IDENTIFIER", column: 6 }); // emoji spans columns 3-4;
  });

  it("lone & and lone | -> LEX002, scanning continues", () => {
    const { tokens, errors } = tokenize("a & b | c");
    expect(tokens.map((t) => t.type)).toEqual([
      "IDENTIFIER",
      "ERROR",
      "IDENTIFIER",
      "ERROR",
      "IDENTIFIER",
      "EOF",
    ]);
    expect(errors.map((e) => e.code)).toEqual(["LEX002", "LEX002"]);
    expect(errors[0].message).toBe("Unexpected '&': did you mean '&&'?");
    expect(errors[1].message).toBe("Unexpected '|': did you mean '||'?");
  });

  it("'12.' (no digits after the dot) -> LEX003, then the ';' is still a token", () => {
    const { tokens, errors } = tokenize("x = 12.;");
    expect(tokens.map((t) => t.type)).toEqual([
      "IDENTIFIER",
      "ASSIGN",
      "ERROR",
      "SEMICOLON",
      "EOF",
    ]);
    expect(tokens[2].lexeme).toBe("12.");
    expect(errors[0]).toMatchObject({ code: "LEX003", line: 1, column: 5 });
    expect(errors[0].message).toBe(
      "Malformed number '12.': '.' must be followed by at least one digit",
    );
  });

  it("'1.2.3' is ONE malformed-number error token", () => {
    const { tokens, errors } = tokenize("1.2.3;");
    expect(tokens.map((t) => t.type)).toEqual(["ERROR", "SEMICOLON", "EOF"]);
    expect(tokens[0].lexeme).toBe("1.2.3");
    expect(errors.map((e) => e.code)).toEqual(["LEX003"]);
  });

  it("'3.14f' (letters glued to a float) is ONE malformed-number error token", () => {
    expect(lexemesOf("3.14f")).toEqual(["3.14f"]);
    expect(errorCodesOf("3.14f")).toEqual(["LEX003"]);
  });

  it("'9abc' is ONE invalid-identifier error token, not INT + IDENTIFIER", () => {
    const { tokens, errors } = tokenize("int 9abc;");
    expect(tokens.map((t) => t.type)).toEqual(["KW_INT", "ERROR", "SEMICOLON", "EOF"]);
    expect(tokens[1].lexeme).toBe("9abc");
    expect(errors[0].code).toBe("LEX004");
    expect(errors[0].message).toBe(
      "Invalid identifier '9abc': identifiers must start with a letter or '_', not a digit",
    );
    expect(lexemesOf("1_x")).toEqual(["1_x"]);
  });

  it("'.5' is not a float: invalid '.' then INT 5", () => {
    expect(typesOf(".5")).toEqual(["ERROR", "INT_LITERAL"]);
    expect(errorCodesOf(".5")).toEqual(["LEX001"]);
  });

  it("unterminated block comment -> LEX005 reported at the line/column where it started", () => {
    const { tokens, errors } = tokenize("int x;\n  /* never\n closed\n");
    expect(tokens.map(at)).toEqual([
      "KW_INT@1:1",
      "IDENTIFIER@1:5",
      "SEMICOLON@1:6",
      "ERROR@2:3",
      "EOF@4:1",
    ]);
    expect(tokens[3].lexeme).toBe("/*");
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ code: "LEX005", line: 2, column: 3 });
  });

  it("recovers after errors and reports every error in one pass", () => {
    const source = "int a = 5 @ 3;\nfloat b = 1.2.3;\nbool c = a & b;\nint 9x;\n/* end";
    const { tokens, errors } = tokenize(source);
    expect(errors.map((e) => `${e.code}@${e.line}:${e.column}`)).toEqual([
      "LEX001@1:11",
      "LEX003@2:11",
      "LEX002@3:12",
      "LEX004@4:5",
      "LEX005@5:1",
    ]);
    // Valid tokens around the errors are still produced.
    expect(tokens.filter((t) => t.type === "SEMICOLON")).toHaveLength(4);
    expect(tokens.filter((t) => t.type === "ERROR")).toHaveLength(5);
  });

  it("formats lexical errors in the manual's style", () => {
    const { errors } = tokenize("x;\n  y @ 1;");
    expect(formatDiagnostic(errors[0])).toBe(
      "[Line 2:5] Lexical Error LEX001: Invalid character '@'",
    );
  });

  it("never throws on any ASCII character", () => {
    let everyAscii = "";
    for (let code = 0; code < 128; code++) everyAscii += String.fromCharCode(code);
    expect(() => tokenize(everyAscii)).not.toThrow();
    expect(() => tokenize(everyAscii.split("").reverse().join(""))).not.toThrow();
  });
});

describe("token categories", () => {
  it("groups token types for the UI", () => {
    expect(tokenCategory("KW_WHILE")).toBe("keyword");
    expect(tokenCategory("IDENTIFIER")).toBe("identifier");
    expect(tokenCategory("FLOAT_LITERAL")).toBe("literal");
    expect(tokenCategory("BOOL_LITERAL")).toBe("literal");
    expect(tokenCategory("LE")).toBe("operator");
    expect(tokenCategory("AND")).toBe("operator");
    expect(tokenCategory("SEMICOLON")).toBe("delimiter");
    expect(tokenCategory("EOF")).toBe("eof");
    expect(tokenCategory("ERROR")).toBe("error");
  });
});
