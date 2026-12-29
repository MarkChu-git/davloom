import type { Locale } from "../i18n/locale";
import { apiText } from "../i18n/messages/api";
import { schemas, type Schema } from "./spec";

// The TypeScript type of a body or an answer, as Fumadocs' API page offers it to copy
// ("TypeScript Definitions"): the schema as a type, and every named schema it points to as a type
// of its own, each property with what the reference says about it as a doc comment. Fumadocs
// writes it with json-schema-to-typescript; the schemas of this document need only what is below.

const COMPONENTS = "#/components/schemas/";

const isRecord = (value: unknown): value is Schema =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const recordOf = (value: unknown): Schema => (isRecord(value) ? value : {});
const listOf = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);

/** A property's name as TypeScript takes it: as it is when it can be, quoted otherwise. */
const keyOf = (name: string): string =>
  /^[A-Za-z_$][\w$]*$/.test(name) ? name : JSON.stringify(name);

/** A doc comment of the text, with nothing in it that ends the comment early. */
const comment = (text: string, indent: string): string =>
  `${indent}/** ${text.replaceAll("*/", "*\\/").replaceAll("\n", `\n${indent} * `)} */\n`;

/** Writes types, and keeps the names of the schemas they point to, in the order they appear. */
class Writer {
  readonly named: string[] = [];

  constructor(private readonly locale: Locale) {}

  /** The type of a schema, an object's body indented by `indent`. */
  type(schema: Schema, indent = ""): string {
    const ref = typeof schema["$ref"] === "string" ? schema["$ref"] : undefined;
    if (ref?.startsWith(COMPONENTS) === true) {
      const name = ref.slice(COMPONENTS.length);
      if (!this.named.includes(name)) this.named.push(name);
      return name;
    }
    const members = listOf(schema["anyOf"]).map(recordOf);
    if (members.length > 0) {
      return [...new Set(members.map((member) => this.type(member, indent)))].join(" | ");
    }
    const values = listOf(schema["enum"]);
    if (values.length > 0) return values.map((value) => JSON.stringify(value)).join(" | ");
    switch (schema["type"]) {
      case "string":
        return "string";
      case "number":
      case "integer":
        return "number";
      case "boolean":
        return "boolean";
      case "null":
        return "null";
      case "array": {
        const item = this.type(recordOf(schema["items"]), indent);
        return /[ |]/.test(item) ? `(${item})[]` : `${item}[]`;
      }
      case "object":
        return this.object(schema, indent);
      default:
        return "unknown";
    }
  }

  /** An object type: its properties, then the values of a map. */
  private object(schema: Schema, indent: string): string {
    const inner = `${indent}  `;
    const required = listOf(schema["required"]).map(String);
    const lines = Object.entries(recordOf(schema["properties"])).map(([name, value]) => {
      const property = recordOf(value);
      const said = typeof property["description"] === "string" ? property["description"] : "";
      const optional = required.includes(name) ? "" : "?";
      return `${said === "" ? "" : comment(apiText(said, this.locale), inner)}${inner}${keyOf(name)}${optional}: ${this.type(property, inner)};\n`;
    });
    const more = schema["additionalProperties"];
    // Beside named properties, the values of a map are `unknown`: an index signature's type must
    // take in every property's type too.
    if (isRecord(more)) {
      const value = lines.length === 0 ? this.type(more, inner) : "unknown";
      lines.push(`${inner}[key: string]: ${value};\n`);
    }
    if (lines.length > 0) return `{\n${lines.join("")}${indent}}`;
    // JSON Schema lets an object have any other property unless the schema says it may not.
    return more === false ? "Record<string, never>" : "Record<string, unknown>";
  }
}

/**
 * The TypeScript of a schema: `name` for its own type, unless it is a named schema, which keeps
 * its name, and then every named schema it points to, directly or through another.
 */
export const typeScriptOf = (schema: Schema, name: string, locale: Locale = "en"): string => {
  const writer = new Writer(locale);
  const root = writer.type(schema);
  const declarations = writer.named[0] === root ? [] : [`export type ${name} = ${root};`];
  for (let index = 0; index < writer.named.length; index += 1) {
    const named = writer.named[index] ?? "";
    const target = recordOf(schemas[named]);
    const type = writer.type(target);
    const said = typeof target["description"] === "string" ? target["description"] : "";
    // Only an object of its own is an interface; a union of objects is a type.
    const declaration =
      type.startsWith("{") && target["anyOf"] === undefined
        ? `export interface ${named} ${type}`
        : `export type ${named} = ${type};`;
    declarations.push(`${said === "" ? "" : comment(apiText(said, locale), "")}${declaration}`);
  }
  return `${declarations.join("\n\n")}\n`;
};
