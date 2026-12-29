// An API reference from an OpenAPI document (3.0 or 3.1), as data: its operations and groups, an
// example of each request in four languages and of each answer, and the TypeScript of its types.
// No component is here, so a build can import it to list the addresses to prerender.

export type { OperationText, ReferenceHost } from "./host";
export { BASE } from "./literals";
export type { Env, Text } from "./literals";
export { accessText, operationMarkdown } from "./markdown";
export { isRefusal, readOpenApi, refusalOf, refusalsOf, slugOf, successOf } from "./reference";
export type {
  Method,
  OpenApiOptions,
  OpenApiReference,
  Operation,
  OperationExample,
  OperationGroup,
  Refusal,
  RequestBody,
  Response,
} from "./reference";
export { createRequests } from "./requests";
export type {
  RequestAccess,
  RequestAuth,
  RequestData,
  RequestHeader,
  RequestLanguage,
  RequestOptions,
  RequestSample,
  Requests,
} from "./requests";
export { MAP_KEY } from "./schema";
export type { Field, Schema, SchemaReader } from "./schema";
export { typeScriptOf } from "./typescript";
export type { TypeScriptOptions } from "./typescript";
