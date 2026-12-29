import type { EngineTranslator } from "../i18n/messages";
import type { OpenApiReference, Operation } from "./reference";
import type { Requests } from "./requests";

export interface OperationText {
  readonly title: string;
  readonly summary: string;
}

/**
 * What the pages, the sidebar and the Markdown of an API reference ask the site that shows it: the
 * document as it was read, where its pages are, and its words in the language of the page. Only the
 * first three are needed; the rest change what the document says.
 */
export interface ReferenceHost {
  readonly reference: OpenApiReference;
  /** The example requests, from `createRequests`. */
  readonly requests: Requests;
  /** The address of an operation's page. */
  readonly hrefOf: (operation: Operation) => string;
  /** The title and summary of an operation. */
  readonly textOf?: (operation: Operation) => OperationText;
  /** The title of a group. */
  readonly groupTitle?: (title: string) => string;
  /** Any other description of the document: of a field, a parameter, an answer or a type. */
  readonly describe?: (text: string) => string;
  /**
   * What a call must send to be let in, in Markdown on one line. By default a sentence for each
   * security scheme (`accessText`).
   */
  readonly accessOf?: (operation: Operation, t: EngineTranslator) => string;
}
