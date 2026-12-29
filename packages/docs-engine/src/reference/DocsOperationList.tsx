import { Code } from "@astryxdesign/core/Code";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { List, ListItem } from "@astryxdesign/core/List";
import { Text } from "@astryxdesign/core/Text";
import * as stylex from "@stylexjs/stylex";
import type { Operation, ReferenceHost } from "../openapi";
import { MethodToken } from "./MethodToken";

const styles = stylex.create({
  // The methods are as wide as the longest, so the titles of the rows start on one line.
  method: { width: "4.5rem", flexShrink: 0 },
});

/**
 * Every operation of an API under the heading of its group, each a row that opens its page, for
 * the start of a reference. A fragment, so the groups take the gap of the stack they are put in.
 */
export const DocsOperationList = ({ host }: { host: ReferenceHost }) => {
  const { reference, groupTitle, hrefOf, textOf = (one: Operation) => one } = host;
  return reference.groups.map((group) => (
    <VStack gap={2} key={group.title}>
      <Heading level={2}>{groupTitle?.(group.title) ?? group.title}</Heading>
      <List hasDividers edge="flush">
        {group.operations.map((operation) => {
          const { title, summary } = textOf(operation);
          return (
            <ListItem
              key={operation.slug}
              label={title}
              // The path sits under the summary, not beside it: a row of a phone has no room
              // for a method, a title and a path side by side. A node, not a string, so the
              // summary wraps instead of being cut to one line.
              description={
                <VStack gap={1} align="start">
                  {summary === title ? null : (
                    <Text type="supporting" color="secondary">
                      {summary}
                    </Text>
                  )}
                  <Code>{operation.path}</Code>
                </VStack>
              }
              startContent={
                <HStack xstyle={styles.method}>
                  <MethodToken method={operation.method} />
                </HStack>
              }
              href={hrefOf(operation)}
            />
          );
        })}
      </List>
    </VStack>
  ));
};
