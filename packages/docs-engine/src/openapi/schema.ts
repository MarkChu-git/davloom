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
  "$comment",
  "title",
  "description",
  "default",
  "example",
  "examples",
  "externalDocs",
  "deprecated",
  "readOnly",
  "writeOnly",
  "xml",
]);
const isAnnotation = (key: string): boolean => ANNOTATIONS.has(key) || key.startsWith("x-");
/** Whether a schema only says something, and lets any value through. */
const isOnlySaid = (schema: Schema): boolean => Object.keys(schema).every(isAnnotation);

/** The example values a schema can give, which are of the whole value and not of a part of it. */
const EXAMPLES = ["examples", "example", "default"] as const;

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
      const said = Object.entries(others).filter(([key]) => isAnnotation(key));
      const asked = Object.entries(others).filter(([key]) => !isAnnotation(key));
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

const without = (schema: Schema, ...keys: readonly string[]): Schema =>
  Object.fromEntries(Object.entries(schema).filter(([key]) => !keys.includes(key)));

/** What makes a schema more than one simple value: two of these cannot be laid over each other. */
const PARTS = ["$ref", "properties", "items", "anyOf", "oneOf", "allOf"];

/** The one schema that asks what both do. */
const both = (a: Schema, b: Schema): Schema => {
  const isSimple = PARTS.every((key) => a[key] === undefined && b[key] === undefined);
  if (!isSimple && !isOnlySaid(a) && !isOnlySaid(b)) return { allOf: [a, b] };
  const values = listOf(b["enum"]).filter((value) => listOf(a["enum"]).includes(value));
  return { ...a, ...b, ...(values.length > 0 ? { enum: values } : {}) };
};

/** Two unions that both hold, as one: each member of the one with each of the other. */
const MAX_MEMBERS = 32;
const bothUnions = (a: readonly Json[], b: readonly Json[]): readonly Json[] =>
  a.length * b.length > MAX_MEMBERS
    ? [...a, ...b]
    : a.flatMap((one) => b.map((other) => ({ allOf: [one, other] })));

/**
 * The parts of an `allOf` as one schema, the last part being what is written beside it. An example
 * of one part is not one of the whole, so its values go to the properties they are of.
 */
const combined = (parts: readonly Schema[]): Schema => {
  const isShared = parts.filter((part) => !isOnlySaid(part)).length > 1;
  const merged: Record<string, Json> = {};
  const hints: Record<string, Json> = {};
  parts.forEach((part, index) => {
    const isPartial = isShared && index < parts.length - 1 && !isOnlySaid(part);
    for (const [key, value] of Object.entries(part)) {
      const known = merged[key];
      if (isPartial && EXAMPLES.some((name) => name === key)) {
        Object.assign(hints, recordOf(key === "examples" ? listOf(value)[0] : value));
      } else if (key === "properties") {
        const properties: Record<string, Json> = { ...recordOf(known) };
        for (const [name, property] of Object.entries(recordOf(value))) {
          properties[name] = Object.hasOwn(properties, name)
            ? both(recordOf(properties[name]), recordOf(property))
            : property;
        }
        merged[key] = properties;
      } else if (key === "required") {
        merged[key] = [...new Set([...listOf(known), ...listOf(value)])];
      } else if (key === "anyOf" && known !== undefined) {
        merged[key] = bothUnions(listOf(known), listOf(value));
      } else if (key === "enum") {
        const shared = listOf(value).filter((item) => listOf(known).includes(item));
        merged[key] = shared.length > 0 ? shared : value;
      } else if (key !== "additionalProperties" || !isRecord(known)) {
        merged[key] = value;
      }
    }
  });
  const properties = recordOf(merged["properties"]);
  const hinted = Object.entries(properties).map(([name, property]) => {
    const own = recordOf(property);
    const isSaid = EXAMPLES.some((key) => own[key] !== undefined);
    return [
      name,
      Object.hasOwn(hints, name) && !isSaid ? { ...own, example: hints[name] } : property,
    ];
  });
  return hinted.length === 0 ? merged : { ...merged, properties: Object.fromEntries(hinted) };
};

/** A number as near to 0 as the schema's limits let it be. */
const numberOf = (schema: Schema): number => {
  const step = schema["type"] === "integer" ? 1 : 0.5;
  const limit = (name: string, exclusive: string, by: number): number | undefined => {
    const own = schema[name];
    const open = schema[exclusive];
    // 3.1 writes the limit itself there; 3.0 says of the other limit that it is exclusive.
    if (typeof open === "number") return open + by;
    if (typeof own !== "number") return undefined;
    return open === true ? own + by : own;
  };
  const least = limit("minimum", "exclusiveMinimum", step);
  const most = limit("maximum", "exclusiveMaximum", -step);
  if (least !== undefined && least > 0) return least;
  return most !== undefined && most < 0 ? most : 0;
};

const stringOf = (schema: Schema): string => {
  const text = BY_FORMAT[textOf(schema["format"]) ?? ""];
  if (text !== undefined) return text;
  const word = "string";
  const { minLength, maxLength } = schema;
  const least = typeof minLength === "number" ? Math.min(minLength, 200) : 0;
  const long = word.repeat(Math.max(1, Math.ceil(least / word.length)));
  const length = Math.max(least, word.length);
  return long.slice(0, typeof maxLength === "number" ? Math.min(maxLength, length) : length);
};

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

  const withoutNulls = (members: readonly Json[]) =>
    members.filter((member) => !isNull(recordOf(member)));
  const mayBeNull = (schema: Schema): boolean => membersOf(schema).some(isNull);

  /** A flat schema without its null: a union with one member left is that member. */
  const core = (own: Schema, seen: readonly Json[] = []): Schema => {
    if (own["anyOf"] === undefined) return own;
    const members = withoutNulls(listOf(own["anyOf"]));
    const beside = without(own, "anyOf");
    if (members.length === 1) return combined([flat(recordOf(members[0]), seen), beside]);
    return members.length === 0 ? beside : { ...own, anyOf: members };
  };

  const flatOf = (schema: Schema, seen: readonly Json[]): Schema => {
    const own = resolve(schema);
    const { allOf, nullable, ...rest } = own;
    if (allOf === undefined) return normal(own);
    const beside = normal(rest);
    if (seen.includes(allOf)) return beside;
    const within = [...seen, allOf];
    const parts = listOf(allOf).map((part) => flat(recordOf(part), within));
    const merged = combined([...parts.map((part) => core(part, within)), core(beside, within)]);
    const isNullable =
      nullable === true ||
      mayBeNull(beside) ||
      (parts.length > 0 && parts.every(mayBeNull) && isOnlySaid(beside));
    return isNullable ? normal({ ...merged, nullable: true }) : merged;
  };

  // A document names most of its schemas many times, so what each comes to is kept.
  const flats = new WeakMap<Schema, Schema>();
  /** The schema behind any `$ref`, its `allOf` merged into one and its ways of writing brought to one. */
  const flat = (schema: Schema, seen: readonly Json[] = []): Schema => {
    if (seen.length > 0) return flatOf(schema, seen);
    const known = flats.get(schema);
    if (known !== undefined) return known;
    const made = flatOf(schema, seen);
    flats.set(schema, made);
    return made;
  };

  /** The schema of `anyOf: [X, null]` is X's; any other schema is its own. */
  const withoutNull = (schema: Schema): Schema => core(flat(schema));

  /** The `$ref`s that name what a schema holds: its own, or those of its members or its items. */
  const refsOf = (schema: Schema): readonly string[] => {
    const ref = textOf(schema["$ref"]);
    if (ref !== undefined) return [ref];
    const own = normal(schema);
    const members = [...membersOf(own), ...listOf(own["allOf"]).map(recordOf)];
    const within = [...members, ...(isRecord(own["items"]) ? [own["items"]] : [])];
    return within.flatMap(refsOf);
  };

  const isOmitted = (schema: Schema, omit: Omit | undefined): boolean =>
    omit !== undefined && flat(schema)[omit] === true;

  /** The values a schema allows: its own, or those of its members when each allows only some. */
  const valuesOf = (schema: Schema, seen: readonly string[] = []): readonly Json[] => {
    const own = listOf(schema["enum"]);
    if (own.length > 0) return own;
    const members = membersOf(schema)
      .filter((member) => !isNull(member) && !refsOf(member).some((ref) => seen.includes(ref)))
      .map((member) => valuesOf(flat(member), [...seen, ...refsOf(member)]));
    return members.some((values) => values.length === 0) ? [] : [...new Set(members.flat())];
  };

  /** The schema of a property that two members of a union have: what either of them lets through. */
  const either = (a: Schema, b: Schema): Schema => {
    if (a === b) return a;
    const isObject = [a, b].some((side) => side["$ref"] === undefined && side["properties"]);
    if (isObject || typeOf(a) !== typeOf(b)) {
      const description = a["description"] ?? b["description"];
      return { ...(description === undefined ? {} : { description }), anyOf: [a, b] };
    }
    const [first, second] = [listOf(a["enum"]), listOf(b["enum"])];
    return first.length > 0 && second.length > 0
      ? { ...a, enum: [...new Set([...first, ...second])] }
      : without(a, "enum");
  };

  interface Properties {
    readonly properties: Readonly<Record<string, Schema>>;
    readonly required: readonly string[];
  }
  const known = new WeakMap<Schema, Properties>();

  /** An object schema's properties, merging those of the members of an `anyOf` of objects. */
  const propertiesOf = (schema: Schema): Properties => {
    const kept = known.get(schema);
    if (kept !== undefined) return kept;
    const own = withoutNull(schema);
    const members = membersOf(own)
      .map(withoutNull)
      .filter((member) => member["type"] === "object" || member["properties"] !== undefined);
    const shared = new Map<string, Schema>();
    for (const member of members) {
      for (const [name, value] of Object.entries(recordOf(member["properties"]))) {
        const before = shared.get(name);
        const next = normal(recordOf(value));
        shared.set(name, before === undefined ? next : either(before, next));
      }
    }
    const properties = new Map<string, Schema>();
    for (const [name, value] of Object.entries(recordOf(own["properties"]))) {
      const property = normal(recordOf(value));
      const other = shared.get(name);
      properties.set(name, other === undefined ? property : both(property, other));
    }
    for (const [name, property] of shared) {
      if (!properties.has(name)) properties.set(name, property);
    }
    const requiredBy = (source: Schema) => listOf(source["required"]).map(String);
    // A property is sure to be there when the object itself or every one of its members asks for it.
    const byAll = members
      .map(requiredBy)
      .reduce<readonly string[] | undefined>(
        (all, names) => (all === undefined ? names : all.filter((name) => names.includes(name))),
        undefined,
      );
    const made = {
      properties: Object.fromEntries(properties),
      required: [...requiredBy(own), ...(byAll ?? [])],
    };
    known.set(schema, made);
    return made;
  };

  const typeOf = (schema: Schema): string => {
    const ref = textOf(schema["$ref"]);
    if (ref !== undefined && schema["nullable"] !== true) return refName(ref);
    if (ref !== undefined) return `${refName(ref)} | null`;
    const own = normal(schema);
    const members = membersOf(own);
    if (members.length > 0) return [...new Set(members.map(typeOf))].join(" | ");
    const parts = listOf(own["allOf"]).map(recordOf);
    if (parts.length > 0) {
      // A part that only adds properties or a description has no name to show beside one that has.
      const names = [...new Set(parts.map(typeOf))].filter((name) => name !== "any");
      return names.length === 0
        ? "any"
        : names.map((name) => (name.includes(" | ") ? `(${name})` : name)).join(" & ");
    }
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
    // What stands for a thing within itself, whose example would only repeat it.
    const stop = (part: Schema): unknown => {
      if (withoutNull(part)["type"] === "array") return [];
      return mayBeNull(flat(part)) ? null : {};
    };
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
      const shown = Object.entries(properties)
        .filter(([, property]) => !isOmitted(property, omit))
        .filter(([name, property]) => required.includes(name) || !isCyclic(property));
      const most = inner["maxProperties"];
      const within =
        typeof most === "number" && shown.length > most
          ? shown
              .toSorted(([a], [b]) => Number(required.includes(b)) - Number(required.includes(a)))
              .slice(0, most)
          : shown;
      return Object.fromEntries(
        within.map(([name, property]) => [
          name,
          isCyclic(property) ? stop(property) : exampleOf(property, omit, depth + 1, seen),
        ]),
      );
    }
    switch (inner["type"]) {
      case "string":
        return stringOf(inner);
      case "number":
      case "integer":
        return numberOf(inner);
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
