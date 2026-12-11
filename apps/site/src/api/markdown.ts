import type { Locale } from "../i18n/locale";
import { apiText } from "../i18n/messages/api";
import { operationText } from "../i18n/messages/content";
import { SECURE_PREFIX, SESSION_COOKIE, curlOf } from "./requests";
import { refusalOf, successOf, type Field, type Operation } from "./spec";

// One operation of the API as Markdown: what the reference page shows (the request line, who may
// call it, its parameters, body and answers, and an example of both), as text a model reads
// without the page's code. English for llms-full.txt; the page's own language for its button
// "Copy page as Markdown".

const SECURE = `\`${SECURE_PREFIX}${SESSION_COOKIE}\``;
const PLAIN = `\`${SESSION_COOKIE}\``;

/** The words of the Markdown, by language. */
const WORDS = {
  en: {
    required: "required",
    oneOf: "One of: ",
    list: ", ",
    and: ", ",
    gap: " ",
    public: "No sign-in needed.",
    session: `Sign-in required: send the session cookie you got when signing in. Its name is ${SECURE} when the address of your instance starts with https://, and ${PLAIN} when it starts with http://.`,
    pathParameters: "Path parameters",
    queryParameters: "Query parameters",
    requestBody: "Request body",
    bodyAsJson: (type: string) => `JSON body of type ${type}.`,
    responses: "Responses",
    answerFields: (status: string) => `Fields of the answer (${status})`,
    refusalBody: (type: string) => `Body of a refusal (${type})`,
    request: "Example request",
    response: (status: string) => `Example response (${status})`,
    stop: ".",
    colon: ": ",
    open: " (",
    close: ")",
  },
  "zh-CN": {
    required: "必填",
    oneOf: "可取值：",
    list: "、",
    and: "，",
    gap: "",
    public: "无需登录。",
    session: `需要先登录：请带上登录时得到的会话 Cookie。实例地址以 https:// 开头时，它的名称是 ${SECURE}；以 http:// 开头时，名称是 ${PLAIN}。`,
    pathParameters: "路径参数",
    queryParameters: "查询参数",
    requestBody: "请求体",
    bodyAsJson: (type: string) => `JSON 请求体，类型为 ${type}。`,
    responses: "响应",
    answerFields: (status: string) => `响应字段（${status}）`,
    refusalBody: (type: string) => `请求被拒绝时返回的内容（${type}）`,
    request: "请求示例",
    response: (status: string) => `响应示例（${status}）`,
    stop: "。",
    colon: "：",
    open: "（",
    close: "）",
  },
} satisfies Record<Locale, unknown>;

type Words = (typeof WORDS)[Locale];

const fence = (language: string, code: string) => `\`\`\`${language}\n${code}\n\`\`\``;

/** A list item for each field, and its own fields indented under it. */
const fieldLines = (fields: readonly Field[], words: Words, locale: Locale, depth = 0): string[] =>
  fields.flatMap((field) => {
    const facts = [field.type, ...(field.required ? [words.required] : [])].join(words.and);
    const values = field.values.map((value) => `\`${value}\``).join(words.list);
    const tail = [
      ...(field.description === undefined ? [] : [apiText(field.description, locale)]),
      ...(values === "" ? [] : [`${words.oneOf}${values}${words.stop}`]),
    ].join(words.gap);
    return [
      `${"  ".repeat(depth)}- \`${field.name}\`${words.open}${facts}${words.close}${tail === "" ? "" : `${words.colon}${tail}`}`,
      ...fieldLines(field.children, words, locale, depth + 1),
    ];
  });

const section = (title: string, fields: readonly Field[], words: Words, locale: Locale) =>
  fields.length === 0 ? [] : [`## ${title}`, fieldLines(fields, words, locale).join("\n")];

/** The operation as Markdown: a level-one title, then a section for each part it has. */
export const operationMarkdown = (operation: Operation, locale: Locale = "en"): string => {
  const words: Words = WORDS[locale];
  const text = operationText(operation, locale);
  const success = successOf(operation);
  const refusal = refusalOf(operation);
  const parts = [
    `# ${text.title}`,
    text.summary,
    `\`${operation.method} ${operation.path}\``,
    operation.isPublic ? words.public : words.session,
    ...section(words.pathParameters, operation.pathParameters, words, locale),
    ...section(words.queryParameters, operation.queryParameters, words, locale),
    ...(operation.body === undefined
      ? []
      : [
          `## ${words.requestBody}`,
          words.bodyAsJson(operation.body.type),
          fieldLines(operation.body.fields, words, locale).join("\n"),
        ]),
    `## ${words.responses}`,
    operation.responses
      .map(
        (response) =>
          `- \`${response.status}\`${words.colon}${apiText(response.description, locale)}${response.type === undefined ? "" : `${words.open}${response.type}${words.close}`}`,
      )
      .join("\n"),
    ...(success === undefined
      ? []
      : section(words.answerFields(success.status), success.fields, words, locale)),
    ...(refusal === undefined
      ? []
      : section(words.refusalBody(refusal.type ?? "JSON"), refusal.fields, words, locale)),
    `## ${words.request}`,
    fence("bash", curlOf(operation)),
    ...(success?.example === undefined
      ? []
      : [
          `## ${words.response(success.status)}`,
          fence("json", JSON.stringify(success.example, null, 2)),
        ]),
  ];
  return `${parts.filter((part) => part !== "").join("\n\n")}\n`;
};
