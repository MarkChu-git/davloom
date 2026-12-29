import { JSON_TYPE, encoded } from "./literals";
import { isRecord, recordOf, textOf, type Json, type Schema } from "./schema";

// The example of a parameter as a request carries it. A list or an object goes into an address in
// one of the ways OpenAPI names (`style` and `explode`), and as JSON only where the document
// describes the parameter by a media type (`content`).

export type Place = "path" | "query" | "header" | "cookie";

const plain = (value: Json): string => {
  if (value === null) return "";
  return typeof value === "string" ? value : JSON.stringify(value);
};

/** `filter[a][b]=1`, a level of brackets for each level of the object. */
const deep = (name: string, value: Json): string[] => {
  if (isRecord(value)) {
    return Object.entries(value).flatMap(([key, item]) => deep(`${name}[${key}]`, item));
  }
  if (Array.isArray(value)) return value.flatMap((item: Json) => deep(name, item));
  return [`${encoded(name)}=${encoded(plain(value))}`];
};

/** What stands between the items of a list that is one value, by style. */
const BETWEEN: Readonly<Record<string, string>> = {
  spaceDelimited: "%20",
  pipeDelimited: "%7C",
};

/**
 * The text of a parameter's example: in a path or a header its value, in a query and a cookie
 * `name=value`, or several of them. `undefined` when there is no example. `json` is the text of a
 * value that is sent as JSON, where that is not how JavaScript writes it.
 */
export const parameterExample = (
  parameter: Schema,
  place: Place,
  value: Json,
  json: string = JSON.stringify(value),
): string | undefined => {
  if (value === undefined || value === null) return undefined;
  const name = textOf(parameter["name"]) ?? "";
  const isNamed = place === "query" || place === "cookie";
  const style =
    parameter["content"] === undefined
      ? (textOf(parameter["style"]) ?? (isNamed ? "form" : "simple"))
      : "content";
  const isExploded =
    typeof parameter["explode"] === "boolean" ? parameter["explode"] : style === "form";
  // A header is not part of an address, so nothing in it is percent-encoded.
  const write = (item: Json): string => (place === "header" ? plain(item) : encoded(plain(item)));
  const key = write(name);
  const named = (text: string) => (isNamed ? `${key}=${text}` : text);
  const separator = place === "cookie" ? "; " : "&";

  const isList = Array.isArray(value);
  if (style === "content" || (!isList && !isRecord(value))) {
    // A text that the document says is JSON has its quotes.
    const isJson =
      style === "content" &&
      Object.keys(recordOf(parameter["content"])).some((type) => JSON_TYPE.test(type));
    const text = write(isJson ? json : value);
    if (style === "label") return `.${text}`;
    return style === "matrix" ? `;${key}=${text}` : named(text);
  }
  if (style === "deepObject") return deep(name, value).join("&");
  const pairs = isList
    ? value.map((item: Json): readonly [string, string] => [key, write(item)])
    : Object.entries(value).map(([part, item]): readonly [string, string] => [
        write(part),
        write(item),
      ]);
  const equal = pairs.map(([part, item]) => `${part}=${item}`);
  // One value: the items of a list, or the names and the values of an object in turn.
  const flat = isList ? pairs.map(([, item]) => item) : pairs.flat();
  if (style === "label")
    return `.${(isExploded && !isList ? equal : flat).join(isExploded ? "." : ",")}`;
  if (style === "matrix") {
    return isExploded ? equal.map((pair) => `;${pair}`).join("") : `;${key}=${flat.join(",")}`;
  }
  if (isNamed && isExploded) return equal.join(separator);
  return named((isExploded && !isList ? equal : flat).join(BETWEEN[style] ?? ","));
};
