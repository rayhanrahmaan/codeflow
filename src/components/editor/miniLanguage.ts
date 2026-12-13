/**
 * CodeMirror extensions for the source editor (every language mode).
 *
 * 1. Syntax highlighting with OUR lexer (no built-in C/Java mode): a
 *    ViewPlugin calls `tokenize(text, language)` on the document and colors
 *    each token by its category. Words the parser treats as keywords but
 *    the lexer leaves as identifiers (`class`, `using`, ...) come from the
 *    compiler's `isContextualKeyword` and get the keyword color. Text BETWEEN tokens can only be whitespace or comments
 *    (the lexer discards those), so gaps are given the comment color.
 * 2. A highlighted line, set from React (hovering a token, AST node, TAC
 *    instruction, ... highlights its source line).
 */
import { RangeSetBuilder, StateEffect, StateField, type Text } from "@codemirror/state";
import {
  Decoration,
  EditorView,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view";
import {
  isContextualKeyword,
  tokenCategory,
  tokenize,
  type Language,
  type Token,
  type TokenCategory,
  type TokenType,
} from "../../compiler";
import { positionOf } from "./editorPositions";

/** One mark decoration (CSS class) per token category. Styles are in index.css. */
const TOKEN_MARKS: Record<TokenCategory, Decoration> = {
  keyword: Decoration.mark({ class: "tok-keyword" }),
  identifier: Decoration.mark({ class: "tok-identifier" }),
  literal: Decoration.mark({ class: "tok-literal" }),
  operator: Decoration.mark({ class: "tok-operator" }),
  delimiter: Decoration.mark({ class: "tok-delimiter" }),
  eof: Decoration.mark({ class: "" }),
  error: Decoration.mark({ class: "tok-error" }),
};
const COMMENT_MARK = Decoration.mark({ class: "tok-comment" });

/** Finer colors than the category: type names (cyan) and true/false (pink). */
const SPECIAL_MARKS: Partial<Record<TokenType, Decoration>> = {
  KW_INT: Decoration.mark({ class: "tok-type" }),
  KW_FLOAT: Decoration.mark({ class: "tok-type" }),
  KW_BOOL: Decoration.mark({ class: "tok-type" }),
  KW_DOUBLE: Decoration.mark({ class: "tok-type" }),
  KW_CHAR: Decoration.mark({ class: "tok-type" }),
  KW_VOID: Decoration.mark({ class: "tok-type" }),
  BOOL_LITERAL: Decoration.mark({ class: "tok-boolean" }),
};

/** The mark for one token: special type, contextual keyword, or its category. */
function markOf(token: Token, language: Language): Decoration {
  if (isContextualKeyword(token, language)) return TOKEN_MARKS.keyword;
  return SPECIAL_MARKS[token.type] ?? TOKEN_MARKS[tokenCategory(token.type)];
}

/** Builds the highlighting decorations for the whole document, lexed as `language`. */
export function buildTokenDecorations(doc: Text, language: Language = "mini"): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const { tokens } = tokenize(doc.toString(), language);
  let cursor = 0; // end of the previous token
  for (const token of tokens) {
    if (token.type === "EOF") break;
    const from = positionOf(doc, token.line, token.column);
    const to = Math.min(from + token.lexeme.length, doc.length);
    if (from > cursor) builder.add(cursor, from, COMMENT_MARK);
    if (to > from) builder.add(from, to, markOf(token, language));
    cursor = Math.max(cursor, to);
  }
  if (cursor < doc.length) builder.add(cursor, doc.length, COMMENT_MARK);
  return builder.finish();
}

/** Highlighting for one language mode: re-runs our lexer whenever the document changes. */
export function languageHighlighting(language: Language) {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = buildTokenDecorations(view.state.doc, language);
      }
      update(update: ViewUpdate): void {
        if (update.docChanged) {
          this.decorations = buildTokenDecorations(update.state.doc, language);
        }
      }
    },
    { decorations: (plugin) => plugin.decorations },
  );
}

/** Highlighting for the mini-language. */
export const miniLanguageHighlighting = languageHighlighting("mini");

/** Effect: highlight this source line (or none, with null). */
export const setHighlightedLine = StateEffect.define<number | null>();

const HIGHLIGHTED_LINE = Decoration.line({ class: "cm-linked-line" });

/** Holds the line decoration for the cross-highlighted line. */
export const highlightedLineField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(decorations, transaction) {
    let result = decorations.map(transaction.changes);
    for (const effect of transaction.effects) {
      if (effect.is(setHighlightedLine)) {
        const line = effect.value;
        const doc = transaction.state.doc;
        result =
          line === null || line < 1 || line > doc.lines
            ? Decoration.none
            : Decoration.set([HIGHLIGHTED_LINE.range(doc.line(line).from)]);
      }
    }
    return result;
  },
  provide: (field) => EditorView.decorations.from(field),
});
