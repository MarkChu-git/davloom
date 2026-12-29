import { JSON_TYPE, encoded } from "./literals";
import { parameterExample, type Place } from "./parameters";
import {
  createSchemaReader,
  givenExample,
  isRecord,
  listOf,
  recordOf,
  textOf,
  type Field,
  type Json,
  type Schema,
  type SchemaReader,
} from "./schema";

// An OpenAPI document (3.0 or 3.1) as the data of an API reference: its operations, in groups,
// each with its fields and an example of its request and its answer. Pure functions and no
// component, so a build can import the addresses to prerender.

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS", "TRACE"] as const;
export type Method = (typeof METHODS)[number];

export interface Response {
  /** The status as the document writes it: `200`, `4XX` or `default`. */
  readonly status: string;
  readonly description: string;
  readonly type: string | undefined;
  readonly fields: readonly Field[];
  readonly example: unknown;
  /** The schema of the answer's JSON body, when it has one. */
  readonly schema: Schema | undefined;
}

export interface RequestBody {
  /** `application/json`, or another type that is JSON. */
  readonly mediaType: string;
  /** Whether the call must have it. */
  readonly required: boolean;
  readonly type: string;
  readonly fields: readonly Field[];
  readonly example: unknown;
  readonly schema: Schema;
}

export interface Operation {
  readonly id: string;
  /** The operation's address below the reference: its id in lower case, words joined by `-`. */
  readonly slug: string;
  readonly method: Method;
  readonly path: string;
  readonly summary: string;
  /** What the document says at length, in Markdown, when it says more than the summary. */
  readonly description: string | undefined;
  /** A short name for the sidebar, the page's heading and the search. */
  readonly title: string;
  readonly group: string;
  /** True for an operation anyone may call, as far as the document says. */
  readonly isPublic: boolean;
  /**
   * Whether the document says who may call it. Many that say nothing do need a key, so a page must
   * not call their operations open.
   */
  readonly isAccessKnown: boolean;
  /** The security schemes a call must satisfy together, by name; the first choice if there are more. */
  readonly security: readonly string[];
  readonly isDeprecated: boolean;
  readonly pathParameters: readonly Field[];
  readonly queryParameters: readonly Field[];
  readonly headerParameters: readonly Field[];
  readonly cookieParameters: readonly Field[];
  /**
   * What the example writes for each parameter that has one, by name, as the request carries it: a
   * value in the path and a header, `name=value` (or several) in the query and a cookie.
   */
  readonly examplePath: Readonly<Record<string, string>>;
  readonly exampleQuery: Readonly<Record<string, string>>;
  readonly exampleHeaders: Readonly<Record<string, string>>;
  readonly exampleCookies: Readonly<Record<string, string>>;
  /** The JSON body, when the operation takes one. */
  readonly body: RequestBody | undefined;
  /** The media type of a body that is not JSON, of which no example is made. */
  readonly otherBody: string | undefined;
  readonly responses: readonly Response[];
}

/** An example of an operation the host gives, in place of the document's own. */
export interface OperationExample {
  /** The query parameters the example request sends. */
  readonly query?: Readonly<Record<string, string>>;
  readonly body?: unknown;
  /** The answer on success. */
  readonly response?: unknown;
}

export interface OperationGroup {
  readonly title: string;
  readonly operations: readonly Operation[];
}

export interface OpenApiOptions {
  /** Examples by operation id. Without one, the document's own is shown, or one made from the types. */
  readonly examples?: Readonly<Record<string, OperationExample>>;
  /** Short titles by operation id; an operation without one is called by its summary. */
  readonly titles?: Readonly<Record<string, string>>;
  /** The group an operation is listed in. By default its first tag, or `Other`. */
  readonly groupOf?: (operation: {
    readonly id: string;
    readonly path: string;
    readonly tags: readonly string[];
  }) => string;
  /** The groups in order; others follow. By default the order of the document's `tags`. */
  readonly groupOrder?: readonly string[];
  /** Operations the document calls public that do need the document's security, by id. */
  readonly needSecurity?: readonly string[];
}

/** An API reference: what its pages, its sidebar and its search read. */
export interface OpenApiReference {
  /** Every operation, in the order of the document. */
  readonly operations: readonly Operation[];
  readonly groups: readonly OperationGroup[];
  readonly securitySchemes: Readonly<Record<string, Schema>>;
  /** The address of the first server, its variables at their defaults; none for a relative one. */
  readonly serverUrl: string | undefined;
  readonly reader: SchemaReader;
  /** The operation at an address, with or without slashes around it. */
  readonly operationBySlug: (slug: string) => Operation | undefined;
  /** The operation before and after one, in the order of the sidebar. */
  readonly neighbours: (operation: Operation) => {
    readonly previous: Operation | undefined;
    readonly next: Operation | undefined;
  };
}

const OTHER = "Other";

/** `post-keys`, `patch-keys-id`: an operation's id as an address. */
export const slugOf = (id: string): string =>
  id
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");

/** The text without the slashes that end it, and those that start it if `start` says so. */
const withoutSlashes = (text: string, start: boolean): string => {
  let from = 0;
  let to = text.length;
  while (to > 0 && text.charAt(to - 1) === "/") to -= 1;
  if (start) while (from < to && text.charAt(from) === "/") from += 1;
  return text.slice(from, to);
};

/**
 * An example of a JSON body as the value it is. Some documents write it as the text of the JSON
 * (`"{\n  \"query\": …}"`), which would go out as one string.
 */
const valueOf = (example: Json, isText: () => boolean): Json => {
  if (typeof example !== "string" || isText()) return example;
  try {
    const value: Json = JSON.parse(example);
    return typeof value === "object" && value !== null ? value : example;
  } catch {
    return example;
  }
};

/**
 * The JSON of the example of a parameter that is JSON. An example given as text may be the JSON
 * itself: a number is then sent as it is written, because reading a long one would change it.
 */
const jsonOf = (example: Json, isText: () => boolean): string => {
  if (typeof example === "string") {
    try {
      const value: Json = JSON.parse(example);
      if (typeof value === "string") return example.trim();
      if (!isText()) {
        return typeof value === "object" && value !== null ? JSON.stringify(value) : example.trim();
      }
    } catch {
      // Not JSON, so it is the text to send.
    }
  }
  return JSON.stringify(example);
};

/** Whether a status says that the call was done, or where to go on. */
const isDone = ({ status }: Pick<Response, "status">): boolean => /^[23]/.test(status);

/** An object with values that are worked out when they are first read, and then kept. */
const kept = <T>(make: () => T): (() => T) => {
  let made: { readonly value: T } | undefined;
  return () => (made ??= { value: make() }).value;
};

const choices = (list: Json) => listOf(list).map((choice) => Object.keys(recordOf(choice)));

export const readOpenApi = (document: Json, options: OpenApiOptions = {}): OpenApiReference => {
  const root = recordOf(document);
  const reader = createSchemaReader(root);
  const { resolve } = reader;
  const { examples = {}, titles = {}, needSecurity = [] } = options;
  const groupOf = options.groupOf ?? (({ tags }) => tags[0] ?? OTHER);
  const groupOrder =
    options.groupOrder ??
    listOf(root["tags"]).flatMap((tag) => textOf(recordOf(tag)["name"]) ?? []);

  /** The JSON body in a `content`: its schema, and the example written beside it. */
  const jsonIn = (
    content: Json,
  ): { mediaType: string; schema: Schema; example: Json } | undefined => {
    const found = Object.entries(recordOf(content)).find(([type]) => JSON_TYPE.test(type));
    const media = recordOf(found?.[1]);
    const schema = recordOf(media["schema"]);
    return found === undefined
      ? undefined
      : {
          mediaType: found[0],
          schema,
          example: valueOf(givenExample(media, resolve), () => reader.isText(schema)),
        };
  };

  /** An answer. `own` is the example the host gives of the operation's answer of success. */
  const responseOf = (status: string, value: Json, own: Json): Response => {
    const response = resolve(recordOf(value));
    const found = jsonIn(response["content"]);
    // JSON the document says nothing of has no type and no example to show.
    const json =
      found?.example === undefined && Object.keys(found?.schema ?? {}).length === 0
        ? undefined
        : found;
    // `null` is an example like any other.
    const given = own === undefined ? json?.example : own;
    // Fields and examples are worked out when a page asks for them: a large document has thousands.
    const fields = kept(() => (json === undefined ? [] : reader.fields(json.schema, "writeOnly")));
    const shown = kept(() => {
      if (json === undefined) return undefined;
      return given === undefined ? reader.exampleOf(json.schema, "writeOnly") : given;
    });
    return {
      status,
      description: textOf(response["description"]) ?? "",
      type: json === undefined ? undefined : reader.typeOf(json.schema),
      get fields() {
        return fields();
      },
      get example() {
        return shown();
      },
      schema: json?.schema,
    };
  };

  const bodyOf = (body: Schema, given: Json): RequestBody | undefined => {
    const json = jsonIn(body["content"]);
    if (json === undefined) return undefined;
    const type = reader.typeOf(json.schema);
    const fields = kept(() => reader.fields(json.schema, "readOnly"));
    const shown = kept((): unknown => {
      const example = given === undefined ? json.example : given;
      if (example !== undefined) return example;
      const made = reader.exampleOf(json.schema, "readOnly");
      // Any JSON will do, and an object is what most calls send.
      return made === null && type === "any" ? {} : made;
    });
    return {
      mediaType: json.mediaType,
      required: body["required"] === true,
      type,
      get fields() {
        return fields();
      },
      get example() {
        return shown();
      },
      schema: json.schema,
    };
  };

  /** The first way the document lists to be allowed in: the names of its schemes, or none. */
  const securityOf = (id: string, own: Json): readonly string[] => {
    const shared = choices(root["security"]);
    const wanted = own === undefined ? shared : choices(own);
    // An empty choice among them means that a call without any is taken too.
    const isOpen = wanted.length === 0 || wanted.some((names) => names.length === 0);
    if (!isOpen) return wanted[0] ?? [];
    return needSecurity.includes(id) ? (shared.find((names) => names.length > 0) ?? []) : [];
  };

  const operationOf = (path: string, method: Method, item: Schema, value: Json): Operation => {
    const operation = recordOf(value);
    const id = textOf(operation["operationId"]) ?? `${method.toLowerCase()}${path}`;
    const example = Object.hasOwn(examples, id) ? examples[id] : undefined;
    const title = Object.hasOwn(titles, id) ? titles[id] : undefined;
    const summary = textOf(operation["summary"]) ?? id;
    const description = textOf(operation["description"]);
    // The path's parameters hold for every method, unless the method says otherwise of one.
    const parameters = new Map<string, Schema>();
    for (const given of [...listOf(item["parameters"]), ...listOf(operation["parameters"])]) {
      const parameter = resolve(recordOf(given));
      parameters.set(`${String(parameter["in"])} ${String(parameter["name"])}`, parameter);
    }
    const inPlace = (place: Place) => {
      const found = [...parameters.values()]
        .filter((parameter) => parameter["in"] === place)
        .map((parameter) => {
          const json = jsonIn(parameter["content"]);
          const schema = recordOf(parameter["schema"] ?? json?.schema);
          const field = reader.field(
            textOf(parameter["name"]) ?? "",
            schema,
            parameter["required"] === true,
          );
          const own = resolve(schema);
          const given =
            givenExample(parameter, resolve) ??
            json?.example ??
            listOf(own["examples"])[0] ??
            own["example"] ??
            // A default is what the call means without the parameter, so only one it must have is
            // written with it.
            (field.required ? own["default"] : undefined);
          return {
            field: {
              ...field,
              description: textOf(parameter["description"]) ?? field.description,
            },
            example: parameterExample(
              parameter,
              place,
              given,
              json === undefined || given === undefined
                ? undefined
                : jsonOf(given, () => reader.isText(schema)),
            ),
          };
        });
      return {
        fields: found.map(({ field }) => field),
        examples: Object.fromEntries(
          found.flatMap(({ field, example: text }) =>
            text === undefined ? [] : [[field.name, text]],
          ),
        ),
      };
    };
    const inPath = inPlace("path");
    const inQuery = inPlace("query");
    const inHeader = inPlace("header");
    const inCookie = inPlace("cookie");
    const requestBody = resolve(recordOf(operation["requestBody"]));
    const { content } = requestBody;
    const body = bodyOf(requestBody, example?.body);
    const security = securityOf(id, operation["security"]);
    const answers = Object.entries(recordOf(operation["responses"])).filter(
      ([status]) => !status.startsWith("x-"),
    );
    // Without an answer of success by its status, `default` is the one (`successOf`).
    const isSuccess = (status: string): boolean =>
      status.startsWith("2") ||
      (status === "default" && !answers.some(([other]) => isDone({ status: other })));
    return {
      id,
      slug: slugOf(id),
      method,
      path,
      summary,
      description: description?.trim() === summary.trim() ? undefined : description,
      title: title ?? summary,
      group: groupOf({ id, path, tags: listOf(operation["tags"]).map(String) }),
      isPublic: security.length === 0,
      isAccessKnown:
        security.length > 0 || (operation["security"] ?? root["security"]) !== undefined,
      security,
      isDeprecated: operation["deprecated"] === true,
      pathParameters: inPath.fields,
      queryParameters: inQuery.fields,
      headerParameters: inHeader.fields,
      cookieParameters: inCookie.fields,
      examplePath: inPath.examples,
      exampleQuery:
        example?.query === undefined
          ? inQuery.examples
          : Object.fromEntries(
              Object.entries(example.query).map(([name, text]) => [
                name,
                `${encoded(name)}=${encoded(text)}`,
              ]),
            ),
      exampleHeaders: inHeader.examples,
      exampleCookies: inCookie.examples,
      body,
      otherBody: body === undefined ? Object.keys(recordOf(content))[0] : undefined,
      responses: answers.map(([status, response]) =>
        responseOf(status, response, isSuccess(status) ? example?.response : undefined),
      ),
    };
  };

  const taken = new Set<string>();
  /** The operation with an address no other has: a second one of the same gets a number. */
  const addressed = (operation: Operation): Operation => {
    // An id of nothing but signs has no letters for an address.
    const base = operation.slug === "" ? "operation" : operation.slug;
    let slug = base;
    for (let count = 2; taken.has(slug); count += 1) slug = `${base}-${count}`;
    taken.add(slug);
    return slug === operation.slug ? operation : { ...operation, slug };
  };

  const operations = Object.entries(recordOf(root["paths"])).flatMap(([path, value]) => {
    const item = resolve(recordOf(value));
    return METHODS.flatMap((method) => {
      const operation = item[method.toLowerCase()];
      return isRecord(operation) ? [addressed(operationOf(path, method, item, operation))] : [];
    });
  });

  const rankOf = (title: string): number => {
    const index = groupOrder.indexOf(title);
    return index === -1 ? groupOrder.length : index;
  };
  const groups = [...new Set(operations.map((operation) => operation.group))]
    .toSorted((a, b) => rankOf(a) - rankOf(b))
    .map((title) => ({
      title,
      operations: operations.filter((operation) => operation.group === title),
    }));
  const ordered = groups.flatMap((group) => group.operations);

  const server = recordOf(listOf(root["servers"])[0]);
  const url = textOf(server["url"])?.replace(
    /\{([^{}]+)\}/g,
    (_, name: string) =>
      textOf(recordOf(recordOf(server["variables"])[name])["default"]) ?? `<${name}>`,
  );

  return {
    operations,
    groups,
    securitySchemes: Object.fromEntries(
      Object.entries(recordOf(recordOf(root["components"])["securitySchemes"])).map(
        ([name, scheme]) => [name, resolve(recordOf(scheme))],
      ),
    ),
    serverUrl:
      url !== undefined && /^https?:\/\//i.test(url) ? withoutSlashes(url, false) : undefined,
    reader,
    operationBySlug: (slug) => {
      const address = withoutSlashes(slug, true);
      return operations.find((operation) => operation.slug === address);
    },
    neighbours: (operation) => {
      const index = ordered.findIndex((candidate) => candidate.slug === operation.slug);
      return index === -1
        ? { previous: undefined, next: undefined }
        : { previous: ordered[index - 1], next: ordered[index + 1] };
    },
  };
};

/**
 * Whether an answer refuses the call. `default` stands for the statuses not named, so it is a
 * refusal beside an answer of success, and the answer itself where there is none.
 */
export const isRefusal = ({ responses }: Operation, response: Response): boolean =>
  /^[45]/.test(response.status) || (response.status === "default" && responses.some(isDone));

/** A body an operation refuses with, and every status that has it. */
export interface Refusal {
  readonly statuses: readonly string[];
  /** Whether every refusal of the operation has it, so that a page need not say which do. */
  readonly isOfAll: boolean;
  readonly response: Response;
}

/** The bodies an operation refuses with, each once, in the order of their first status. */
export const refusalsOf = (operation: Operation): readonly Refusal[] => {
  const found = new Map<string, { statuses: string[]; response: Response }>();
  const refused = operation.responses.filter((response) => isRefusal(operation, response));
  for (const response of refused) {
    if (response.fields.length === 0) continue;
    const key = JSON.stringify([response.type, response.schema]);
    const known = found.get(key);
    if (known === undefined) found.set(key, { statuses: [response.status], response });
    else known.statuses.push(response.status);
  }
  return [...found.values()].map(({ statuses, response }) => ({
    statuses,
    response,
    isOfAll: statuses.length === refused.length,
  }));
};

/** The first refusal that has fields. */
export const refusalOf = (operation: Operation): Response | undefined =>
  refusalsOf(operation)[0]?.response;

/** The first successful answer of an operation, the one the example response shows. */
export const successOf = (operation: Operation): Response | undefined =>
  operation.responses.find(({ status }) => status.startsWith("2")) ??
  operation.responses.find(
    (response) => response.status === "default" && !isRefusal(operation, response),
  );
