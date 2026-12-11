import { SECURE_PREFIX, SESSION_COOKIE, curlOf } from "./requests";
import { refusalOf, successOf, type Field, type Operation } from "./spec";

// One operation of the API as Markdown, in English, for llms-full.txt: what the reference page
// shows (the request line, who may call it, its parameters, body and answers, and an example of
// both), as text a model reads without the page's code.

const fence = (language: string, code: string) => `\`\`\`${language}\n${code}\n\`\`\``;

/** A list item for each field, and its own fields indented under it. */
const fieldLines = (fields: readonly Field[], depth = 0): string[] =>
  fields.flatMap((field) => {
    const facts = [field.type, ...(field.required ? ["required"] : [])].join(", ");
    const values =
      field.values.length === 0
        ? ""
        : ` One of: ${field.values.map((value) => `\`${value}\``).join(", ")}.`;
    const said = field.description === undefined ? "" : ` ${field.description}`;
    return [
      `${"  ".repeat(depth)}- \`${field.name}\` (${facts}):${said}${values}`.replace(/:$/, ""),
      ...fieldLines(field.children, depth + 1),
    ];
  });

const section = (title: string, fields: readonly Field[]) =>
  fields.length === 0 ? [] : [`## ${title}`, fieldLines(fields).join("\n")];

/** The operation as Markdown: a level-one title, then a section for each part it has. */
export const operationMarkdown = (operation: Operation): string => {
  const success = successOf(operation);
  const refusal = refusalOf(operation);
  const parts = [
    `# ${operation.title}`,
    operation.summary,
    `\`${operation.method} ${operation.path}\``,
    operation.isPublic
      ? "No sign-in needed."
      : `Sign-in required: send the session cookie you got when signing in. Its name is \`${SECURE_PREFIX}${SESSION_COOKIE}\` when the address of your instance starts with https://, and \`${SESSION_COOKIE}\` when it starts with http://.`,
    ...section("Path parameters", operation.pathParameters),
    ...section("Query parameters", operation.queryParameters),
    ...(operation.body === undefined
      ? []
      : [
          "## Request body",
          `JSON body of type ${operation.body.type}.`,
          fieldLines(operation.body.fields).join("\n"),
        ]),
    "## Responses",
    operation.responses
      .map(
        (response) =>
          `- \`${response.status}\`: ${response.description}${response.type === undefined ? "" : ` (${response.type})`}`,
      )
      .join("\n"),
    ...(success === undefined
      ? []
      : section(`Fields of the answer (${success.status})`, success.fields)),
    ...(refusal === undefined
      ? []
      : section(`Body of a refusal (${refusal.type ?? "JSON"})`, refusal.fields)),
    "## Example request",
    fence("bash", curlOf(operation)),
    ...(success?.example === undefined
      ? []
      : [
          `## Example response (${success.status})`,
          fence("json", JSON.stringify(success.example, null, 2)),
        ]),
  ];
  return `${parts.filter((part) => part !== "").join("\n\n")}\n`;
};
