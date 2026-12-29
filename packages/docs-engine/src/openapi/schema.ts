// A JSON Schema of an OpenAPI document as the reference shows it: its type in words, its fields,
// and a value that fits it. OpenAPI 3.0 and 3.1 write the same thing in different ways
// (`nullable` and a list of types, `example` and `examples`), and both are read here.

export type Json = unknown;
/** A JSON Schema, or any other object of the document, as it is written there. */
export type Schema = Readonly<Record<string, Json>>;

export const isRecord = (value: Json): value is Schema =>
  typeof value === "object" && value !== null && !Array.isArray(value);
export const recordOf = (value: Json): Schema => (isRecord(value) ? value : {});
export const listOf = (value: Json): readonly Json[] => (Array.isArray(value) ? value : []);
export const textOf = (value: Json): string | undefined =>
  typeof value === "string" ? value : undefined;

/** One property of an object, or one parameter, with what the reference says about it. */
export interface Field {
  readonly name: string;
  /** The type as a reader writes it: `string`, `string | null`, `Pet[]`, `string<date-time>`. */
  readonly type: string;
  readonly required: boolean;
  readonly description: string | undefined;
  /** The values an enum allows. */
  readonly values: readonly string[];
  /** The properties of an object value, or of the objects in an array. */
  readonly children: readonly Field[];
}

/** The name the reference gives the values of a map: any key, as TypeScript writes it. */
export const MAP_KEY = "[key: string]";
const MAX_DEPTH = 4;

/** The last part of a `$ref`, which is the name of what it points to. */
export const refName = (ref: string): string => {
  const last = ref.slice(ref.lastIndexOf("/") + 1);
  return unescapePointer(last);
};

const unescapePointer = (part: string): string => {
  let text = part;
  try {
    text = decodeURIComponent(part);
  } catch {
    // Not percent-encoded: a name may hold a bare `%`.
  }
  return text.replaceAll("~1", "/").replaceAll("~0", "~");
};

/** What a `$ref` within the document points to, or `undefined`. */
const pointedTo = (document: Json, ref: string): Json => {
  if (!ref.startsWith("#/")) return undefined;
  let value: Json = document;
  for (const part of ref.slice(2).split("/").map(unescapePointer)) {
    if (Array.isArray(value)) value = value[Number(part)];
    else if (isRecord(value) && Object.hasOwn(value, part)) value = value[part];
    else return undefined;
  }
  return value;
};

const isNull = (schema: Schema): boolean => schema["type"] === "null";

const typeOfValue = (value: Json): string => {
  if (value === null) return "null";
  return Array.isArray(value) ? "array" : typeof value;
};

/** What says something of a schema, and not what a value of it is. */
const ANNOTATIONS = new Set([
  "title",
  "description",
  "default",
  "example",
  "examples",
  "deprecated",
  "readOnly",
  "writeOnly",
]);

/**
 * The schema with the ways of saying one thing brought to one: a list of types and `nullable`
 * become `anyOf`, `oneOf` becomes `anyOf`, and `const` an enum of one value.
 */
export const normal = (schema: Schema): Schema => {
  const { nullable, oneOf, const: only, ...rest } = schema;
  let next: Schema = rest;
  if (oneOf !== undefined) next = { ...next, anyOf: [...listOf(next["anyOf"]), ...listOf(oneOf)] };
  if ("const" in schema) next = { type: typeOfValue(only), ...next, enum: [only] };
  const types = listOf(next["type"]).map(String);
  if (types.length === 1) next = { ...next, type: types[0] };
  const nullish = nullable === true || types.includes("null");
  if (types.length > 1 || nullish) {
    if (next["anyOf"] === undefined) {
      const { type, ...others } = next;
      const said = Object.entries(others).filter(([key]) => ANNOTATIONS.has(key));
      const asked = Object.entries(others).filter(([key]) => !ANNOTATIONS.has(key));
      const base = Object.fromEntries(
        asked.map(([key, value]) => [
          key,
          key === "enum" ? listOf(value).filter((item) => item !== null) : value,
        ]),
      );
      const names = types.length > 0 ? types.filter((name) => name !== "null") : [type];
      next = {
        ...Object.fromEntries(said),
        anyOf: names.map((name) => (name === undefined ? base : { ...base, type: name })),
      };
    }
    if (nullish) next = { ...next, anyOf: [...listOf(next["anyOf"]), { type: "null" }] };
  }
  return next;
};

/** The members of an `anyOf`, or none. */
const membersOf = (schema: Schema): readonly Schema[] => listOf(schema["anyOf"]).map(recordOf);

const NOW = "2026-11-16T12:00:00Z";
/** A string of each format an example can be made for. */
const BY_FORMAT: Readonly<Record<string, string>> = {
  "date-time": NOW,
  date: NOW.slice(0, 10),
  time: NOW.slice(11),
  email: "name@example.com",
  uuid: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  uri: "https://example.com",
  url: "https://example.com",
  hostname: "example.com",
  ipv4: "192.0.2.1",
  ipv6: "2001:db8::1",
};

/** The first value of OpenAPI's named `examples`, or the older `example`, of a parameter or body. */
export const givenExample = (holder: Schema, resolve: (value: Schema) => Schema): Json => {
  if (holder["example"] !== undefined) return holder["example"];
  for (const named of Object.values(recordOf(holder["examples"]))) {
    const { value } = resolve(recordOf(named));
    if (value !== undefined) return value;
  }
  return undefined;
};

/** The mark of a property that a request, or an answer, does not have. */
export type Omit = "readOnly" | "writeOnly";

/** What a document's schemas say, each question answered for any schema of the document. */
export interface SchemaReader {
  /** What a `$ref` points to, through any number of them, or the object itself. */
  readonly resolve: (schema: Schema) => Schema;
  /** The type of a schema as the reference writes it. */
  readonly typeOf: (schema: Schema) => string;
  /**
   * The fields of a schema, such as a request body or an answer. `omit` leaves out the properties
   * marked so: a request sends no `readOnly` one, and an answer holds no `writeOnly` one.
   */
  readonly fields: (schema: Schema, omit?: Omit) => Field[];
  /** One field of a name and a schema, such as a parameter, without the fields inside it. */
  readonly field: (name: string, schema: Schema, required: boolean) => Field;
  /**
   * A value that fits a schema: the one the schema gives (`examples`, `example`, `default`), or
   * else one made from its type. `omit` leaves out the properties marked so.
   */
  readonly exampleOf: (schema: Schema, omit?: Omit) => unknown;
}

export const createSchemaReader = (document: Json): SchemaReader => {
  const resolve = (schema: Schema): Schema => {
    let current = schema;
    const seen = new Set<string>();
    for (;;) {
      const ref = textOf(current["$ref"]);
      if (ref === undefined) return current;
      if (seen.has(ref)) return {};
      seen.add(ref);
      const { $ref: _ref, ...beside } = current;
      // What is written beside a `$ref` (3.1 allows a description there) goes over what it names.
      current = { ...recordOf(pointedTo(document, ref)), ...beside };
    }
  };

  /** The schema behind any `$ref`, its `allOf` merged into one and its ways of writing brought to one. */
  const flat = (schema: Schema, seen: readonly Json[] = []): Schema => {
    const own = resolve(schema);
    if (own["allOf"] === undefined) return normal(own);
    const { allOf, ...rest } = own;
    if (seen.includes(allOf)) return normal(rest);
    const parts = [...listOf(allOf).map((part) => flat(recordOf(part), [...seen, allOf])), rest];
    const merged: Record<string, Json> = {};
    for (const part of parts) {
      for (const [key, value] of Object.entries(part)) {
        if (key === "properties") {
          merged[key] = { ...recordOf(merged[key]), ...recordOf(value) };
        } else if (key === "required") {
          merged[key] = [...new Set([...listOf(merged[key]), ...listOf(value)])];
        } else merged[key] = value;
      }
    }
    return normal(merged);
  };

  /** The schema of `anyOf: [X, null]` is X's; any other schema is its own. */
  const withoutNull = (schema: Schema): Schema => {
    const own = flat(schema);
    const members = membersOf(own).filter((member) => !isNull(member));
    const [only] = members;
    if (members.length !== 1 || only === undefined) return own;
    const { anyOf: _anyOf, ...beside } = own;
    return { ...flat(only), ...beside };
  };

  /** The `$ref`s that name what a schema holds: its own, or that of its one member or its items. */
  const refsOf = (schema: Schema): readonly string[] => {
    const ref = textOf(schema["$ref"]);
    if (ref !== undefined) return [ref];
    const members = membersOf(normal(schema)).filter((member) => !isNull(member));
    const within = [...members, ...(isRecord(schema["items"]) ? [schema["items"]] : [])];
    return within.flatMap(refsOf);
  };

  const isOmitted = (schema: Schema, omit: Omit | undefined): boolean =>
    omit !== undefined && flat(schema)[omit] === true;

  /** The values a schema allows: its own, or those of its members when each allows only some. */
  const valuesOf = (schema: Schema): readonly Json[] => {
    const own = listOf(schema["enum"]);
    if (own.length > 0) return own;
    const members = membersOf(schema)
      .filter((member) => !isNull(member))
      .map((member) => valuesOf(flat(member)));
    return members.some((values) => values.length === 0) ? [] : [...new Set(members.flat())];
  };

  /** An object schema's properties, merging those of the members of an `anyOf` of objects. */
  const propertiesOf = (
    schema: Schema,
  ): { properties: Record<string, Schema>; required: readonly string[] } => {
    const own = withoutNull(schema);
    const members = membersOf(own)
      .map((member) => flat(member))
      .filter((member) => member["type"] === "object" || member["properties"] !== undefined);
    const properties: Record<string, Schema> = {};
    for (const source of [own, ...members]) {
      for (const [name, property] of Object.entries(recordOf(source["properties"]))) {
        const known = Object.hasOwn(properties, name) ? properties[name] : undefined;
        const next = normal(recordOf(property));
        const values = [...new Set([...listOf(known?.["enum"]), ...listOf(next["enum"])])];
        properties[name] =
          known === undefined ? next : values.length > 0 ? { ...known, enum: values } : known;
      }
    }
    const requiredBy = (source: Schema) => listOf(source["required"]).map(String);
    // A property is sure to be there when the object itself or every one of its members asks for it.
    const shared = members
      .map(requiredBy)
      .reduce<readonly string[] | undefined>(
        (all, names) => (all === undefined ? names : all.filter((name) => names.includes(name))),
        undefined,
      );
    return { properties, required: [...requiredBy(own), ...(shared ?? [])] };
  };

  const typeOf = (schema: Schema): string => {
    const ref = textOf(schema["$ref"]);
    if (ref !== undefined && schema["nullable"] !== true) return refName(ref);
    if (ref !== undefined) return `${refName(ref)} | null`;
    const own = normal(schema);
    const members = membersOf(own);
    if (members.length > 0) return [...new Set(members.map(typeOf))].join(" | ");
    const parts = listOf(own["allOf"]).map(recordOf);
    if (parts.length > 0) return [...new Set(parts.map(typeOf))].join(" & ");
    const type = textOf(own["type"]);
    if (type === "array") {
      const item = typeOf(recordOf(own["items"]));
      return item.includes(" & ") || (item.includes(" | ") && item !== "any")
        ? `(${item})[]`
        : `${item}[]`;
    }
    if (type === undefined) return own["properties"] === undefined ? "any" : "object";
    const format = textOf(own["format"]);
    return format === undefined ? type : `${type}<${format}>`;
  };

  const fieldOf = (
    name: string,
    schema: Schema,
    required: boolean,
    depth: number,
    seen: readonly string[],
    omit: Omit | undefined,
  ): Field => {
    const inner = withoutNull(schema);
    const target = inner["type"] === "array" ? withoutNull(recordOf(inner["items"])) : inner;
    const refs = refsOf(schema);
    // A schema within itself is named, and not listed again.
    const isCyclic = refs.some((ref) => seen.includes(ref));
    return {
      name,
      type: typeOf(schema),
      required,
      description: textOf(schema["description"]) ?? textOf(inner["description"]),
      values: valuesOf(inner).map(String),
      children:
        depth >= MAX_DEPTH || isCyclic ? [] : fieldsOf(target, depth + 1, [...seen, ...refs], omit),
    };
  };

  /** The fields of an object schema, or none for any other schema. */
  const fieldsOf = (
    schema: Schema,
    depth: number,
    seen: readonly string[],
    omit: Omit | undefined,
  ): Field[] => {
    const own = withoutNull(schema);
    const { properties, required } = propertiesOf(own);
    const named = Object.entries(properties)
      .filter(([, property]) => !isOmitted(property, omit))
      .map(([name, property]) =>
        fieldOf(name, property, required.includes(name), depth, seen, omit),
      );
    // A map: any other name, each with a value of one schema, listed as Fumadocs lists it. `true`
    // only allows more properties, and says nothing of them.
    const more = own["additionalProperties"];
    return isRecord(more) ? [...named, fieldOf(MAP_KEY, more, false, depth, seen, omit)] : named;
  };

  const exampleOf = (
    schema: Schema,
    omit: Omit | undefined,
    depth: number,
    before: readonly string[],
  ): unknown => {
    const inner = flat(schema);
    const [given] = listOf(inner["examples"]);
    if (given !== undefined) return given;
    if (inner["example"] !== undefined) return inner["example"];
    if (inner["default"] !== undefined) return inner["default"];
    const [value] = listOf(inner["enum"]);
    if (value !== undefined) return value;
    const ref = textOf(schema["$ref"]);
    const seen = ref === undefined ? before : [...before, ref];
    const isCyclic = (part: Schema) => refsOf(part).some((name) => seen.includes(name));
    const members = membersOf(inner).filter((member) => !isNull(member));
    const first = members.find((member) => !isCyclic(member)) ?? members[0];
    const isObject = inner["type"] === "object" || inner["properties"] !== undefined;
    if (first !== undefined && !isObject) {
      return isCyclic(first) ? null : exampleOf(first, omit, depth, seen);
    }
    if (isObject) {
      if (depth >= MAX_DEPTH) return {};
      const { anyOf: _anyOf, ...rest } = inner;
      const { properties, required } = propertiesOf(
        first === undefined ? inner : { allOf: [rest, first] },
      );
      return Object.fromEntries(
        Object.entries(properties)
          .filter(([, property]) => !isOmitted(property, omit))
          // An example of a thing within itself would only repeat it.
          .filter(([name, property]) => required.includes(name) || !isCyclic(property))
          .map(([name, property]) => [
            name,
            isCyclic(property) && flat(property)["type"] !== "array"
              ? {}
              : exampleOf(property, omit, depth + 1, seen),
          ]),
      );
    }
    switch (inner["type"]) {
      case "string":
        return BY_FORMAT[textOf(inner["format"]) ?? ""] ?? "string";
      case "number":
      case "integer": {
        const least = inner["minimum"];
        return typeof least === "number" && least > 0 ? least : 0;
      }
      case "boolean":
        return true;
      case "array": {
        const items = recordOf(inner["items"]);
        return depth >= MAX_DEPTH || isCyclic(items)
          ? []
          : [exampleOf(items, omit, depth + 1, seen)];
      }
      default:
        return null;
    }
  };

  return {
    resolve,
    typeOf,
    fields: (schema, omit) => {
      const target = withoutNull(schema);
      return fieldsOf(
        target["type"] === "array" ? withoutNull(recordOf(target["items"])) : target,
        1,
        refsOf(schema),
        omit,
      );
    },
    field: (name, schema, required) => fieldOf(name, schema, required, MAX_DEPTH, [], undefined),
    exampleOf: (schema, omit) => exampleOf(schema, omit, 0, []),
  };
};
