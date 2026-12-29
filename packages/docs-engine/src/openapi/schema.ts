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
export const isOnlySaid = (schema: Schema): boolean => Object.keys(schema).every(isAnnotation);

/** The example values a schema can give, which are of the whole value and not of a part of it. */
const EXAMPLES = ["examples", "example", "default"] as const;

/**
 * The schema with the ways of saying one thing brought to one: a list of types and `nullable`
 * become `anyOf`, `oneOf` becomes `anyOf`, and `const` an enum of one value.
 */
export const normal = (schema: Schema): Schema => {
  const { nullable, oneOf, const: only, ...rest } = schema;
  let next: Schema = rest;
  if (oneOf !== undefined) {
    const any = listOf(next["anyOf"]);
    next = { ...next, anyOf: any.length === 0 ? listOf(oneOf) : bothUnions(any, listOf(oneOf)) };
  }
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

/** The schema without some of what it says. */
export const without = (schema: Schema, ...keys: readonly string[]): Schema =>
  Object.fromEntries(Object.entries(schema).filter(([key]) => !keys.includes(key)));

/** What makes a schema more than one simple value: two of these cannot be laid over each other. */
const PARTS = ["$ref", "properties", "items", "anyOf", "oneOf", "allOf"];

/** Whether two values are the same as JSON, whichever order their names are in. */
const isSame = (a: Json, b: Json): boolean => {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    const [some, others] = [listOf(a), listOf(b)];
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      some.length === others.length &&
      some.every((item, at) => isSame(item, others[at]))
    );
  }
  if (!isRecord(a) || !isRecord(b)) return false;
  const names = Object.keys(a);
  return (
    names.length === Object.keys(b).length &&
    names.every((name) => Object.hasOwn(b, name) && isSame(a[name], b[name]))
  );
};

/** The values of one list that are in the other too. */
const sharedOf = (a: readonly Json[], b: readonly Json[]): readonly Json[] =>
  a.filter((value) => b.some((other) => isSame(value, other)));

/** The one schema that asks what both do. */
const both = (a: Schema, b: Schema): Schema => {
  const isSimple = PARTS.every((key) => a[key] === undefined && b[key] === undefined);
  if (!isSimple && !isOnlySaid(a) && !isOnlySaid(b)) return { allOf: [a, b] };
  const values = sharedOf(listOf(b["enum"]), listOf(a["enum"]));
  return { ...a, ...b, ...(values.length > 0 ? { enum: values } : {}) };
};

/** The values a schema itself allows, or none when it does not list them. */
const listedOf = (schema: Json): readonly Json[] =>
  "const" in recordOf(schema) ? [recordOf(schema)["const"]] : listOf(recordOf(schema)["enum"]);

const namedTypes = (schema: Schema): readonly Json[] =>
  Array.isArray(schema["type"]) ? listOf(schema["type"]) : [schema["type"]];
/** Whether a schema says that its value is an object, and nothing else. */
const isOnlyObject = (schema: Schema): boolean =>
  schema["nullable"] !== true && namedTypes(schema).every((type) => type === "object");
/** Whether a schema says that its value may be something else than an object. */
const isOtherToo = (schema: Schema): boolean =>
  schema["nullable"] === true ||
  namedTypes(schema).some((type) => type !== undefined && type !== "object") ||
  listedOf(schema).some((value) => !isRecord(value));

/** The types a value of both schemas may have, or `undefined` where neither names any. */
const sharedTypes = (one: Schema, other: Schema): readonly Json[] | undefined => {
  const [mine, its] = [one, other].map((schema) => {
    const types = namedTypes(schema);
    if (types.length === 0 || types.includes(undefined)) return undefined;
    const known = [...types, ...(schema["nullable"] === true ? ["null"] : [])];
    // A whole number is a number too.
    return known.includes("number") ? [...known, "integer"] : known;
  });
  return its === undefined ? mine : (mine?.filter((type) => its.includes(type)) ?? its);
};
/** Whether two schemas name types of which no value has both. */
const areTypesApart = (one: Schema, other: Schema): boolean =>
  sharedTypes(one, other)?.length === 0;
/** Whether a schema that lists its values has null among them, or says so apart from the list. */
const mayListNull = (schema: Schema): boolean => {
  const values = listedOf(schema);
  return schema["nullable"] === true || values.length === 0 || values.includes(null);
};
/** Whether only null has the types that two schemas name. */
const isNullAlone = (one: Schema, other: Schema): boolean => {
  const shared = sharedTypes(one, other) ?? [];
  return shared.length > 0 && shared.every((type) => type === "null");
};

/** What a schema leaves a value that is no object. */
const notObject = (schema: Schema): Schema => {
  const { nullable, properties: _properties, required: _required, ...rest } = schema;
  const types = namedTypes(schema).filter((type) => type !== undefined && type !== "object");
  const known = nullable === true ? [...types, "null"] : types;
  const values = listOf(schema["enum"]).filter((value) => !isRecord(value));
  return {
    ...rest,
    ...(known.length > 0 ? { type: known } : {}),
    ...(values.length > 0 ? { enum: values } : {}),
  };
};

/** Whether no object fits both schemas, as far as the values say that a property must have. */
const areObjectsApart = (one: Schema, other: Schema): boolean => {
  const [mine, its] = [recordOf(one["properties"]), recordOf(other["properties"])];
  return [...listOf(one["required"]), ...listOf(other["required"])]
    .map(String)
    .some(
      (name) =>
        Object.hasOwn(mine, name) && Object.hasOwn(its, name) && isApart(mine[name], its[name]),
    );
};

/** Whether no value fits both schemas, as far as their types and the values they list say. */
const isApart = (a: Json, b: Json): boolean => {
  const [some, others] = [listedOf(a), listedOf(b)];
  if (some.length > 0 && others.length > 0 && sharedOf(some, others).length === 0) return true;
  const pair = [recordOf(a), recordOf(b)] as const;
  if (areTypesApart(...pair)) return true;
  // Properties ask nothing of a value that is no object, so they count where it has to be one, or
  // where neither schema speaks of another value.
  return (pair.some(isOnlyObject) || !pair.some(isOtherToo)) && areObjectsApart(...pair);
};

/**
 * Two unions that both hold, as one: each member of the one with each of the other. Of long ones,
 * each member with only the first of the other union that fits it, so none is lost. Two that only a
 * value that is no object fits come last, without their properties, and stand in for no other pair:
 * past the limit, only those with a member that none of them has yet. Null alone comes last of all.
 */
const MAX_MEMBERS = 32;
type Pair = readonly [Json, Json];
const bothUnions = (a: readonly Json[], b: readonly Json[]): readonly Json[] => {
  const [ones, others] = [new Set<Json>(), new Set<Json>()];
  const [lastOnes, lastOthers] = [new Set<Json>(), new Set<Json>()];
  const [all, kept, last]: [Pair[], Pair[], Pair[]] = [[], [], []];
  let nulls: readonly Json[] = [];
  for (const one of a) {
    for (const other of b) {
      const isNew = !ones.has(one) || !others.has(other);
      // Past the limit only a pair with a member not seen yet counts, and often none is left.
      if (all.length > MAX_MEMBERS && !isNew) {
        if (others.size === b.length) break;
        continue;
      }
      if (isApart(one, other)) continue;
      if (isNullAlone(recordOf(one), recordOf(other))) {
        if ([one, other].map(recordOf).every(mayListNull)) nulls = [{ type: "null" }];
        continue;
      }
      if (areObjectsApart(recordOf(one), recordOf(other))) {
        if (last.length < MAX_MEMBERS || !lastOnes.has(one) || !lastOthers.has(other)) {
          lastOnes.add(one);
          lastOthers.add(other);
          last.push([notObject(recordOf(one)), notObject(recordOf(other))]);
        }
        continue;
      }
      ones.add(one);
      others.add(other);
      if (all.length <= MAX_MEMBERS) all.push([one, other]);
      if (isNew) kept.push([one, other]);
    }
  }
  const pairs = [...(all.length <= MAX_MEMBERS ? all : kept), ...last];
  return [...pairs.map((pair) => ({ allOf: pair })), ...nulls];
};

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
      const said = key === "examples" ? listOf(value)[0] : value;
      if (isPartial && EXAMPLES.some((name) => name === key) && typeof said === "object") {
        Object.assign(hints, recordOf(said));
      } else if (key === "properties") {
        const properties = new Map(Object.entries(recordOf(known)));
        for (const [name, property] of Object.entries(recordOf(value))) {
          const before = properties.get(name);
          properties.set(
            name,
            before === undefined ? property : both(recordOf(before), recordOf(property)),
          );
        }
        merged[key] = Object.fromEntries(properties);
      } else if (key === "required") {
        merged[key] = [...new Set([...listOf(known), ...listOf(value)])];
      } else if (key === "anyOf" && known !== undefined) {
        merged[key] = bothUnions(listOf(known), listOf(value));
      } else if (key === "enum") {
        const shared = sharedOf(listOf(value), listOf(known));
        // A list of no values, which some documents have, asks nothing.
        const asked = listOf(value).length > 0 ? value : (known ?? value);
        merged[key] = shared.length > 0 ? shared : asked;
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

/** The value a schema itself gives for an example, or `undefined`. */
const shownBy = (schema: Schema): Json =>
  [
    listOf(schema["examples"])[0],
    schema["example"],
    schema["default"],
    listOf(schema["enum"])[0],
  ].find((value) => value !== undefined);

/** One end of the numbers a schema allows. */
interface Limit {
  readonly at: number;
  /** Whether the number itself is not allowed. */
  readonly isOpen: boolean;
}

/** The stricter of a schema's limits on one side, `sign` being 1 for the least and -1 for the most. */
const limitOf = (schema: Schema, name: string, exclusive: string, sign: 1 | -1): Limit => {
  const own = schema[name];
  const open = schema[exclusive];
  // 3.1 writes the limit itself in the second; 3.0 says there of the first that it is exclusive.
  const limits: Limit[] = [
    ...(typeof own === "number" ? [{ at: own, isOpen: open === true }] : []),
    ...(typeof open === "number" ? [{ at: open, isOpen: true }] : []),
  ];
  return limits.reduce(
    (known, next) => {
      const by = (next.at - known.at) * sign;
      return by > 0 || (by === 0 && next.isOpen) ? next : known;
    },
    { at: -sign * Infinity, isOpen: false },
  );
};

/** The number a step away, or the next one there is where a step is lost in a very large number. */
const stepFrom = (at: number, by: number): number => {
  if (!Number.isFinite(at)) return at;
  let step = by;
  while (at + step === at) step *= 2;
  return at + step;
};

/** A number as near to 0 as the schema's limits let it be, by a half where a limit is open. */
const numberOf = (schema: Schema): number => {
  const least = limitOf(schema, "minimum", "exclusiveMinimum", 1);
  const most = limitOf(schema, "maximum", "exclusiveMaximum", -1);
  if (schema["type"] === "integer") {
    const low = least.isOpen ? stepFrom(Math.floor(least.at), 1) : Math.ceil(least.at);
    const high = most.isOpen ? stepFrom(Math.ceil(most.at), -1) : Math.floor(most.at);
    return low > 0 ? low : Math.min(high, 0) + 0;
  }
  const isAbove = least.at < 0 || (least.at === 0 && !least.isOpen);
  const isBelow = most.at > 0 || (most.at === 0 && !most.isOpen);
  if (isAbove && isBelow) return 0;
  const [near, far, by] = isAbove ? [most, least, -0.5] : [least, most, 0.5];
  if (!near.isOpen || !Number.isFinite(near.at)) return near.at;
  const next = stepFrom(near.at, by);
  if (by < 0 ? far.at < next : far.at > next) return next;
  if (next === far.at && !far.isOpen) return next;
  // Halfway to the other limit where a step would go past it, or that limit when none is between.
  const middle = near.at + (far.at - near.at) / 2;
  return middle === near.at ? far.at : middle;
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
  /** What one `$ref` names, as it is written there. */
  readonly pointedTo: (ref: string) => Schema;
  /** The type of a schema as the reference writes it. */
  readonly typeOf: (schema: Schema) => string;
  /** Whether a text can be a value of the schema. */
  readonly isText: (schema: Schema) => boolean;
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

/** A schema a value can be of, and the `$ref`s that led to it. */
interface Leaf {
  readonly schema: Schema;
  readonly refs: readonly string[];
}

/** How many schemas are looked at to take one union apart, for unions that never end. */
const MAX_STEPS = 4096;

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

  // How often a schema was found within itself and left there.
  let cuts = 0;

  const flatOf = (schema: Schema, seen: readonly Json[]): Schema => {
    const ref = textOf(schema["$ref"]);
    if (ref !== undefined) {
      const { $ref: _ref, ...said } = schema;
      const target = recordOf(pointedTo(document, ref));
      if (seen.includes(target)) {
        cuts += 1;
        return normal(said);
      }
      const within = [...seen, target];
      const named = flat(target, within);
      // What only says something goes over what the `$ref` names; what asks something is asked too.
      if (isOnlySaid(without(said, "nullable"))) return normal({ ...named, ...said });
      const merged = combined([core(named, within), core(normal(said), within)]);
      return said["nullable"] === true ? normal({ ...merged, nullable: true }) : merged;
    }
    const { allOf, nullable, ...rest } = schema;
    if (allOf === undefined) return normal(schema);
    const beside = normal(rest);
    if (seen.includes(allOf)) {
      cuts += 1;
      return beside;
    }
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
    const known = flats.get(schema);
    if (known !== undefined) return known;
    const before = cuts;
    const made = flatOf(schema, seen);
    // One left short by what it was found within is not the schema on its own.
    if (seen.length === 0 || cuts === before) flats.set(schema, made);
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

  /** The names a schema is written with: its `$ref`, or those its `allOf` puts together. */
  const namesOf = (schema: Schema): readonly string[] => {
    const ref = textOf(schema["$ref"]);
    return ref === undefined ? listOf(schema["allOf"]).map(recordOf).flatMap(namesOf) : [ref];
  };

  const walked = (schema: Schema, isEnd: (schema: Schema) => boolean): readonly Leaf[] => {
    const visited = new Set<string>();
    let steps = 0;
    const walk = (
      part: Schema,
      refs: readonly string[],
      path: readonly string[],
    ): readonly Leaf[] => {
      steps += 1;
      const own = flat(part);
      if (steps > MAX_STEPS || isNull(own)) return [];
      const inner = core(own);
      const members = membersOf(inner);
      const ref = textOf(part["$ref"]);
      const within = ref === undefined ? refs : [...refs, ref];
      if (members.length === 0 || isEnd(inner)) return [{ schema: inner, refs: within }];
      const names = [...path, ...namesOf(part)];
      const rest = without(inner, "anyOf");
      // A schema that is one of the union it asks for fits that union by being itself.
      const isItself = members.some((member) => names.includes(textOf(member["$ref"]) ?? ""));
      if (isItself && rest["properties"] !== undefined) return [{ schema: rest, refs: within }];
      // Values listed beside a union leave only the members that have one of them.
      const fitting = members.filter((member) => !isApart(rest, flat(member)));
      if (fitting.length === 0) return [{ schema: rest, refs: within }];
      return fitting
        .filter((member) => !namesOf(member).some((name) => names.includes(name)))
        .flatMap((member) => {
          const name = textOf(member["$ref"]);
          if (!isOnlySaid(rest)) {
            const led = name === undefined ? within : [...within, name];
            return walk({ allOf: [rest, member] }, led, names);
          }
          // Named a second time, it would only give the same again.
          if (name !== undefined && visited.has(name)) return [];
          if (name !== undefined) visited.add(name);
          return walk(member, within, names);
        });
    };
    return walk(schema, [], []);
  };

  /** What `make` gives for a schema, kept for the next time it is asked. */
  const keptFor = <T>(make: (schema: Schema) => T): ((schema: Schema) => T) => {
    const known = new WeakMap<Schema, { readonly value: T }>();
    return (schema) => {
      const made = known.get(schema) ?? { value: make(schema) };
      known.set(schema, made);
      return made.value;
    };
  };

  /**
   * The schemas a value of this one can be of, none of them a union or null: the schema itself, or
   * the members of its unions, however deep, each with what is asked beside the union.
   */
  const leavesOf = keptFor((schema) => walked(schema, () => false));
  /** The same, but a union that gives an example of its own is not taken apart. */
  const shownLeavesOf = keptFor((schema) =>
    walked(schema, (inner) => shownBy(inner) !== undefined),
  );

  /** The values a schema allows: its own, or those of its members when each allows only some. */
  const valuesOf = (schema: Schema): readonly Json[] => {
    const own = listOf(withoutNull(schema)["enum"]);
    if (own.length > 0) return own;
    const values = leavesOf(schema).map((leaf) => listOf(leaf.schema["enum"]));
    return values.some((list) => list.length === 0) ? [] : [...new Set(values.flat())];
  };

  /** The members of a union written in place, and of those within it, or the schema itself. */
  const writtenOf = (schema: Schema): readonly Schema[] => {
    const own = normal(schema);
    const members = membersOf(own);
    return schema["$ref"] === undefined && members.length > 0 && isOnlySaid(without(own, "anyOf"))
      ? members.flatMap(writtenOf)
      : [own];
  };

  const isSimple = (schema: Schema): boolean => PARTS.every((key) => schema[key] === undefined);

  /** What any of several schemas lets through: how the members of a union have one property. */
  const anyOfThem = (schemas: readonly Schema[]): Schema => {
    const different = [...new Set(schemas)];
    const [only] = different;
    if (only === undefined || different.length === 1) return normal(only ?? {});
    const kinds: Schema[] = [];
    for (const next of different.flatMap(writtenOf)) {
      const index = kinds.findIndex(
        (kind) =>
          (kind["$ref"] !== undefined && kind["$ref"] === next["$ref"]) ||
          (isSimple(kind) && isSimple(next) && typeOf(kind) === typeOf(next)),
      );
      const kind = kinds[index];
      if (kind === undefined) {
        kinds.push(next);
        continue;
      }
      const [some, others] = [listOf(kind["enum"]), listOf(next["enum"])];
      kinds[index] =
        some.length > 0 && others.length > 0
          ? { ...kind, enum: [...new Set([...some, ...others])] }
          : without(kind, "enum");
    }
    const said = Object.entries(normal(only)).filter(
      ([key]) =>
        isAnnotation(key) &&
        (!key.endsWith("Only") || different.every((schema) => schema[key] === true)),
    );
    const description = different.map((schema) => schema["description"]).find(textOf);
    return {
      ...Object.fromEntries(said),
      ...(description === undefined ? {} : { description }),
      ...(kinds.length === 1
        ? without(kinds[0] ?? {}, "description", "readOnly", "writeOnly")
        : { anyOf: kinds }),
    };
  };

  interface Properties {
    readonly properties: Readonly<Record<string, Schema>>;
    readonly required: readonly string[];
    /** The schema of every other property, where one says so. */
    readonly others: Schema | undefined;
  }

  /** An object schema's properties, or those of every object a union may be. */
  const propertiesOf = keptFor((schema): Properties => {
    const objects = leavesOf(schema)
      .map((leaf) => leaf.schema)
      .filter((leaf) => leaf["type"] === "object" || leaf["properties"] !== undefined);
    const found = new Map<string, Schema[]>();
    for (const object of objects) {
      for (const [name, value] of Object.entries(recordOf(object["properties"]))) {
        const before = found.get(name);
        if (before === undefined) found.set(name, [recordOf(value)]);
        else before.push(recordOf(value));
      }
    }
    // A property is sure to be there when every one of the objects asks for it.
    const [first = [], ...others] = objects.map((object) => listOf(object["required"]).map(String));
    // `true` only allows more properties, and says nothing of them.
    const more = objects.map((object) => object["additionalProperties"]).filter(isRecord);
    return {
      properties: Object.fromEntries(
        [...found].map(([name, schemas]) => [name, anyOfThem(schemas)]),
      ),
      required: first.filter((name) => others.every((names) => names.includes(name))),
      others: more.length === 0 ? undefined : anyOfThem(more),
    };
  });

  /** What a list holds, one of several lists too, or the schema itself. */
  const heldBy = keptFor((schema): Schema => {
    const leaves = leavesOf(schema).map((leaf) => leaf.schema);
    if (leaves.every((leaf) => leaf["type"] !== "array")) return schema;
    const held = leaves.map((leaf) => (leaf["type"] === "array" ? recordOf(leaf["items"]) : leaf));
    const [only] = held;
    return held.length === 1 && only !== undefined ? only : { anyOf: held };
  });

  /** The types a schema is any of. */
  const typesOf = (schema: Schema): readonly string[] => {
    const ref = textOf(schema["$ref"]);
    if (ref !== undefined) return [refName(ref), ...(schema["nullable"] === true ? ["null"] : [])];
    const members = membersOf(normal(schema));
    return members.length > 0 ? members.flatMap(typesOf) : [oneTypeOf(schema)];
  };
  const typeOf = (schema: Schema): string => [...new Set(typesOf(schema))].join(" | ");

  /** The type of a schema that is no union and has no name. */
  const oneTypeOf = (schema: Schema): string => {
    const own = normal(schema);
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
    const refs = refsOf(schema);
    // A schema within itself is named, and not listed again.
    const isCyclic = refs.some((ref) => seen.includes(ref));
    return {
      name,
      type: typeOf(schema),
      required,
      description: textOf(schema["description"]) ?? textOf(inner["description"]),
      values: valuesOf(schema).map(String),
      children:
        depth >= MAX_DEPTH || isCyclic
          ? []
          : fieldsOf(heldBy(schema), depth + 1, [...seen, ...refs], omit),
    };
  };

  /** The fields of an object schema, or none for any other schema. */
  const fieldsOf = (
    schema: Schema,
    depth: number,
    seen: readonly string[],
    omit: Omit | undefined,
  ): Field[] => {
    const { properties, required, others } = propertiesOf(schema);
    const named = Object.entries(properties)
      .filter(([, property]) => !isOmitted(property, omit))
      .map(([name, property]) =>
        fieldOf(name, property, required.includes(name), depth, seen, omit),
      );
    // A map: any other name, each with a value of one schema, listed as Fumadocs lists it.
    return others === undefined
      ? named
      : [...named, fieldOf(MAP_KEY, others, false, depth, seen, omit)];
  };

  const exampleOf = (
    schema: Schema,
    omit: Omit | undefined,
    depth: number,
    before: readonly string[],
  ): unknown => {
    const inner = flat(schema);
    const given = shownBy(inner);
    if (given !== undefined) return given;
    const ref = textOf(schema["$ref"]);
    const seen = ref === undefined ? before : [...before, ref];
    const isCyclic = (part: Schema) => refsOf(part).some((name) => seen.includes(name));
    // What stands for a thing within itself, whose example would only repeat it.
    const stop = (part: Schema): unknown => {
      if (withoutNull(part)["type"] === "array") return [];
      return mayBeNull(flat(part)) ? null : {};
    };
    if (membersOf(inner).length > 0) {
      const leaves = shownLeavesOf(schema).filter(
        ({ refs }) => !refs.some((name) => before.includes(name)),
      );
      // Rather a member that is not a list of the same again.
      const leaf =
        leaves.find(({ schema: own, refs }) => !refsOf(own).some((name) => refs.includes(name))) ??
        leaves[0];
      if (leaf === undefined) return inner["type"] === "object" ? {} : null;
      return exampleOf(leaf.schema, omit, depth, [...before, ...leaf.refs]);
    }
    if (inner["type"] === "object" || inner["properties"] !== undefined) {
      if (depth >= MAX_DEPTH) return {};
      const { properties, required } = propertiesOf(inner);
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
    pointedTo: (ref) => recordOf(pointedTo(document, ref)),
    typeOf,
    isText: (schema) => leavesOf(schema).some((leaf) => leaf.schema["type"] === "string"),
    fields: (schema, omit) => fieldsOf(heldBy(schema), 1, refsOf(schema), omit),
    field: (name, schema, required) => fieldOf(name, schema, required, MAX_DEPTH, [], undefined),
    exampleOf: (schema, omit) => exampleOf(schema, omit, 0, []),
  };
};
