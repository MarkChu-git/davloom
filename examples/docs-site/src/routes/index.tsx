import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { createFileRoute } from "@tanstack/react-router";
import { Frame } from "../Frame";
import { head, site } from "../site";

/** The start of the site. */
const Home = () => (
  <Frame>
    <VStack gap={4} align="start" padding={6}>
      <Heading level={1}>{site.name}</Heading>
      <Text>A documentation site made from Markdown files and an OpenAPI document.</Text>
      <Button label="Read the documentation" variant="primary" href="/docs" />
    </VStack>
  </Frame>
);

export const Route = createFileRoute("/")({
  head: () => ({
    meta: head.pageMeta(
      { title: site.name, description: "An example of a documentation site.", path: "/" },
      "en",
    ),
  }),
  component: Home,
});
