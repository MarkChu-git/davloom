import { createCodeLanguage, type CodeLanguageToken } from "@astryxdesign/core/CodeBlock";

/**
 * Whether a command begins at `position`: at the start of the code, on a new line that does not
 * continue the line above with a trailing `\`, after a pipe, `&&`, `||`, `;` or `(`, or after a
 * keyword such as `then`.
 */
const startsCommand = (code: string, position: number): boolean => {
  const before = (from: number): number => {
    let index = from;
    while (index >= 0 && (code[index] === " " || code[index] === "\t")) index -= 1;
    return index;
  };
  const index = before(position - 1);
  if (index < 0) return true;
  const previous = code[index];
  if (previous === "\n") {
    const above = before(index - 1);
    return above < 0 || code[above] !== "\\";
  }
  if (previous !== undefined && "|;&(".includes(previous)) return true;
  const word = /[a-z]+$/.exec(code.slice(0, index + 1));
  return (
    word !== null &&
    COMMAND_KEYWORDS.has(word[0]) &&
    !/[\w-]/.test(code[index - word[0].length] ?? " ")
  );
};

/** Keywords that a command follows: `if cmd`, `then cmd`, `while cmd`. */
const COMMAND_KEYWORDS = new Set(["if", "then", "else", "elif", "while", "until", "do"]);

const KEYWORDS = new Set([
  "if",
  "then",
  "else",
  "elif",
  "fi",
  "for",
  "do",
  "done",
  "while",
  "until",
  "case",
  "esac",
  "in",
  "function",
  "return",
  "exit",
  "export",
  "local",
  "source",
]);

/** One rule: text at the current position that matches `regex` paints as `type`. */
const RULES: ReadonlyArray<{ type: string; regex: RegExp }> = [
  { type: "comment", regex: /#[^\n]*/y },
  { type: "string", regex: /"(?:[^"\\]|\\[\s\S])*"/y },
  { type: "string", regex: /'[^']*'/y },
  { type: "variable", regex: /\$\{[^}]*\}|\$[A-Za-z_]\w*|\$[0-9@#?*!$-]/y },
  { type: "property", regex: /[A-Za-z_]\w*(?==)/y },
  { type: "attribute", regex: /(?<=\s)--?[A-Za-z][\w-]*/y },
  { type: "constant", regex: /<[A-Za-z][\w-]*>/y },
  { type: "number", regex: /\b\d+(?:\.\d+)?\b/y },
  { type: "operator", regex: /&&|\|\||[|&;<>]|\$\(/y },
  { type: "punctuation", regex: /[=(){}[\]\\]/y },
];

const WORD = /[^\s"'$#|&;<>(){}[\]\\=]+/y;

/**
 * Tokens for shell snippets: the command each line runs, its flags, strings, variables, NAME=value
 * assignments, `<placeholders>`, operators and comments. Astryx's own bash grammar paints only
 * strings, operators and a list of keywords, so a one-line `docker compose up -d` stays one color.
 */
export const tokenizeShell = (code: string): CodeLanguageToken[] => {
  const tokens: CodeLanguageToken[] = [];
  let position = 0;
  while (position < code.length) {
    const next = code[position];
    if (next === undefined || /\s/.test(next)) {
      position += 1;
      continue;
    }
    const rule = RULES.find(({ regex }) => {
      regex.lastIndex = position;
      return regex.test(code);
    });
    if (rule !== undefined) {
      const end = rule.regex.lastIndex;
      tokens.push({ type: rule.type, start: position, end });
      position = end;
      continue;
    }
    WORD.lastIndex = position;
    const word = WORD.exec(code);
    const end = word === null ? position + 1 : position + word[0].length;
    const text = code.slice(position, end);
    if (KEYWORDS.has(text)) tokens.push({ type: "keyword", start: position, end });
    else if (startsCommand(code, position)) tokens.push({ type: "function", start: position, end });
    position = end;
  }
  return tokens;
};

/** The language for ```bash, ```sh, ```shell and ```zsh fences and `language={shell}`. */
export const shell = createCodeLanguage({
  name: "bash",
  identifiers: ["bash", "sh", "shell", "zsh", "console"],
  fileExtensions: ["sh", "bash", "zsh"],
  tokenize: tokenizeShell,
});
