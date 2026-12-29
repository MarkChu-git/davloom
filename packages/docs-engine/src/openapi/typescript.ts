import {
  isRecord,
  isOnlySaid,
  listOf,
  normal,
  recordOf,
  refName,
  textOf,
  without,
  type Schema,
  type SchemaReader,
} from "./schema";

// The TypeScript type of a body or an answer, as Fumadocs' API page offers it to copy
// ("TypeScript Definitions"): the schema as a type, and every named schema it points to as a type
// of its own, each property with what the reference says about it as a doc comment.

export interface TypeScriptOptions {
  /** What a doc comment says for a description of the document, such as a translation of it. */
  readonly describe?: (description: string) => string;
}

/** A property's name as TypeScript takes it: as it is when it can be, quoted otherwise. */
const keyOf = (name: string): string =>
  /^[A-Za-z_$][\w$]*$/.test(name) ? name : JSON.stringify(name);

/** A doc comment of the text, with nothing in it that ends the comment early. */
const comment = (text: string, indent: string): string =>
  `${indent}/** ${text.replaceAll("*/", "*\\/").replaceAll("\n", `\n${indent} * `)} */\n`;

/** Names a type cannot have: TypeScript's own words in a module, and `Record`, which types use. */
const RESERVED = new Set(
  `any as await bigint boolean break case catch class const continue debugger default delete do else
  enum export extends false finally for function if implements import in infer instanceof interface keyof let
  never new null number object package private protected public readonly return static string super switch
  symbol this throw true try typeof undefined unique unknown var void while with yield Record`.split(
    /\s+/,
  ),
);

/** A type that needs brackets to be a member of an array or of an intersection. */
const bracketed = (type: string): string => (/[ |&]/.test(type) ? `(${type})` : type);
const unique = (types: readonly string[]): string[] => [...new Set(types)];

/** The named schemas a schema is made of: all it points to that no list or object stands around. */
const madeOf = (schema: Schema): string[] => [
  ...[textOf(schema["$ref"])].filter((ref) => ref !== undefined),
  ...["allOf", "anyOf", "oneOf"].flatMap((key) =>
    listOf(schema[key]).flatMap((part) => madeOf(recordOf(part))),
  ),
];

/** The unions a schema has, each with its members. */
const unionsOf = (schema: Schema) =>
  ["anyOf", "oneOf"]
    .map((key) => [key, listOf(schema[key]).map(recordOf)] as const)
    .filter(([, members]) => members.length > 0);
const isNull = (schema: Schema): boolean => schema["type"] === "null";

/** Writes types, and keeps the names of the schemas they point to, in the order they appear. */
class Writer {
  /** The name of each schema pointed to, by its `$ref`. */
  readonly named = new Map<string, string>();
  private readonly taken = new Set<string>();

  constructor(
    private readonly root: string,
    private readonly describe: (description: string) => string,
    private readonly reader: SchemaReader,
  ) {}

  /**
   * The schema whose type is being written, while nothing stands around what is written: a type
   * may hold itself in a list or an object, and may not be made of itself.
   */
  private owner: string | undefined;

  /** What `write` gives with another owner. */
  private owned(owner: string | undefined, write: () => string): string {
    const before = this.owner;
    this.owner = owner;
    const type = write();
    this.owner = before;
    return type;
  }

  /** The type of a named schema, for its declaration. */
  declared(ref: string): string {
    return this.owned(ref, () => this.type(this.reader.pointedTo(ref)));
  }

  /** Whether each named schema seen is made of itself, or of one that is. */
  private readonly looping = new Map<string, boolean>();

  /** Whether a named schema can lead back to one it is made of; most cannot, and need no search. */
  private isLooping(ref: string): boolean {
    if (this.looping.has(ref)) return this.looping.get(ref) === true;
    const links = new Map<string, readonly string[]>();
    const queue = [ref];
    for (const name of queue) {
      if (links.has(name) || this.looping.has(name)) continue;
      const next = [...new Set(madeOf(this.reader.pointedTo(name)))];
      links.set(name, next);
      queue.push(...next);
    }
    // Takes away the schemas that are made of nothing left, until only those in or before a loop are.
    const makes = new Map<string, string[]>();
    const left = new Map<string, number>();
    for (const [name, next] of links) {
      const open = next.filter((one) => this.looping.get(one) !== false);
      left.set(name, open.length);
      for (const one of open) makes.set(one, [...(makes.get(one) ?? []), name]);
    }
    const straight = [...left].filter(([, count]) => count === 0).map(([name]) => name);
    for (const name of straight) {
      this.looping.set(name, false);
      for (const made of makes.get(name) ?? []) {
        const count = (left.get(made) ?? 0) - 1;
        left.set(made, count);
        if (count === 0) straight.push(made);
      }
    }
    for (const name of links.keys()) if (!this.looping.has(name)) this.looping.set(name, true);
    return this.looping.get(ref) === true;
  }

  /** Whether a schema is made of the owner: through `$ref` and `allOf`, and unions if so asked. */
  private isOfOwner(schema: Schema, unions: boolean): boolean {
    const { owner, reader } = this;
    if (owner === undefined) return false;
    const seen = new Set<string>();
    const leadsBack = (part: Schema): boolean => {
      const next = textOf(part["$ref"]);
      if (next === owner) return true;
      if (next !== undefined && !seen.has(next) && this.isLooping(next)) {
        seen.add(next);
        if (leadsBack(reader.pointedTo(next))) return true;
      }
      return ["allOf", ...(unions ? ["anyOf", "oneOf"] : [])].some((key) =>
        listOf(part[key]).some((one) => leadsBack(recordOf(one))),
      );
    };
    return leadsBack(schema);
  }

  /**
   * The schema without the `null` it may be, where that stands beside parts that a type puts
   * together: `null` is not one of these, but another choice than all of them.
   */
  private notNull(schema: Schema): Schema | undefined {
    const unions = unionsOf(schema);
    const types = listOf(schema["type"]).map(String);
    const isMixed = unions.length > 0 || schema["allOf"] !== undefined;
    const isOnlyUnion = ["type", "enum", "allOf"].every((other) => schema[other] === undefined);
    const isNullable =
      schema["nullable"] === true ||
      (types.includes("null") && types.length > 1) ||
      // Properties ask nothing of a value that is no object.
      (isOnlyUnion &&
        schema["properties"] !== undefined &&
        unions.length > 0 &&
        unions.every(([, members]) => members.some(isNull)));
    if (!isMixed || !isNullable) return undefined;
    return {
      ...without(schema, "nullable"),
      ...(types.length > 0 ? { type: types.filter((type) => type !== "null") } : {}),
      ...Object.fromEntries(
        unions.map(([key, members]) => [key, members.filter((member) => !isNull(member))]),
      ),
    };
  }

  /**
   * The members of a union that can stand in the owner's type. The owner itself adds nothing to
   * it but the `null` it may be there. Where another member is made of the owner, as the kinds of a
   * base that lists them are, the whole union is left out: the base says less then, and nothing
   * that is wrong.
   */
  private membersOf(own: Schema): readonly Schema[] {
    const members = listOf(own["anyOf"])
      .map(recordOf)
      .flatMap((member) => {
        if (this.owner === undefined || textOf(member["$ref"]) !== this.owner) return [member];
        return member["nullable"] === true ? [{ type: "null" }] : [];
      });
    return members.some((member) => this.isOfOwner(member, true)) ? [] : members;
  }

  /** Whether each named schema asked about is of no object, so one that many share is read once. */
  private readonly plain = new Map<string, boolean>();

  /** Whether a schema says that its value is no object. */
  private isPlain(schema: Schema): boolean {
    const ref = textOf(schema["$ref"]);
    if (ref !== undefined) {
      const known = this.plain.get(ref);
      if (known !== undefined) return known;
      // One that leads back to itself says nothing there.
      this.plain.set(ref, false);
      const isPlain = this.isPlain(this.reader.pointedTo(ref));
      this.plain.set(ref, isPlain);
      return isPlain;
    }
    const own = normal(schema);
    const types = Array.isArray(own["type"]) ? own["type"] : [own["type"]];
    if (own["type"] !== undefined) return !types.includes("object");
    const [values, members] = [listOf(own["enum"]), listOf(own["anyOf"]).map(recordOf)];
    if (values.length > 0) return !values.some(isRecord);
    return members.length > 0 && members.every((member) => this.isPlain(member));
  }

  /** The name of the type of a `$ref`: the schema's own, made one TypeScript takes and none has. */
  private nameOf(ref: string, isRoot: boolean): string {
    const known = this.named.get(ref);
    if (known !== undefined) return known;
    const plain =
      refName(ref)
        .replace(/[^\w$]+/g, "_")
        .replace(/^(?=\d)/, "_") || "_";
    const base = RESERVED.has(plain) ? `${plain}_` : plain;
    if (!isRoot) this.taken.add(this.root);
    let name = base;
    for (let count = 2; this.taken.has(name); count += 1) name = `${base}${count}`;
    this.taken.add(name);
    this.named.set(ref, name);
    return name;
  }

  /** The type of a schema, an object's body indented by `indent`. */
  type(schema: Schema, indent = "", isRoot = false): string {
    const ref = textOf(schema["$ref"]);
    if (ref !== undefined) {
      const beside = without(schema, "$ref", "nullable");
      if (!isOnlySaid(beside)) {
        const type = this.type({ allOf: [{ $ref: ref }, beside] }, indent);
        return schema["nullable"] === true ? `${bracketed(type)} | null` : type;
      }
      if (this.isOfOwner(schema, false)) return "unknown";
      const name = this.nameOf(ref, isRoot);
      return schema["nullable"] === true ? `${name} | null` : name;
    }
    // A union of nothing but `null` leaves no other value, whatever stands beside it.
    if (unionsOf(schema).some(([, members]) => members.every(isNull))) return "null";
    const notNull = this.notNull(schema);
    if (notNull !== undefined) return `${this.type(notNull, indent)} | null`;
    // Two unions that both hold are written as they stand, not as the pairs an example is made of.
    if (unionsOf(schema).length > 1) {
      const parts = [...listOf(schema["allOf"]), { oneOf: schema["oneOf"] }];
      return this.type({ ...without(schema, "oneOf"), allOf: parts }, indent);
    }
    const own = normal(schema);
    const members = this.membersOf(own);
    // Properties ask nothing of a value that is no object, so its type stands beside theirs.
    if (
      own["properties"] !== undefined &&
      ["type", "enum", "allOf"].every((key) => own[key] === undefined)
    ) {
      const plain = members.filter((member) => this.isPlain(member));
      if (plain.length > 0) {
        const mixed = members.filter((member) => !plain.includes(member));
        const rest = mixed.length === 0 ? [] : [{ ...own, anyOf: mixed }];
        return unique([...plain, ...rest].map((part) => this.type(part, indent))).join(" | ");
      }
    }
    const parts = listOf(own["allOf"]).map(recordOf);
    if (own["anyOf"] !== undefined || parts.length > 0) {
      const { anyOf: _anyOf, allOf: _allOf, ...rest } = own;
      const union = unique(members.map((member) => this.type(member, indent))).join(" | ");
      const all = [
        ...parts.map((part) => {
          const type = this.type(part, indent);
          const { anyOf: any, enum: some } = normal(part);
          return any === undefined && some === undefined ? type : bracketed(type);
        }),
        ...(rest["properties"] === undefined ? [] : [this.object(rest, indent)]),
        ...(listOf(rest["enum"]).length === 0 ? [] : [bracketed(this.type(rest, indent))]),
        ...(union === ""
          ? []
          : [parts.length > 0 || rest["properties"] !== undefined ? bracketed(union) : union]),
      ];
      const types = unique(all).filter((type) => type !== "unknown");
      // Parts that only narrow a type, such as to a format, leave the type written beside them.
      return types.length === 0 ? this.type(rest, indent) : types.join(" & ");
    }
    const values = listOf(own["enum"]);
    if (values.length > 0) {
      return unique(values.map((value) => JSON.stringify(value))).join(" | ");
    }
    switch (own["type"]) {
      case "string":
        return "string";
      case "number":
      case "integer":
        return "number";
      case "boolean":
        return "boolean";
      case "null":
        return "null";
      case "array":
        return this.owned(undefined, () => this.array(own, indent));
      case "object":
        return this.object(own, indent);
      default:
        return own["properties"] === undefined ? "unknown" : this.object(own, indent);
    }
  }

  private array(own: Schema, indent: string): string {
    const tuple = listOf(own["prefixItems"]).map((item) => this.type(recordOf(item), indent));
    if (tuple.length > 0) {
      const more = own["items"] === false ? "" : ", ...unknown[]";
      const rest = isRecord(own["items"])
        ? `, ...${bracketed(this.type(own["items"], indent))}[]`
        : more;
      return `[${tuple.map((type) => `${bracketed(type)}?`).join(", ")}${rest}]`;
    }
    return `${bracketed(this.type(recordOf(own["items"]), indent))}[]`;
  }

  /** An object type: its properties, then the values of a map. */
  private object(schema: Schema, indent: string): string {
    return this.owned(undefined, () => this.objectBody(schema, indent));
  }

  private objectBody(schema: Schema, indent: string): string {
    const inner = `${indent}  `;
    const required = listOf(schema["required"]).map(String);
    const lines = Object.entries(recordOf(schema["properties"])).map(([name, value]) => {
      const property = recordOf(value);
      const optional = required.includes(name) ? "" : "?";
      return `${this.said(property, inner)}${inner}${keyOf(name)}${optional}: ${this.type(property, inner)};\n`;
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

  /** The doc comment of a schema's description, or nothing. */
  said(schema: Schema, indent: string): string {
    const text = textOf(schema["description"]) ?? "";
    return text === "" ? "" : comment(this.describe(text), indent);
  }
}

/**
 * The TypeScript of a schema: `name` for its own type, unless it is a named schema, which keeps
 * its name, and then every named schema it points to, directly or through another.
 */
export const typeScriptOf = (
  reader: SchemaReader,
  schema: Schema,
  name: string,
  { describe = (text) => text }: TypeScriptOptions = {},
): string => {
  const writer = new Writer(name, describe, reader);
  // A named schema keeps its name; one that asks more, or may be null, is a type of its own.
  const isNamed = isOnlySaid(without(schema, "$ref"));
  const root = writer.type(schema, "", isNamed);
  const [first] = writer.named.values();
  const declarations = first === root ? [] : [`export type ${name} = ${root};`];
  // A Map lists what is added while it is read, so this ends once no schema names a new one.
  for (const [ref, named] of writer.named) {
    const target = reader.pointedTo(ref);
    const type = writer.declared(ref);
    // Only an object of its own is an interface; a union or a mix of objects is a type.
    const own = normal(target);
    const isInterface =
      type.startsWith("{") &&
      ["$ref", "anyOf", "allOf", "enum"].every((key) => own[key] === undefined);
    declarations.push(
      `${writer.said(target, "")}${isInterface ? `export interface ${named} ${type}` : `export type ${named} = ${type};`}`,
    );
  }
  return `${declarations.join("\n\n")}\n`;
};
