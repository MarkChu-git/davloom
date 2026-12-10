import { Breadcrumbs, BreadcrumbItem } from "@astryxdesign/core/Breadcrumbs";
import { Heading } from "@astryxdesign/core/Heading";
import { VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { spacingVars } from "@astryxdesign/core/theme/tokens.stylex";
import { DocsGraphIndex, DocsGraphView } from "@davloom/docs-engine/graph";
import * as stylex from "@stylexjs/stylex";
import { docsGraph } from "../content/graph";
import { useT } from "../i18n/context";
import { withLocale } from "../i18n/locale";
import { docsNavigation } from "./Sidebars";
import { SiteShell } from "./SiteShell";

const styles = stylex.create({
  // The frame of a page of the documentation, so the text starts at the same edge; the map takes
  // the width of the article beside where the table of contents would be.
  page: {
    width: "100%",
    maxWidth: "76rem",
    marginInline: "auto",
    paddingInline: spacingVars["--spacing-6"],
    paddingBlock: spacingVars["--spacing-8"],
    boxSizing: "border-box",
  },
  column: { maxWidth: "62rem", width: "100%" },
  text: { maxWidth: "46rem" },
});

/**
 * The "Links between pages" page: a map of the documentation's pages and the links between them,
 * then the same links as lists, every page under a heading of its own.
 */
export const GraphPage = () => {
  const t = useT();
  const { locale } = t;
  const graph = docsGraph(locale);
  return (
    <SiteShell navigation={docsNavigation("graph", locale)} section="docs">
      <VStack xstyle={styles.page}>
        <VStack gap={8} xstyle={styles.column}>
          <VStack gap={4} xstyle={styles.text}>
            <Breadcrumbs variant="supporting" label={t("doc.breadcrumb")}>
              <BreadcrumbItem href={withLocale("/docs", locale)}>{t("nav.docs")}</BreadcrumbItem>
              <BreadcrumbItem isCurrent>{t("graph.title")}</BreadcrumbItem>
            </Breadcrumbs>
            <Heading level={1}>{t("graph.title")}</Heading>
            <Text color="secondary">{t("graph.intro")}</Text>
          </VStack>
          <DocsGraphView graph={graph} />
          <VStack xstyle={styles.text}>
            <DocsGraphIndex graph={graph} />
          </VStack>
        </VStack>
      </VStack>
    </SiteShell>
  );
};
