import { shell } from "@davloom/docs-engine/code";
import { CodeBlock } from "@astryxdesign/core/CodeBlock";
import { Code } from "@astryxdesign/core/Code";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { List, ListItem } from "@astryxdesign/core/List";
import { Text } from "@astryxdesign/core/Text";
import { spacingVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import { OPERATION_GROUPS, referencePath } from "../api/spec";
import { useT } from "../i18n/context";
import { withLocale, type Locale } from "../i18n/locale";
import { operationGroupTitle, operationText } from "../i18n/messages/content";
import { codeTag, linkTo } from "../i18n/tags";
import { RichText } from "../i18n/RichText";
import { MethodToken } from "./MethodToken";
import { referenceNavigation } from "./Sidebars";
import { SiteShell } from "./SiteShell";

const styles = stylex.create({
  // The same frame as a page of the documentation and an operation, so the text starts at the same
  // edge on all of them; the column inside is as wide as their articles.
  page: {
    width: "100%",
    maxWidth: "76rem",
    marginInline: "auto",
    paddingInline: spacingVars["--spacing-6"],
    paddingBlock: spacingVars["--spacing-8"],
    boxSizing: "border-box",
  },
  column: { maxWidth: "46rem" },
  // The methods are as wide as the longest, so the titles of the rows start on one line.
  method: { width: "4.5rem", flexShrink: 0 },
});

const signIn = (locale: Locale): string => {
  const [first, then] =
    locale === "zh-CN"
      ? ["# 登录；cookie 文件会保存会话 cookie。", "# 之后每个请求都带上它。"]
      : [
          "# Sign in; the cookie jar keeps the session cookie.",
          "# Then send it with every request.",
        ];
  return `${first}
curl -c jar.txt -H 'content-type: application/json' -H "origin: $DAVLOOM_URL" \\
  -d '{"username":"owner","password":"…"}' "$DAVLOOM_URL/api/auth/sign-in/username"

${then}
curl -b jar.txt "$DAVLOOM_URL/api/me"`;
};

/** The start of the API reference: how to call the API, and every operation of it. */
export const ReferenceIndex = () => {
  const t = useT();
  const { locale } = t;
  const tags = { code: codeTag };
  return (
    <SiteShell navigation={referenceNavigation(undefined, locale)} section="reference">
      <VStack xstyle={styles.page}>
        <VStack gap={8} xstyle={styles.column}>
          <VStack gap={4}>
            <Text type="supporting" color="accent">
              {t("nav.apiReference")}
            </Text>
            <Heading level={1}>{t("ref.title")}</Heading>
            <Text color="secondary">
              <RichText text={t("ref.intro")} tags={tags} />
            </Text>
          </VStack>
          <VStack gap={3}>
            <Heading level={2} id="authentication">
              {t("ref.authTitle")}
            </Heading>
            <Text color="secondary">
              <RichText text={t("ref.authBody")} tags={tags} />
            </Text>
            <CodeBlock code={signIn(locale)} language={shell} width="100%" />
            <Text color="secondary">
              <RichText
                text={t("ref.authMore")}
                tags={{
                  ...tags,
                  link: linkTo(withLocale("/docs/api", locale)),
                }}
              />
            </Text>
          </VStack>
          {OPERATION_GROUPS.map((group) => (
            <VStack gap={2} key={group.title}>
              <Heading level={2}>{operationGroupTitle(group.title, locale)}</Heading>
              <List hasDividers edge="flush">
                {group.operations.map((operation) => {
                  const text = operationText(operation, locale);
                  return (
                    <ListItem
                      key={operation.id}
                      label={text.title}
                      // The path sits under the summary, not beside it: a row of a phone has no room
                      // for a method, a title and a path side by side. A node, not a string, so the
                      // summary wraps instead of being cut to one line.
                      description={
                        <VStack gap={1} align="start">
                          <Text type="supporting" color="secondary">
                            {text.summary}
                          </Text>
                          <Code>{operation.path}</Code>
                        </VStack>
                      }
                      startContent={
                        <HStack xstyle={styles.method}>
                          <MethodToken method={operation.method} />
                        </HStack>
                      }
                      href={referencePath(operation, locale)}
                    />
                  );
                })}
              </List>
            </VStack>
          ))}
        </VStack>
      </VStack>
    </SiteShell>
  );
};
