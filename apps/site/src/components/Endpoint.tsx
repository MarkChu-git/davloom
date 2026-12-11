import { shell, useCopied } from "@davloom/docs-engine/code";
import { Check, Copy } from "lucide-react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { CodeBlock } from "@astryxdesign/core/CodeBlock";
import { Code } from "@astryxdesign/core/Code";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { spacingVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { operationMarkdown } from "../api/markdown";
import { SECURE_PREFIX, SESSION_COOKIE, requestSamples } from "../api/requests";
import {
  operationNeighbours,
  referencePath,
  refusalOf,
  successOf,
  type Operation,
  type Response,
  type Schema,
} from "../api/spec";
import { typeScriptOf } from "../api/typescript";
import { errorCodesHref } from "../content/docs";
import { useT } from "../i18n/context";
import { withLocale, type Locale } from "../i18n/locale";
import { operationGroupTitle, operationText } from "../i18n/messages/content";
import { RichText } from "../i18n/RichText";
import { codeTag, linkTo } from "../i18n/tags";
import { apiText } from "../i18n/messages/api";
import { FieldList } from "./FieldList";
import { MethodToken } from "./MethodToken";
import {
  PageActions,
  Pager,
  askAbout,
  assistantHref,
  type PagerTarget,
} from "@davloom/docs-engine/page";
import { SITE_URL } from "../identity";
import { PersistedTabs, usePrinting } from "@davloom/docs-engine/tabs";
import { referenceNavigation } from "./Sidebars";
import { SiteShell } from "./SiteShell";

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

/**
 * The request in each language a reader may call the API from, on tabs whose choice every page of
 * the reference keeps, and the first successful answer as JSON.
 */
const Examples = ({ operation }: { operation: Operation }) => {
  const t = useT();
  const success = successOf(operation);
  // On paper a block prints whole: a limit would cut off its last lines.
  const height = usePrinting() ? undefined : "26rem";
  return (
    <VStack gap={4}>
      <VStack gap={2}>
        <PersistedTabs
          group="request-language"
          printsChoiceOnly
          items={requestSamples(operation).map((sample) => ({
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
          <RichText
            text={
              operation.isPublic
                ? t("ref.requestNotePublic")
                : t("ref.requestNote", {
                    cookie: SESSION_COOKIE,
                    secure: `${SECURE_PREFIX}${SESSION_COOKIE}`,
                  })
            }
            tags={{ code: codeTag }}
          />
        </Text>
      </VStack>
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
  schema,
  name,
  label,
}: {
  schema: Schema;
  name: string;
  label: "ref.copyBodyType" | "ref.copyResponseType";
}) => {
  const t = useT();
  const [isCopied, copy] = useCopied(() => typeScriptOf(schema, name, t.locale));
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

const ResponseRow = ({ response }: { response: Response }) => {
  const { locale } = useT();
  return (
    <VStack gap={3}>
      <HStack gap={2} wrap="wrap" align="center">
        <Token label={response.status} size="sm" color={statusColor(response.status)} />
        <Text>{apiText(response.description, locale)}</Text>
        {response.type === undefined || response.fields.length > 0 ? null : (
          <Text type="supporting" color="secondary">
            {response.type}
          </Text>
        )}
      </HStack>
      {response.fields.length === 0 || !response.status.startsWith("2") ? null : (
        <FieldList fields={response.fields} idPrefix={`response-${response.status}`} />
      )}
      {response.schema === undefined || !response.status.startsWith("2") ? null : (
        <CopyTypeScript schema={response.schema} name="ResponseBody" label="ref.copyResponseType" />
      )}
    </VStack>
  );
};

const target = (operation: Operation | undefined, locale: Locale): PagerTarget | undefined =>
  operation === undefined
    ? undefined
    : { label: operationText(operation, locale).title, href: referencePath(operation, locale) };

/** One operation of the API: what it takes, what it answers, and an example of both. */
export const Endpoint = ({ operation }: { operation: Operation }) => {
  const t = useT();
  const { locale } = t;
  const text = operationText(operation, locale);
  // The page itself is what an assistant is asked to read: an operation has no Markdown file.
  const pageUrl = `${SITE_URL}${referencePath(operation, locale)}`;
  const { previous, next } = operationNeighbours(operation);
  const refusal = refusalOf(operation);
  return (
    <SiteShell navigation={referenceNavigation(operation, locale)} section="reference">
      <HStack gap={10} xstyle={styles.layout}>
        <VStack gap={6} xstyle={styles.article}>
          <Text type="supporting" color="accent">
            {operationGroupTitle(operation.group, locale)}
          </Text>
          <Heading level={1}>{text.title}</Heading>
          <Text type="large" color="secondary">
            {text.summary}
          </Text>
          <PageActions
            markdown={() => operationMarkdown(operation, locale)}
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
          <Text color="secondary">
            {operation.isPublic ? (
              t("ref.public")
            ) : (
              <RichText
                text={t("ref.session", {
                  cookie: SESSION_COOKIE,
                  secure: `${SECURE_PREFIX}${SESSION_COOKIE}`,
                })}
                tags={{
                  code: codeTag,
                  link: linkTo(`${withLocale("/reference", locale)}#authentication`),
                }}
              />
            )}
          </Text>
          <VStack gap={4} xstyle={styles.inline}>
            <Examples operation={operation} />
          </VStack>
          {operation.pathParameters.length === 0 ? null : (
            <VStack gap={3}>
              <Heading level={2}>{t("ref.pathParameters")}</Heading>
              <FieldList fields={operation.pathParameters} idPrefix="path" />
            </VStack>
          )}
          {operation.queryParameters.length === 0 ? null : (
            <VStack gap={3}>
              <Heading level={2}>{t("ref.queryParameters")}</Heading>
              <FieldList fields={operation.queryParameters} idPrefix="query" />
            </VStack>
          )}
          {operation.body === undefined ? null : (
            <VStack gap={3}>
              <Heading level={2}>{t("ref.requestBody")}</Heading>
              <Text type="supporting" color="secondary">
                {t("ref.bodyAsJson", { type: operation.body.type })}
              </Text>
              <FieldList fields={operation.body.fields} idPrefix="body" />
              <CopyTypeScript
                schema={operation.body.schema}
                name="RequestBody"
                label="ref.copyBodyType"
              />
            </VStack>
          )}
          <VStack gap={4}>
            <Heading level={2}>{t("ref.responses")}</Heading>
            {operation.responses.map((response) => (
              <ResponseRow key={response.status} response={response} />
            ))}
            <Text type="supporting" color="secondary">
              <RichText
                text={t("ref.refusal")}
                tags={{ code: codeTag, link: linkTo(errorCodesHref(locale)) }}
              />
            </Text>
          </VStack>
          {refusal === undefined ? null : (
            <VStack gap={3}>
              <Heading level={2}>{t("ref.refusalBody")}</Heading>
              <Text type="supporting" color="secondary">
                {t("ref.bodyAsJson", { type: refusal.type ?? "" })}
              </Text>
              <FieldList fields={refusal.fields} idPrefix="refusal" />
            </VStack>
          )}
          <Pager previous={target(previous, locale)} next={target(next, locale)} />
        </VStack>
        <VStack gap={4} xstyle={styles.rail}>
          <Examples operation={operation} />
        </VStack>
      </HStack>
    </SiteShell>
  );
};
