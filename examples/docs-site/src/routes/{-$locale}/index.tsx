import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { createFileRoute } from "@tanstack/react-router";
import { Frame } from "../../Frame";
import { head, site, withLocale } from "../../site";
import { WORDS } from "../../words";

/** The start of the site. */
const Home = () => {
  const { locale } = Route.useRouteContext();
  const words = WORDS[locale];
  return (
    <Frame locale={locale}>
      <VStack gap={4} align="start" padding={6}>
        <Heading level={1}>{site.name}</Heading>
        <Text>{words.home}</Text>
        <Button label={words.read} variant="primary" href={withLocale("/docs", locale)} />
      </VStack>
    </Frame>
  );
};

export const Route = createFileRoute("/{-$locale}/")({
  head: ({ match: { context } }) => ({
    meta: head.pageMeta(
      { title: site.name, description: WORDS[context.locale].home, path: "/" },
      context.locale,
    ),
    links: head.languageLinks("/", context.locale),
  }),
  component: Home,
});
