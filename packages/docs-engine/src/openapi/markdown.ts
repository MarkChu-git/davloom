import type { EngineTranslator } from "../i18n/messages";
import type { ReferenceHost } from "./host";
import { isRefusal, refusalsOf, successOf, type Operation } from "./reference";
import type { RequestAccess, Requests } from "./requests";
import type { Field } from "./schema";

// One operation as Markdown: what its page shows (the request line, who may call it, its
// parameters, body and answers, and an example of both), as text a model reads without the page's
// code. For `llms-full.txt`, and for the button "Copy page as Markdown" in the page's language.

/** The marks between the words, which Chinese writes in full width and without spaces. */
const MARKS = { list: ", ", and: ", ", gap: " ", stop: ".", colon: ": ", open: " (", close: ")" };
const FULL_WIDTH: typeof MARKS = {
  list: "、",
  and: "，",
  gap: "",
  stop: "。",
  colon: "：",
  open: "（",
  close: "）",
};
const marksOf = ({ locale }: EngineTranslator) => (/^zh\b/i.test(locale) ? FULL_WIDTH : MARKS);

const accessSentence = (
  { scheme, auth, cookieNames = [] }: RequestAccess,
  t: EngineTranslator,
): string => {
  if (auth === undefined) return t("ref.access.other", { name: scheme });
  if (auth.in === "basic") return t("ref.access.basic");
  if (auth.in === "cookie") {
    const [name = auth.name, secure] = cookieNames;
    return secure === undefined
      ? t("ref.access.cookie", { name })
      : t("ref.access.cookieSecure", { name, secure });
  }
  // What comes before the key in the header, such as `Bearer`.
  let word = "";
  for (const part of auth.in === "header" ? auth.value : []) {
    if (typeof part !== "string") break;
    word += part;
  }
  word = word.trim();
  // The examples write the header in lower case; people know it by its capital.
  const name = auth.name === "authorization" ? "Authorization" : auth.name;
  return word === "" ? t(`ref.access.${auth.in}`, { name }) : t("ref.access.token", { name, word });
};

/**
 * Who may call an operation and what the call must send, a sentence for each security scheme.
 * Empty where the document does not say who may.
 */
export const accessText = (
  requests: Pick<Requests, "accessOf">,
  operation: Operation,
  t: EngineTranslator,
): string =>
  operation.isPublic
    ? operation.isAccessKnown
      ? t("ref.public")
      : ""
    : requests
        .accessOf(operation)
        .map((access) => accessSentence(access, t))
        .join(marksOf(t).gap);

/** A text of the document as part of a line. */
const onOneLine = (text: string): string =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .join(" ");

/** A code block, in a fence longer than any the code itself holds. */
const fence = (language: string, code: string): string => {
  const longest = Math.max(2, ...Array.from(code.matchAll(/`{3,}/g), ([marks]) => marks.length));
  const marks = "`".repeat(longest + 1);
  return `${marks}${language}\n${code}\n${marks}`;
};

/** An operation as Markdown: a level-one title, then a section for each part it has. */
export const operationMarkdown = (
  host: Pick<ReferenceHost, "requests" | "textOf" | "describe" | "accessOf">,
  operation: Operation,
  t: EngineTranslator,
): string => {
  const { requests, describe = (text: string) => text } = host;
  const marks = marksOf(t);
  const said = (text: string) => onOneLine(describe(text));
  const inBrackets = (text: string) => `${marks.open}${text}${marks.close}`;
  const after = (text: string) => (text === "" ? "" : `${marks.colon}${text}`);

  /** A list item for each field, and its own fields indented under it. */
  const linesOf = (fields: readonly Field[], depth = 0): string[] =>
    fields.flatMap((field) => {
      const facts = [field.type, ...(field.required ? [t("ref.required")] : [])].join(marks.and);
      const values = field.values.map((value) => `\`${value}\``).join(marks.list);
      const tail = [
        ...(field.description === undefined ? [] : [said(field.description)]),
        ...(values === "" ? [] : [`${t("ref.oneOf")}${marks.gap}${values}${marks.stop}`]),
      ].join(marks.gap);
      return [
        `${"  ".repeat(depth)}- \`${field.name}\`${inBrackets(facts)}${after(tail)}`,
        ...linesOf(field.children, depth + 1),
      ];
    });
  const section = (title: string, fields: readonly Field[]) =>
    fields.length === 0 ? [] : [`## ${title}`, linesOf(fields).join("\n")];

  const { body, otherBody, description } = operation;
  const { title, summary } = host.textOf?.(operation) ?? operation;
  const success = successOf(operation);
  const refusals = refusalsOf(operation);
  const curl = requests.samplesOf(operation).find(({ language }) => language === "curl");
  const parts = [
    `# ${title}`,
    summary === title ? "" : summary,
    `\`${operation.method} ${operation.path}\``,
    operation.isDeprecated ? t("ref.deprecated") : "",
    description === undefined ? "" : describe(description).trim(),
    host.accessOf?.(operation, t) ?? accessText(requests, operation, t),
    ...section(t("ref.pathParameters"), operation.pathParameters),
    ...section(t("ref.queryParameters"), operation.queryParameters),
    ...section(t("ref.headerParameters"), operation.headerParameters),
    ...section(t("ref.cookieParameters"), operation.cookieParameters),
    ...(body === undefined
      ? []
      : [
          `## ${t("ref.requestBody")}`,
          `${t("ref.bodyAsJson", { type: body.type })}${marks.stop}`,
          linesOf(body.fields).join("\n"),
        ]),
    ...(otherBody === undefined
      ? []
      : [
          `## ${t("ref.requestBody")}`,
          `${t("ref.bodyOther", { type: `\`${otherBody}\`` })}${marks.stop}`,
        ]),
    `## ${t("ref.responses")}`,
    operation.responses
      .map(
        ({ status, description: meaning, type }) =>
          `- \`${status}\`${after(said(meaning))}${type === undefined ? "" : inBrackets(type)}`,
      )
      .join("\n"),
    ...operation.responses
      .filter((response) => !isRefusal(operation, response))
      .flatMap(({ status, fields }) => section(t("ref.answerFields", { status }), fields)),
    ...refusals.flatMap(({ statuses, isOfAll, response: { type, fields } }) => {
      const heading = isOfAll
        ? t("ref.refusalBody")
        : t("ref.refusalBodyOf", { status: statuses.join(marks.list) });
      return section(`${heading}${inBrackets(type ?? "JSON")}`, fields);
    }),
    ...(curl === undefined ? [] : [`## ${t("ref.request")}`, fence("bash", curl.code)]),
    ...(success?.example === undefined
      ? []
      : [
          `## ${t("ref.response", { status: success.status })}`,
          fence("json", JSON.stringify(success.example, null, 2)),
        ]),
  ];
  return `${parts.filter((part) => part !== "").join("\n\n")}\n`;
};
