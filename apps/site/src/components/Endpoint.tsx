import { Card } from "@astryxdesign/core/Card";
import { CodeBlock } from "@astryxdesign/core/CodeBlock";
import { Code } from "@astryxdesign/core/Code";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { spacingVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import {
  curlOf,
  operationNeighbours,
  referencePath,
  successOf,
  type Operation,
  type Response,
} from "../api/spec";
import { shell } from "../content/shell";
import { FieldList } from "./FieldList";
import { MethodToken } from "./MethodToken";
import { Pager, type PagerTarget } from "./Pager";
import { ReferenceSideNav } from "./Sidebars";
import { SiteShell } from "./SiteShell";

// The examples sit beside the operation on a wide window and under its path on a narrow one.
const RAIL_BREAKPOINT = "@media (max-width: 1320px)";

const styles = stylex.create({
  layout: {
    width: "100%",
    maxWidth: "84rem",
    marginInline: "auto",
    paddingInline: spacingVars["--spacing-6"],
    paddingBlock: spacingVars["--spacing-8"],
    boxSizing: "border-box",
    alignItems: "flex-start",
  },
  article: { flex: 1, minWidth: 0, maxWidth: "44rem" },
  rail: {
    position: "sticky",
    top: spacingVars["--spacing-8"],
    width: "28rem",
    flexShrink: 0,
    display: { default: "flex", [RAIL_BREAKPOINT]: "none" },
  },
  inline: { display: { default: "none", [RAIL_BREAKPOINT]: "flex" } },
});

const statusColor = (status: string): "green" | "orange" | "red" | "gray" => {
  if (status.startsWith("2")) return "green";
  if (status.startsWith("4")) return "orange";
  return status.startsWith("5") ? "red" : "gray";
};

const pretty = (value: unknown): string => JSON.stringify(value, null, 2);

/** The request as curl and the first successful answer as JSON. */
const Examples = ({ operation }: { operation: Operation }) => {
  const success = successOf(operation);
  return (
    <VStack gap={4}>
      <CodeBlock code={curlOf(operation)} language={shell} title="Request" width="100%" />
      {success?.example === undefined ? null : (
        <CodeBlock
          code={pretty(success.example)}
          language="json"
          title={`Response ${success.status}`}
          width="100%"
          maxHeight="26rem"
        />
      )}
    </VStack>
  );
};

const ResponseRow = ({ response }: { response: Response }) => (
  <VStack gap={3}>
    <HStack gap={2} wrap="wrap" align="center">
      <Token label={response.status} size="sm" color={statusColor(response.status)} />
      <Text>{response.description}</Text>
      {response.type === undefined || response.fields.length > 0 ? null : (
        <Text type="supporting" color="secondary">
          {response.type}
        </Text>
      )}
    </HStack>
    {response.fields.length === 0 || !response.status.startsWith("2") ? null : (
      <FieldList fields={response.fields} />
    )}
  </VStack>
);

const target = (operation: Operation | undefined): PagerTarget | undefined =>
  operation === undefined ? undefined : { label: operation.title, href: referencePath(operation) };

/** One operation of the API: what it takes, what it answers, and an example of both. */
export const Endpoint = ({ operation }: { operation: Operation }) => {
  const { previous, next } = operationNeighbours(operation);
  return (
    <SiteShell sidebar={<ReferenceSideNav current={operation} />} section="reference">
      <HStack gap={10} xstyle={styles.layout}>
        <VStack gap={6} xstyle={styles.article}>
          <Text type="supporting" color="accent">
            {operation.group}
          </Text>
          <Heading level={1}>{operation.title}</Heading>
          <Text type="large" color="secondary">
            {operation.summary}
          </Text>
          <Card variant="muted" padding={3}>
            <HStack gap={3} align="center" wrap="wrap">
              <MethodToken method={operation.method} />
              <Code>{operation.path}</Code>
            </HStack>
          </Card>
          <Text color="secondary">
            {operation.isPublic ? (
              "Needs no session."
            ) : (
              <>
                Needs a session: send the cookie of a sign-in. See{" "}
                <Link href="/reference#authentication">Authentication</Link>.
              </>
            )}
          </Text>
          <VStack gap={4} xstyle={styles.inline}>
            <Examples operation={operation} />
          </VStack>
          {operation.pathParameters.length === 0 ? null : (
            <VStack gap={3}>
              <Heading level={2}>Path parameters</Heading>
              <FieldList fields={operation.pathParameters} />
            </VStack>
          )}
          {operation.queryParameters.length === 0 ? null : (
            <VStack gap={3}>
              <Heading level={2}>Query parameters</Heading>
              <FieldList fields={operation.queryParameters} />
            </VStack>
          )}
          {operation.body === undefined ? null : (
            <VStack gap={3}>
              <Heading level={2}>Request body</Heading>
              <Text type="supporting" color="secondary">
                {operation.body.type}, as JSON
              </Text>
              <FieldList fields={operation.body.fields} />
            </VStack>
          )}
          <VStack gap={4}>
            <Heading level={2}>Responses</Heading>
            {operation.responses.map((response) => (
              <ResponseRow key={response.status} response={response} />
            ))}
            <Text type="supporting" color="secondary">
              A refusal answers JSON of the shape <Code>{'{ "error": { "code": "…" } }'}</Code>. The{" "}
              <Link href="/docs/api#errors">Management API</Link> page lists the codes.
            </Text>
          </VStack>
          <Pager previous={target(previous)} next={target(next)} />
        </VStack>
        <VStack gap={4} xstyle={styles.rail}>
          <Examples operation={operation} />
        </VStack>
      </HStack>
    </SiteShell>
  );
};
