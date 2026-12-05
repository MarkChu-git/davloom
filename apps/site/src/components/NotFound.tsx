import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { spacingVars } from "@astryxdesign/core/theme/tokens.stylex";
import { useRouterState } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import { useEffect } from "react";
import { LocaleProvider, useT } from "../i18n/context";
import { localeOfPath, withLocale } from "../i18n/locale";
import { SiteShell } from "./SiteShell";

const styles = stylex.create({
  page: {
    width: "100%",
    maxWidth: "40rem",
    marginInline: "auto",
    paddingInline: spacingVars["--spacing-6"],
    paddingBlock: spacingVars["--spacing-12"],
    boxSizing: "border-box",
  },
});

const Message = () => {
  const t = useT();
  const { locale } = t;
  const title = t("notFound.title");
  const brand = t("brand.name");
  useEffect(() => {
    document.title = `${title} | ${brand}`;
  }, [title, brand]);
  return (
    <SiteShell section="home">
      <VStack gap={6} xstyle={styles.page}>
        <Text type="supporting" color="accent">
          404
        </Text>
        <Heading level={1}>{title}</Heading>
        <Text color="secondary">{t("notFound.body")}</Text>
        <HStack gap={3} wrap="wrap">
          <Button label={t("notFound.home")} href={withLocale("/", locale)} />
          <Button
            label={t("nav.documentation")}
            variant="secondary"
            href={withLocale("/docs", locale)}
          />
          <Button
            label={t("nav.apiReference")}
            variant="secondary"
            href={withLocale("/reference", locale)}
          />
        </HStack>
      </VStack>
    </SiteShell>
  );
};

/**
 * What a visitor sees at an address the site has no page for, in the language of the address: the
 * router shows it for a path it cannot match, and Cloudflare serves the prerendered /404 and
 * /zh/404 with the status 404.
 */
export const NotFound = () => {
  const path = useRouterState({ select: (state) => state.location.pathname });
  return (
    <LocaleProvider locale={localeOfPath(path)}>
      <Message />
    </LocaleProvider>
  );
};
