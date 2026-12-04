import { CodeBlock } from "@astryxdesign/core/CodeBlock";
import { Code } from "@astryxdesign/core/Code";
import { Heading } from "@astryxdesign/core/Heading";
import { VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { List, ListItem } from "@astryxdesign/core/List";
import { Text } from "@astryxdesign/core/Text";
import { spacingVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { OPERATION_GROUPS, referencePath } from "../api/spec";
import { shell } from "../content/shell";
import { MethodToken } from "./MethodToken";
import { ReferenceSideNav } from "./Sidebars";
import { SiteShell } from "./SiteShell";

const styles = stylex.create({
  page: {
    width: "100%",
    maxWidth: "46rem",
    marginInline: "auto",
    paddingInline: spacingVars["--spacing-6"],
    paddingBlock: spacingVars["--spacing-8"],
    boxSizing: "border-box",
  },
});

const SIGN_IN = `# Sign in; the cookie jar keeps the session cookie.
curl -c jar.txt -H 'content-type: application/json' -H "origin: $DAVLOOM_URL" \\
  -d '{"username":"owner","password":"…"}' "$DAVLOOM_URL/api/auth/sign-in/username"

# Then send it with every request.
curl -b jar.txt "$DAVLOOM_URL/api/me"`;

/** The start of the API reference: how to call the API, and every operation of it. */
export const ReferenceIndex = () => (
  <SiteShell sidebar={<ReferenceSideNav current={undefined} />} section="reference">
    <VStack gap={8} xstyle={styles.page}>
      <VStack gap={4}>
        <Text type="supporting" color="accent">
          API reference
        </Text>
        <Heading level={1}>Management API</Heading>
        <Text color="secondary">
          The Dashboard manages an instance through this API, and so can a script. Every route is
          under <Code>/api</Code> on your instance, takes and answers JSON, and is generated from
          the same schemas the server checks requests with, so the reference cannot drift from what
          the server does.
        </Text>
      </VStack>
      <VStack gap={3}>
        <Heading level={2} id="authentication">
          Authentication
        </Heading>
        <Text color="secondary">
          Every route needs a session, apart from health, registration and verification. Sign in
          through Better Auth, keep the session cookie and send it with each request. A request that
          changes something also sends an <Code>origin</Code> header naming the instance.
        </Text>
        <CodeBlock code={SIGN_IN} language={shell} width="100%" />
        <Text color="secondary">
          Better Auth's own routes under <Code>/api/auth</Code> are not listed here. The{" "}
          <Link href="/docs/api">Management API</Link> page tells how to download the OpenAPI
          document and lists the error codes.
        </Text>
      </VStack>
      {OPERATION_GROUPS.map((group) => (
        <VStack gap={2} key={group.title}>
          <Heading level={2}>{group.title}</Heading>
          <List hasDividers edge="flush">
            {group.operations.map((operation) => (
              <ListItem
                key={operation.id}
                label={operation.title}
                description={operation.summary}
                endContent={<Code>{operation.path}</Code>}
                startContent={<MethodToken method={operation.method} />}
                href={referencePath(operation)}
              />
            ))}
          </List>
        </VStack>
      ))}
    </VStack>
  </SiteShell>
);
