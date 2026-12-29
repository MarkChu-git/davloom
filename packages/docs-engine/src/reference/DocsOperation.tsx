import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Code } from "@astryxdesign/core/Code";
import { CodeBlock } from "@astryxdesign/core/CodeBlock";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Markdown } from "@astryxdesign/core/Markdown";
import { Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { spacingVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { Check, Copy } from "lucide-react";
import type { ReactNode } from "react";
import { shell } from "../code/shell";
import { useCopied } from "../code/useCopied";
import { useEngineT } from "../i18n/context";
import { headingsOf } from "../markdown/headings";
import { PersistedTabs } from "../markdown/PersistedTabs";
import { usePrinting } from "../markdown/printing";
import {
  accessText,
  isRefusal,
  operationMarkdown,
  refusalsOf,
  successOf,
  typeScriptOf,
  type Field,
  type Operation,
  type ReferenceHost,
  type Response,
  type Schema,
} from "../openapi";
import { PageActions } from "../page/PageActions";
import { Pager, type PagerTarget } from "../page/Pager";
import { askAbout, assistantHref } from "../site/assistant";
import { FieldList } from "./FieldList";
import { MethodToken } from "./MethodToken";

// The examples sit beside the operation on a wide window and under its path on a narrow one.
const RAIL_BREAKPOINT = "@media screen and (max-width: 1320px)";
// On paper the examples print in the text, where the narrow page has room for them.
const PRINT = "@media print";

const styles = stylex.create({
  layout: {
    width: "100%",
    maxWidth: "84rem",
    marginInline: "auto",
    paddingInline: { default: spacingVars["--spacing-6"], [PRINT]: 0 },
    paddingBlock: { default: spacingVars["--spacing-8"], [PRINT]: 0 },
    boxSizing: "border-box",
    alignItems: "flex-start",
  },
  // Beside the examples the text leaves their room from the start: the browser may paint the
  // page before it has read them, and a text that narrowed when they arrived would move.
  article: {
    flex: 1,
    minWidth: 0,
    maxWidth: {
      default: `min(44rem, 100% - 28rem - ${spacingVars["--spacing-10"]})`,
      [RAIL_BREAKPOINT]: "44rem",
      [PRINT]: "none",
    },
  },
  rail: {
    position: "sticky",
    top: spacingVars["--spacing-8"],
    width: "28rem",
    flexShrink: 0,
    display: { default: "flex", [RAIL_BREAKPOINT]: "none", [PRINT]: "none" },
  },
  inline: { display: { default: "none", [RAIL_BREAKPOINT]: "flex", [PRINT]: "flex" } },
});

const statusColor = (status: string): "green" | "orange" | "red" | "gray" => {
  if (status.startsWith("2")) return "green";
  if (status.startsWith("4")) return "orange";
  return status.startsWith("5") ? "red" : "gray";
};

const pretty = (value: unknown): string => JSON.stringify(value, null, 2);

/** The names of the variables the examples read, which a reader sets before running one. */
const VariablesNote = ({ names }: { names: readonly string[] }) => {
  const t = useEngineT();
  if (names.length === 0) return null;
  const listed = new Intl.ListFormat(t.locale).format(names.map((name) => `\`${name}\``));
  return <Markdown display="inline">{t("ref.variables", { names: listed })}</Markdown>;
};

/**
 * The request in each language a reader may call the API from, on tabs whose choice every page of
 * the reference keeps, and the first successful answer as JSON.
 */
const Examples = ({
  host,
  operation,
  requestNote,
}: {
  host: ReferenceHost;
  operation: Operation;
  requestNote: ReactNode;
}) => {
  const t = useEngineT();
  const success = successOf(operation);
  const samples = host.requests.samplesOf(operation);
  // On paper a block prints whole: a limit would cut off its last lines.
  const height = usePrinting() ? undefined : "26rem";
  return (
    <VStack gap={4}>
      {samples.length === 0 ? null : (
        <VStack gap={2}>
          <PersistedTabs
            group="request-language"
            printsChoiceOnly
            items={samples.map((sample) => ({
              label: sample.label,
              content: (
                <CodeBlock
                  code={sample.code}
                  language={sample.highlight === "bash" ? shell : sample.highlight}
                  title={t("ref.request")}
                  width="100%"
                  maxHeight={height}
                />
              ),
            }))}
          />
          <Text type="supporting" color="secondary">
            {requestNote ?? <VariablesNote names={host.requests.variablesOf(operation)} />}
          </Text>
        </VStack>
      )}
      {success?.example === undefined ? null : (
        <CodeBlock
          code={pretty(success.example)}
          language="json"
          title={t("ref.response", { status: success.status })}
          width="100%"
          maxHeight={height}
        />
      )}
    </VStack>
  );
};

/**
 * A button that copies the TypeScript type of a body or an answer, as Fumadocs' "TypeScript
 * Definitions": the type and every named type it uses.
 */
const CopyTypeScript = ({
  host: { reference, describe },
  schema,
  name,
  label,
}: {
  host: ReferenceHost;
  schema: Schema;
  name: string;
  label: "ref.copyBodyType" | "ref.copyResponseType";
}) => {
  const t = useEngineT();
  const [isCopied, copy] = useCopied(() =>
    typeScriptOf(reference.reader, schema, name, describe === undefined ? {} : { describe }),
  );
  return (
    <HStack>
      <Button
        label={isCopied ? t("ref.typeCopied") : t(label)}
        variant="secondary"
        size="sm"
        icon={isCopied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
        onClick={copy}
      />
    </HStack>
  );
};

/** A line without the marks of the quotes and the lists it is in, whose headings are the page's too. */
const unnested = (line: string): string => {
  let rest = line;
  for (;;) {
    // A list may stand any number of spaces in; a quote that far in is code.
    const [mark] = /^(?: *(?:[-*+]|\d{1,9}[.)]) | {0,3}> ?)/.exec(rest) ?? [];
    // A heading of no words is drawn too, and is given one here to be counted.
    if (mark === undefined) return /^ {0,3}# [ #]*\r?$/.test(rest) ? "# -" : rest;
    rest = rest.slice(mark.length);
  }
};

/** Whether a description has a heading of the level of the page's title. */
const hasTitle = (text: string): boolean =>
  headingsOf(text.split("\n").map(unnested).join("\n")).some(({ level }) => level === 1);

/**
 * What a document says of an operation. The page's title is the one heading of level 1, so a
 * description that has its own at that level starts one below; `##` is a level below already.
 */
const Description = ({ text }: { text: string }) => (
  <Markdown headingLevelStart={hasTitle(text) ? 2 : 1}>{text}</Markdown>
);

/** An answer: its status and what it means, and its fields, unless it is a refusal. */
const ResponseRow = ({
  host,
  response,
  isRefused,
}: {
  host: ReferenceHost;
  response: Response;
  isRefused: boolean;
}) => {
  const { describe = (text: string) => text } = host;
  return (
    <VStack gap={3}>
      <HStack gap={2} wrap="wrap" align="center">
        <Token label={response.status} size="sm" color={statusColor(response.status)} />
        <Text>{describe(response.description)}</Text>
        {response.type === undefined || response.fields.length > 0 ? null : (
          <Text type="supporting" color="secondary">
            {response.type}
          </Text>
        )}
      </HStack>
      {response.fields.length === 0 || isRefused ? null : (
        <FieldList
          fields={response.fields}
          idPrefix={`response-${response.status}`}
          describe={describe}
        />
      )}
      {response.schema === undefined || isRefused ? null : (
        <CopyTypeScript
          host={host}
          schema={response.schema}
          name="ResponseBody"
          label="ref.copyResponseType"
        />
      )}
    </VStack>
  );
};

/** A heading and the fields under it, or nothing where there are none. */
const Fields = ({
  title,
  fields,
  idPrefix,
  describe,
}: {
  title: string;
  fields: readonly Field[];
  idPrefix: string;
  describe: ReferenceHost["describe"];
}) =>
  fields.length === 0 ? null : (
    <VStack gap={3}>
      <Heading level={2}>{title}</Heading>
      <FieldList fields={fields} idPrefix={idPrefix} describe={describe} />
    </VStack>
  );

export interface DocsOperationProps {
  readonly host: ReferenceHost;
  readonly operation: Operation;
  /** The whole address of this page, which an assistant is asked to read. */
  readonly pageUrl: string;
  /** Who may call the operation and what the call must send, in place of the engine's sentence. */
  readonly access?: ReactNode;
  /** What to set before running an example, in place of the names of the variables it reads. */
  readonly requestNote?: ReactNode;
  /** A line under the answers, such as where the error codes are listed. */
  readonly responsesNote?: ReactNode;
}

/**
 * The page of one operation of an API: what it takes, what it answers, and an example of both,
 * beside it on a wide window. Everything between the top bar and the end of the page; the host
 * puts it in its `DocsShell`.
 */
export const DocsOperation = ({
  host,
  operation,
  pageUrl,
  access,
  requestNote,
  responsesNote,
}: DocsOperationProps) => {
  const t = useEngineT();
  const { reference, requests, describe, groupTitle, textOf = (one: Operation) => one } = host;
  const { title, summary } = textOf(operation);
  const { body, otherBody, description } = operation;
  const refusals = refusalsOf(operation);
  const accessLine = host.accessOf?.(operation, t) ?? accessText(requests, operation, t);
  const { previous, next } = reference.neighbours(operation);
  const target = (one: Operation | undefined): PagerTarget | undefined =>
    one === undefined ? undefined : { label: textOf(one).title, href: host.hrefOf(one) };
  const examples = <Examples host={host} operation={operation} requestNote={requestNote} />;
  return (
    <HStack gap={10} xstyle={styles.layout}>
      <VStack gap={6} xstyle={styles.article}>
        <Text type="supporting" color="accent">
          {groupTitle?.(operation.group) ?? operation.group}
        </Text>
        <Heading level={1}>{title}</Heading>
        {summary === title ? null : (
          <Text type="large" color="secondary">
            {summary}
          </Text>
        )}
        <PageActions
          markdown={() => operationMarkdown(host, operation, t)}
          assistants={{
            claude: assistantHref("claude", askAbout(pageUrl)),
            chatgpt: assistantHref("chatgpt", askAbout(pageUrl)),
          }}
        />
        <Card variant="muted" padding={3}>
          <HStack gap={3} align="center" wrap="wrap">
            <MethodToken method={operation.method} />
            <Code>{operation.path}</Code>
          </HStack>
        </Card>
        {operation.isDeprecated ? (
          <Banner status="warning" title={t("ref.deprecated")} container="card" />
        ) : null}
        {description === undefined ? null : (
          <Description text={describe?.(description) ?? description} />
        )}
        {access === undefined && accessLine === "" ? null : (
          <Text color="secondary">
            {access ?? <Markdown display="inline">{accessLine}</Markdown>}
          </Text>
        )}
        <VStack gap={4} xstyle={styles.inline}>
          {examples}
        </VStack>
        <Fields
          title={t("ref.pathParameters")}
          fields={operation.pathParameters}
          idPrefix="path"
          describe={describe}
        />
        <Fields
          title={t("ref.queryParameters")}
          fields={operation.queryParameters}
          idPrefix="query"
          describe={describe}
        />
        <Fields
          title={t("ref.headerParameters")}
          fields={operation.headerParameters}
          idPrefix="header"
          describe={describe}
        />
        <Fields
          title={t("ref.cookieParameters")}
          fields={operation.cookieParameters}
          idPrefix="cookie"
          describe={describe}
        />
        {body === undefined ? null : (
          <VStack gap={3}>
            <Heading level={2}>{t("ref.requestBody")}</Heading>
            <Text type="supporting" color="secondary">
              {t("ref.bodyAsJson", { type: body.type })}
            </Text>
            <FieldList fields={body.fields} idPrefix="body" describe={describe} />
            <CopyTypeScript
              host={host}
              schema={body.schema}
              name="RequestBody"
              label="ref.copyBodyType"
            />
          </VStack>
        )}
        {otherBody === undefined ? null : (
          <VStack gap={3}>
            <Heading level={2}>{t("ref.requestBody")}</Heading>
            <Text type="supporting" color="secondary">
              {t("ref.bodyOther", { type: otherBody })}
            </Text>
          </VStack>
        )}
        <VStack gap={4}>
          <Heading level={2}>{t("ref.responses")}</Heading>
          {operation.responses.map((response) => (
            <ResponseRow
              key={response.status}
              host={host}
              response={response}
              isRefused={isRefusal(operation, response)}
            />
          ))}
          {responsesNote === undefined ? null : (
            <Text type="supporting" color="secondary">
              {responsesNote}
            </Text>
          )}
        </VStack>
        {refusals.map(({ statuses, isOfAll, response }, index) => (
          <VStack gap={3} key={statuses[0]}>
            <Heading level={2}>
              {isOfAll
                ? t("ref.refusalBody")
                : t("ref.refusalBodyOf", {
                    status: new Intl.ListFormat(t.locale).format(statuses),
                  })}
            </Heading>
            <Text type="supporting" color="secondary">
              {t("ref.bodyAsJson", { type: response.type ?? "" })}
            </Text>
            <FieldList
              fields={response.fields}
              idPrefix={index === 0 ? "refusal" : `refusals-${statuses[0]}`}
              describe={describe}
            />
          </VStack>
        ))}
        <Pager previous={target(previous)} next={target(next)} />
      </VStack>
      <VStack gap={4} xstyle={styles.rail}>
        {examples}
      </VStack>
    </HStack>
  );
};
